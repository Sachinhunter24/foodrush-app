import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";
import { getVaultSecret } from "@/lib/vault";
import { authenticatedUser } from "@/lib/server/foodrush";

export const runtime = "nodejs";

function getSupabaseAdmin() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    throw new Error("Missing Supabase connection config");
  }

  return createClient(url, key);
}

function safeEqual(a: string, b: string) {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");

  return (
    left.length === right.length &&
    crypto.timingSafeEqual(left, right)
  );
}

async function recordCapturedPaymentAttempt(
  admin: ReturnType<typeof getSupabaseAdmin>,
  order: { id: string; total_amount: number | string; idempotency_key?: string | null },
  orderId: string,
  paymentId: string
) {
  const { error } = await admin.rpc("chakho_record_payment_attempt", {
    p_order_id: order.id,
    p_gateway_order_id: orderId,
    p_gateway_payment_id: paymentId,
    p_amount: Number(order.total_amount),
    p_status: "CAPTURED",
    p_failure_code: null,
    p_failure_description: null,
    p_idempotency_key: order.idempotency_key ?? null,
  });

  if (error) {
    console.error("Captured payment attempt ledger write failed:", error.message);
    throw new Error("Captured payment attempt could not be recorded");
  }
}

function customerOrderSummary(order: any) {
  return {
    id: order.id,
    order_code: order.order_code,
    status: order.status,
    payment_status: order.payment_status,
    payment_method: order.payment_method,
    item_total: order.item_total,
    delivery_fee: order.delivery_fee,
    total_amount: order.total_amount,
    created_at: order.created_at,
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await authenticatedUser(req);

    if (!user) {
      return NextResponse.json(
        { error: "Please sign in to verify this payment." },
        { status: 401 }
      );
    }

    const body = await req.json();

    const orderId = String(body.razorpay_order_id || "").trim();
    const paymentId = String(body.razorpay_payment_id || "").trim();
    const signature = String(body.razorpay_signature || "").trim();

    if (!orderId || !paymentId || !signature) {
      return NextResponse.json(
        { error: "Missing payment verification fields." },
        { status: 400 }
      );
    }

    if (
      !/^order_[A-Za-z0-9]+$/.test(orderId) ||
      !/^pay_[A-Za-z0-9]+$/.test(paymentId) ||
      !/^[a-fA-F0-9]{64}$/.test(signature)
    ) {
      return NextResponse.json(
        { error: "Invalid payment verification format." },
        { status: 400 }
      );
    }

    const keyId = await getVaultSecret("razorpay_key_id");
    const keySecret = await getVaultSecret("razorpay_key_secret");

    if (!keyId || !keySecret) {
      return NextResponse.json(
        { error: "Payment gateway is not configured." },
        { status: 503 }
      );
    }

    const expectedSignature = crypto
      .createHmac("sha256", keySecret)
      .update(`${orderId}|${paymentId}`)
      .digest("hex");

    if (!safeEqual(signature, expectedSignature)) {
      return NextResponse.json(
        { error: "Invalid payment signature." },
        { status: 401 }
      );
    }

    const admin = getSupabaseAdmin();

    const { data: order, error: orderError } = await admin
      .from("chakho_orders")
      .select("*")
      .eq("razorpay_order_id", orderId)
      .maybeSingle();

    if (orderError) {
      console.error("Payment order lookup failed:", orderError);
      return NextResponse.json(
        { error: "Could not load order." },
        { status: 500 }
      );
    }

    let checkoutIntent: any = null;

    if (!order) {
      const { data: intent, error: intentError } = await admin
        .from("chakho_checkout_intents")
        .select("*")
        .eq("razorpay_order_id", orderId)
        .maybeSingle();

      if (intentError) {
        console.error("Checkout intent lookup failed:", intentError);
        return NextResponse.json(
          { error: "Could not load checkout session." },
          { status: 500 }
        );
      }

      if (!intent || intent.auth_user_id !== user.id) {
        return NextResponse.json(
          { error: "Order not found." },
          { status: 404 }
        );
      }

      checkoutIntent = intent;
    }

    if (order && order.auth_user_id !== user.id) {
      return NextResponse.json(
        { error: "Order not found." },
        { status: 404 }
      );
    }

    if (
      (order && order.payment_method === "COD") ||
      (order && order.status === "CANCELLED") ||
      (checkoutIntent && !["UPI", "CARD"].includes(
        String(checkoutIntent.order_payload?.payment_method)
      ))
    ) {
      return NextResponse.json(
        { error: "This order cannot accept online payment." },
        { status: 409 }
      );
    }

    // Verify directly with Razorpay, not just the browser callback.
    const auth = Buffer
      .from(`${keyId}:${keySecret}`)
      .toString("base64");

    const paymentResponse = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`,
      {
        headers: {
          Authorization: `Basic ${auth}`,
        },
        cache: "no-store",
      }
    );

    if (!paymentResponse.ok) {
      console.error(
        "Razorpay payment lookup failed:",
        paymentResponse.status
      );

      return NextResponse.json(
        { error: "Unable to verify payment with gateway." },
        { status: 502 }
      );
    }

    const payment = await paymentResponse.json();
    const expectedPaise = Math.round(
      Number(order ? order.total_amount : checkoutIntent.total_amount) * 100
    );

    if (
      payment.id !== paymentId ||
      payment.order_id !== orderId ||
      payment.status !== "captured" ||
      !Number.isFinite(expectedPaise) ||
      Number(payment.amount) !== expectedPaise ||
      payment.currency !== "INR"
    ) {
      return NextResponse.json(
        {
          verified: false,
          error: "Payment is not captured or its order/amount does not match.",
        },
        { status: 409 }
      );
    }

    // Prevent payment ID reuse across different orders.
    const reuseQuery = admin
      .from("chakho_orders")
      .select("id")
      .or(
        `razorpay_payment_id.eq.${paymentId},payment_id.eq.${paymentId}`
      );

    if (order) reuseQuery.neq("id", order.id);

    const { data: reusedPayment, error: reuseError } = await reuseQuery
      .limit(1)
      .maybeSingle();

    if (reuseError) {
      console.error("Payment reuse check failed:", reuseError);
      return NextResponse.json(
        { error: "Could not validate payment ownership." },
        { status: 500 }
      );
    }

    if (reusedPayment) {
      return NextResponse.json(
        { error: "Payment is already linked to another order." },
        { status: 409 }
      );
    }

    if (checkoutIntent) {
      const { data: finalized, error: finalizeError } = await admin.rpc(
        "chakho_finalize_checkout_intent",
        {
          p_razorpay_order_id: orderId,
          p_razorpay_payment_id: paymentId,
          p_razorpay_signature: signature,
        }
      );

      if (finalizeError || !finalized?.order) {
        console.error("Checkout intent finalization failed:", finalizeError);
        return NextResponse.json(
          { error: "Payment captured, but order confirmation needs retry." },
          { status: 500 }
        );
      }

      const finalizedOrder = finalized.order;
      await recordCapturedPaymentAttempt(
        admin,
        finalizedOrder,
        orderId,
        paymentId
      );

      return NextResponse.json({
        verified: true,
        order: customerOrderSummary(finalizedOrder),
        alreadyVerified: finalized.created === false,
      });
    }

    const existingPaymentId = String(
      order.razorpay_payment_id || order.payment_id || ""
    );

    if (order.payment_status === "PAID") {
      if (existingPaymentId === paymentId) {
        await recordCapturedPaymentAttempt(admin, order, orderId, paymentId);

        return NextResponse.json({
          verified: true,
          order: customerOrderSummary(order),
          alreadyVerified: true,
        });
      }

      return NextResponse.json(
        { error: "This order is already paid with another payment." },
        { status: 409 }
      );
    }

    const nextStatus =
      order.status === "PENDING_PAYMENT"
        ? "CONFIRMED"
        : order.status;

    // Conditional update protects against concurrent confirmations.
    const { data: updated, error: updateError } = await admin
      .from("chakho_orders")
      .update({
        payment_status: "PAID",
        status: nextStatus,
        payment_id: paymentId,
        razorpay_payment_id: paymentId,
        razorpay_signature: signature,
        payment_verified_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", order.id)
      .eq("payment_status", "PENDING")
      .select("*")
      .maybeSingle();

    if (updateError) {
      console.error("Payment update failed:", updateError);

      return NextResponse.json(
        { error: "Could not save verified payment." },
        { status: 500 }
      );
    }

    if (!updated) {
      // Another request may have confirmed the same payment.
      const { data: latest, error: latestError } = await admin
        .from("chakho_orders")
        .select("*")
        .eq("id", order.id)
        .maybeSingle();

      if (latestError) {
        return NextResponse.json(
          { error: "Could not reload order payment state." },
          { status: 500 }
        );
      }

      const latestPaymentId = String(
        latest?.razorpay_payment_id || latest?.payment_id || ""
      );

      if (
        latest?.payment_status === "PAID" &&
        latestPaymentId === paymentId
      ) {
        await recordCapturedPaymentAttempt(admin, latest, orderId, paymentId);

        return NextResponse.json({
          verified: true,
          order: customerOrderSummary(latest),
          alreadyVerified: true,
        });
      }

      return NextResponse.json(
        { error: "Order payment state changed. Please refresh your orders." },
        { status: 409 }
      );
    }

    // Gateway capture was independently verified above.
    // Record its financial attempt after the order payment update succeeds.
    await recordCapturedPaymentAttempt(admin, updated, orderId, paymentId);

    // Audit is supplementary; payment confirmation is already saved.
    const { error: auditError } = await admin
      .from("chakho_order_audits")
      .insert({
        order_id: order.id,
        actor_role: "payment_verifier",
        action: "PAYMENT_CAPTURED_AND_VERIFIED",
        old_status: order.status,
        new_status: nextStatus,
        old_payment_status: order.payment_status,
        new_payment_status: "PAID",
        meta: {
          razorpay_order_id: orderId,
          razorpay_payment_id: paymentId,
          amount: payment.amount,
          currency: payment.currency,
        },
      });

    if (auditError) {
      console.error("Payment audit insert failed:", auditError);
    }

    return NextResponse.json({
      verified: true,
      order: customerOrderSummary(updated),
    });
  } catch (err) {
    console.error("POST /api/payments/verify error:", err);

    return NextResponse.json(
      { error: "Payment verification error." },
      { status: 500 }
    );
  }
}

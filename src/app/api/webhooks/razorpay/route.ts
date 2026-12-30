import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";
import { getVaultSecret } from "@/lib/vault";

export const runtime = "nodejs";

function getSupabaseAdmin() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Missing Supabase connection config");
  return createClient(url, key);
}

function safeEqual(a: string, b: string) {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

async function receiveWebhookEvent(
  admin: ReturnType<typeof getSupabaseAdmin>,
  data: {
    eventId: string;
    eventType: string;
    razorpayOrderId: string;
    paymentId: string;
    payload: unknown;
  }
) {
  const { error } = await admin.from("chakho_webhook_events").insert({
    event_id: data.eventId,
    event_type: data.eventType,
    razorpay_order_id: data.razorpayOrderId,
    razorpay_payment_id: data.paymentId,
    payload: data.payload,
    processing_status: "RECEIVED",
    processing_attempts: 0,
    processed_at: null,
    processing_started_at: null,
    last_error: null,
  });

  if (error?.code === "23505") return "duplicate";
  if (error) {
    console.error("Webhook receipt insert failed:", error);
    throw new Error("Webhook receipt could not be saved");
  }

  return "inserted";
}

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const signature = req.headers.get("x-razorpay-signature") || "";
    const webhookSecret = await getVaultSecret("razorpay_webhook_secret");

    const expected = crypto
      .createHmac("sha256", webhookSecret)
      .update(rawBody)
      .digest("hex");

    if (!signature || !safeEqual(signature, expected)) {
      return NextResponse.json(
        { error: "Invalid webhook signature." },
        { status: 401 }
      );
    }

    let event: any;
    try {
      event = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
    }

    const eventType = String(event?.event || "");

    if (!["payment.captured", "payment.failed"].includes(eventType)) {
      return NextResponse.json({ ok: true, ignored: true });
    }

    const payment = event?.payload?.payment?.entity;
    const razorpayOrderId = String(payment?.order_id || "");
    const paymentId = String(payment?.id || "");
    const gatewayStatus = String(payment?.status || "");
    const currency = String(payment?.currency || "");
    const amountPaise = Number(payment?.amount);

    const eventId =
      req.headers.get("x-razorpay-event-id") ||
      crypto.createHash("sha256").update(rawBody).digest("hex");

    const expectedGatewayStatus =
      eventType === "payment.captured" ? "captured" : "failed";

    if (
      !razorpayOrderId ||
      !paymentId ||
      gatewayStatus !== expectedGatewayStatus ||
      currency !== "INR" ||
      !Number.isSafeInteger(amountPaise) ||
      amountPaise <= 0
    ) {
      return NextResponse.json(
        { error: "Invalid Razorpay payment event." },
        { status: 400 }
      );
    }

    const admin = getSupabaseAdmin();

    let { data: order, error: lookupError } = await admin
      .from("chakho_orders")
      .select("*")
      .eq("razorpay_order_id", razorpayOrderId)
      .maybeSingle();

    if (lookupError) {
      console.error("Webhook order lookup failed:", lookupError);
      return NextResponse.json(
        { error: "Order lookup failed." },
        { status: 500 }
      );
    }

    if (!order) {
      const { data: intent, error: intentError } = await admin
        .from("chakho_checkout_intents")
        .select("*")
        .eq("razorpay_order_id", razorpayOrderId)
        .maybeSingle();

      if (intentError) {
        console.error("Webhook checkout intent lookup failed:", intentError);
        return NextResponse.json(
          { error: "Checkout intent lookup failed." },
          { status: 500 }
        );
      }

      if (!intent) {
        return NextResponse.json(
          { error: "Matching checkout session not found." },
          { status: 500 }
        );
      }

      const intentAmount = Number(intent.total_amount);
      const intentExpectedPaise = Math.round(intentAmount * 100);
      const intentMethod = String(intent.order_payload?.payment_method || "");

      if (
        !Number.isFinite(intentAmount) ||
        intentAmount <= 0 ||
        !Number.isSafeInteger(intentExpectedPaise) ||
        amountPaise !== intentExpectedPaise ||
        !["UPI", "CARD"].includes(intentMethod)
      ) {
        console.error("Webhook checkout intent amount/method mismatch.");
        return NextResponse.json(
          { error: "Payment amount or method mismatch." },
          { status: 409 }
        );
      }

      await receiveWebhookEvent(admin, {
        eventId,
        eventType,
        razorpayOrderId,
        paymentId,
        payload: event,
      });

      if (eventType === "payment.failed") {
        const [failedKeyId, failedKeySecret] = await Promise.all([
          getVaultSecret("razorpay_key_id"),
          getVaultSecret("razorpay_key_secret"),
        ]);

        const failedGatewayResponse = await fetch(
          `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`,
          {
            headers: {
              Authorization:
                "Basic " +
                Buffer.from(`${failedKeyId}:${failedKeySecret}`).toString("base64"),
            },
            cache: "no-store",
          }
        );

        if (!failedGatewayResponse.ok) {
          return NextResponse.json(
            { error: "Failed payment verification requires retry." },
            { status: 502 }
          );
        }

        const failedGatewayPayment = await failedGatewayResponse.json();

        if (
          failedGatewayPayment.id !== paymentId ||
          failedGatewayPayment.order_id !== razorpayOrderId ||
          failedGatewayPayment.status !== "failed" ||
          failedGatewayPayment.currency !== "INR" ||
          Number(failedGatewayPayment.amount) !== amountPaise
        ) {
          return NextResponse.json(
            { error: "Failed payment details do not match webhook." },
            { status: 409 }
          );
        }

        const { data: failedIntent, error: failedIntentError } = await admin
          .from("chakho_checkout_intents")
          .update({
            status: "FAILED",
            failure_code: payment?.error_code ? String(payment.error_code) : null,
            failure_description: payment?.error_description
              ? String(payment.error_description)
              : null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", intent.id)
          .eq("status", "CREATED")
          .select("id")
          .maybeSingle();

        if (failedIntentError) {
          console.error("Checkout intent failure update failed:", failedIntentError);
          return NextResponse.json(
            { error: "Checkout failure update failed; retry required." },
            { status: 500 }
          );
        }

        if (!failedIntent) {
          const { data: currentIntent, error: currentIntentError } = await admin
            .from("chakho_checkout_intents")
            .select("status")
            .eq("id", intent.id)
            .maybeSingle();

          if (currentIntentError || !currentIntent) {
            return NextResponse.json(
              { error: "Checkout intent status could not be verified." },
              { status: 500 }
            );
          }

          if (currentIntent.status !== "FAILED") {
            const { error: reviewError } = await admin
              .from("chakho_webhook_events")
              .update({
                processing_status: "REVIEW_REQUIRED",
                last_error: "Failed payment received for an intent not in CREATED or FAILED state.",
              })
              .eq("event_id", eventId);

            if (reviewError) {
              return NextResponse.json(
                { error: "Webhook requires review; receipt update failed." },
                { status: 500 }
              );
            }

            return NextResponse.json({
              ok: true,
              status: "REVIEW_REQUIRED",
              checkoutIntent: true,
            });
          }
        }

        const { error: failedReceiptError } = await admin
          .from("chakho_webhook_events")
          .update({
            processing_status: "PROCESSED",
            processed_at: new Date().toISOString(),
            last_error: null,
          })
          .eq("event_id", eventId);

        if (failedReceiptError) {
          console.error("Failed webhook receipt update failed:", failedReceiptError);
          return NextResponse.json(
            { error: "Webhook receipt update failed; retry required." },
            { status: 500 }
          );
        }

        return NextResponse.json({
          ok: true,
          status: "PROCESSED",
          eventType,
          checkoutIntent: true,
        });
      }

      const [razorpayKeyId, razorpayKeySecret] = await Promise.all([
        getVaultSecret("razorpay_key_id"),
        getVaultSecret("razorpay_key_secret"),
      ]);

      const gatewayResponse = await fetch(
        `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`,
        {
          headers: {
            Authorization:
              "Basic " +
              Buffer.from(`${razorpayKeyId}:${razorpayKeySecret}`).toString("base64"),
          },
          cache: "no-store",
        }
      );

      if (!gatewayResponse.ok) {
        console.error("Webhook gateway payment verification failed:", gatewayResponse.status);
        return NextResponse.json(
          { error: "Gateway payment verification failed; retry required." },
          { status: 502 }
        );
      }

      const gatewayPayment = await gatewayResponse.json();

      if (
        gatewayPayment.id !== paymentId ||
        gatewayPayment.order_id !== razorpayOrderId ||
        gatewayPayment.status !== "captured" ||
        gatewayPayment.currency !== "INR" ||
        Number(gatewayPayment.amount) !== amountPaise
      ) {
        return NextResponse.json(
          { error: "Gateway payment details do not match webhook." },
          { status: 409 }
        );
      }

      // Prevent a captured payment from being linked to another order or intent.
      const { data: reusedOrderPayment, error: reusedOrderError } = await admin
        .from("chakho_orders")
        .select("id")
        .or(
          `razorpay_payment_id.eq.${paymentId},payment_id.eq.${paymentId}`
        )
        .limit(1)
        .maybeSingle();

      const { data: reusedIntentPayment, error: reusedIntentError } = await admin
        .from("chakho_checkout_intents")
        .select("id")
        .eq("razorpay_payment_id", paymentId)
        .neq("id", intent.id)
        .limit(1)
        .maybeSingle();

      if (reusedOrderError || reusedIntentError) {
        console.error("Webhook intent payment ownership check failed.");
        return NextResponse.json(
          { error: "Could not validate payment ownership." },
          { status: 500 }
        );
      }

      if (reusedOrderPayment || reusedIntentPayment) {
        return NextResponse.json(
          { error: "Payment is already linked to another order or checkout." },
          { status: 409 }
        );
      }

      const checkoutSignature = crypto
        .createHmac("sha256", razorpayKeySecret)
        .update(`${razorpayOrderId}|${paymentId}`)
        .digest("hex");

      const { error: finalizeError } = await admin.rpc(
        "chakho_finalize_checkout_intent",
        {
          p_razorpay_order_id: razorpayOrderId,
          p_razorpay_payment_id: paymentId,
          p_razorpay_signature: checkoutSignature,
        }
      );

      if (finalizeError) {
        console.error("Webhook checkout intent finalization failed:", finalizeError);
        return NextResponse.json(
          { error: "Checkout finalization failed; retry required." },
          { status: 500 }
        );
      }

      const { data: finalizedOrder, error: finalizedLookupError } = await admin
        .from("chakho_orders")
        .select("*")
        .eq("razorpay_order_id", razorpayOrderId)
        .maybeSingle();

      if (finalizedLookupError || !finalizedOrder) {
        console.error("Finalized webhook order lookup failed:", finalizedLookupError);
        return NextResponse.json(
          { error: "Finalized order could not be loaded." },
          { status: 500 }
        );
      }

      order = finalizedOrder;
    }

    const orderAmount = Number(order.total_amount);
    const expectedPaise = Math.round(orderAmount * 100);

    if (
      !Number.isFinite(orderAmount) ||
      orderAmount <= 0 ||
      !Number.isSafeInteger(expectedPaise) ||
      amountPaise !== expectedPaise ||
      !["UPI", "CARD"].includes(String(order.payment_method))
    ) {
      console.error("Webhook amount/method mismatch:", order.id);
      return NextResponse.json(
        { error: "Payment amount or method mismatch." },
        { status: 409 }
      );
    }

    // A gateway payment ID must not belong to another CHAKHO order.
    const { data: reusedPayment, error: reuseError } = await admin
      .from("chakho_orders")
      .select("id")
      .or(
        `razorpay_payment_id.eq.${paymentId},payment_id.eq.${paymentId}`
      )
      .neq("id", order.id)
      .limit(1)
      .maybeSingle();

    if (reuseError) {
      console.error("Webhook payment ownership check failed:", reuseError);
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

    // Persist receipt before processing. Duplicate receipt is allowed:
    // the database RPC decides whether it is already terminal or retryable.
    await receiveWebhookEvent(admin, {
      eventId,
      eventType,
      razorpayOrderId,
      paymentId,
      payload: event,
    });

    const { data: result, error: processError } = await admin.rpc(
      "chakho_process_razorpay_webhook",
      {
        p_event_id: eventId,
        p_event_type: eventType,
        p_razorpay_order_id: razorpayOrderId,
        p_payment_id: paymentId,
        // Database order amount is in rupees; Razorpay amount is paise.
        p_amount: orderAmount,
        p_currency: currency,
        p_gateway_payment_status: gatewayStatus,
        p_failure_code: payment?.error_code
          ? String(payment.error_code)
          : null,
        p_failure_description: payment?.error_description
          ? String(payment.error_description)
          : null,
      }
    );

    if (processError) {
      console.error("Webhook transactional processing failed:", processError);
      // Receipt remains RECEIVED (or retryable FAILED) for another delivery.
      return NextResponse.json(
        { error: "Webhook processing failed; retry required." },
        { status: 500 }
      );
    }

    if (!result || typeof result !== "object") {
      console.error("Unexpected webhook RPC response:", result);
      return NextResponse.json(
        { error: "Invalid webhook processor response." },
        { status: 500 }
      );
    }

    if (result.busy) {
      return NextResponse.json(
        { ok: false, status: "PROCESSING", retry: true },
        { status: 503 }
      );
    }

    if (result.status === "REVIEW_REQUIRED") {
      return NextResponse.json({
        ok: true,
        status: "REVIEW_REQUIRED",
        refundReviewRequired: Boolean(result.refund_review_required),
        reason: result.reason || null,
      });
    }

    if (result.status !== "PROCESSED") {
      console.error("Unexpected webhook processing status:", result);
      return NextResponse.json(
        { error: "Webhook event was not processed." },
        { status: 500 }
      );
    }

    // Audit is supplementary. Payment processing has already committed.
    if (
      eventType === "payment.captured" &&
      !result.duplicate &&
      !result.duplicate_payment
    ) {
      const cancelled = order.status === "CANCELLED";
      const nextStatus =
        order.status === "PENDING_PAYMENT" ? "CONFIRMED" : order.status;

      const { error: auditError } = await admin
        .from("chakho_order_audits")
        .insert({
          order_id: order.id,
          actor_role: "razorpay_webhook",
          action: cancelled
            ? "PAYMENT_CAPTURED_AFTER_CANCELLATION_REVIEW_REQUIRED"
            : "PAYMENT_CAPTURED",
          old_status: order.status,
          new_status: nextStatus,
          old_payment_status: order.payment_status,
          new_payment_status: "PAID",
          meta: {
            event_id: eventId,
            razorpay_order_id: razorpayOrderId,
            razorpay_payment_id: paymentId,
            amount: amountPaise,
            currency,
            refund_review_required: cancelled,
          },
        });

      if (auditError) {
        console.error("Webhook audit insert failed:", auditError);
      }
    }

    return NextResponse.json({
      ok: true,
      status: "PROCESSED",
      eventType,
      paymentStatus: result.payment_status || null,
      orderStatus: result.order_status || null,
      duplicate: Boolean(result.duplicate || result.duplicate_payment),
    });
  } catch (err) {
    console.error("POST /api/webhooks/razorpay error:", err);
    return NextResponse.json(
      { error: "Webhook processing error." },
      { status: 500 }
    );
  }
}

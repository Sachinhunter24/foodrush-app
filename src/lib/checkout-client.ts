"use client";

export interface CheckoutItem {
  id: string;
  name: string;
  price: number;
  qty: number;
}

export interface CheckoutPayload {
  restaurantId: string;
  addressId: string;
  accountPhone: string;
  customerName: string;
  deliveryAddress: string;
  pincode: string;
  paymentMethod: "UPI" | "COD";
  items: CheckoutItem[];
  lat?: number | null;
  lng?: number | null;
  idempotencyKey?: string;
  accessToken?: string;
  userId?: string;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, handler: (response: any) => void) => void;
    };
  }
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === "undefined") {
      resolve(false);
      return;
    }

    if (window.Razorpay) {
      resolve(true);
      return;
    }

    let script = document.getElementById(
      "razorpay-checkout-js"
    ) as HTMLScriptElement | null;

    const isNewScript = !script;

    if (!script) {
      script = document.createElement("script");
      script.id = "razorpay-checkout-js";
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.async = true;
    }

    let settled = false;
    let timeout: ReturnType<typeof setTimeout>;

    const finish = (success: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      script?.removeEventListener("load", onLoad);
      script?.removeEventListener("error", onError);

      if (!success) script?.remove();

      resolve(success && !!window.Razorpay);
    };

    const onLoad = () => finish(true);
    const onError = () => finish(false);

    // Attach listeners before appending a new script.
    script.addEventListener("load", onLoad, { once: true });
    script.addEventListener("error", onError, { once: true });

    timeout = setTimeout(() => finish(false), 15000);

    if (isNewScript) {
      document.body.appendChild(script);
    }

    // Handles a script that loaded before this call.
    if (window.Razorpay) finish(true);
  });
}

export async function startChakhoCheckout(payload: CheckoutPayload): Promise<{
  ok: boolean;
  error?: string;
  order?: Record<string, unknown>;
}> {

  // CHAKHO_MANDATORY_VALIDATION_GATE
  const cleanPhone = String(payload.accountPhone || "").replace(/\D/g, "");
  const cleanPin = String(payload.pincode || "").trim();

  if (!payload.customerName?.trim() || payload.customerName.trim().length < 2)
    return { ok: false, error: "Please enter your customer name." };
  if (!/^[6-9]\d{9}$/.test(cleanPhone))
    return { ok: false, error: "Please enter a valid 10-digit Indian mobile number." };
  if (!payload.deliveryAddress?.trim())
    return { ok: false, error: "Please enter your complete delivery address." };
  if (!/^\d{6}$/.test(cleanPin))
    return { ok: false, error: "Please enter a valid 6-digit PIN code." };
  if (!payload.restaurantId?.trim())
    return { ok: false, error: "Restaurant could not be verified. Please refresh the menu." };
  if (!payload.addressId?.trim())
    return { ok: false, error: "Delivery address could not be verified." };
  if (!Array.isArray(payload.items) || payload.items.length === 0)
    return { ok: false, error: "Your cart is empty." };


  const storageKey = `chakho_checkout_idempotency:${payload.userId || 'guest'}`;
  const cartFingerprint = JSON.stringify({
    restaurantId: payload.restaurantId,
    userId: payload.userId || null,
    addressId: payload.addressId,
    accountPhone: payload.accountPhone,
    customerName: payload.customerName.trim(),
    deliveryAddress: payload.deliveryAddress.trim(),
    pincode: payload.pincode,
    paymentMethod: payload.paymentMethod,
    lat: payload.lat ?? null,
    lng: payload.lng ?? null,
    items: payload.items.map(({ id, qty, price }) => ({ id, qty, price })),
  });

  let idemKey = payload.idempotencyKey || "";

  if (!idemKey && typeof window !== "undefined") {
    try {
      const saved = JSON.parse(
        window.localStorage.getItem(storageKey) || "null"
      );

      if (saved?.fingerprint === cartFingerprint && saved?.key) {
        idemKey = String(saved.key);
      }
    } catch {
      idemKey = "";
    }
  }

  if (!idemKey) {
    const randomId =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

    idemKey = `CHK-${randomId}`;

    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(
          storageKey,
          JSON.stringify({ fingerprint: cartFingerprint, key: idemKey })
        );
      } catch {
        // Checkout continues; server-side idempotency remains authoritative.
      }
    }
  }

  const clearCheckoutKey = () => {
    if (typeof window === "undefined") return;
    try {
      const saved = JSON.parse(
        window.localStorage.getItem(storageKey) || "null"
      );
      if (saved?.key === idemKey) {
        window.localStorage.removeItem(storageKey);
      }
    } catch {
      // Storage cleanup is best-effort.
    }
  };

  const { accessToken, userId, ...checkoutPayload } = payload;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "x-idempotency-key": idemKey,
  };

  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const createRes = await fetch("/api/orders/create", {
    method: "POST",
    headers,
    body: JSON.stringify({
      ...checkoutPayload,
      idempotencyKey: idemKey,
    }),
  });

  let createData: any;
  try {
    createData = await createRes.json();
  } catch {
    return { ok: false, error: "Server returned an unreadable response. Please check your orders before retrying." };
  }

  if (!createRes.ok) {
    return {
      ok: false,
      error: createData.error || "Could not create order.",
    };
  }

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(`chakho_account_phone:${payload.userId || "guest"}`, payload.accountPhone);
    } catch {
      // Optional convenience only; checkout must not fail.
    }
  }

  if (payload.paymentMethod === "UPI" && createData.order?.payment_status === "PAID") {
    clearCheckoutKey()
    if (createData.order?.status === "CANCELLED") {
      return { ok: false, error: "Payment was captured for a cancelled order. Please contact support; do not pay again." }
    }
    return { ok: true, order: createData.order }
  }

  if (payload.paymentMethod === "COD") {
    if (createData.order?.status !== "CONFIRMED") {
      return {
        ok: false,
        error: "COD order was not confirmed by the server.",
      };
    }

    clearCheckoutKey();
    return { ok: true, order: createData.order };
  }

  const razorpay = createData.razorpay;

  if (
    !razorpay?.keyId ||
    !razorpay?.razorpayOrderId ||
    !razorpay?.amountPaise
  ) {
    return {
      ok: false,
      error: "Online payment could not be initialized. Your order has not been confirmed. Please contact support before retrying.",
    };
  }

  const scriptLoaded = await loadRazorpayScript();

  if (!scriptLoaded || !window.Razorpay) {
    return {
      ok: false,
      error: "Unable to load Razorpay checkout. Please try again.",
    };
  }

  return new Promise((resolve) => {
    try {
    const rzp = new window.Razorpay!({
      key: razorpay.keyId,
      amount: razorpay.amountPaise,
      currency: razorpay.currency || "INR",
      name: "Chakho",
      description: `Order ${createData.order?.order_code || ""}`,
      order_id: razorpay.razorpayOrderId,
      prefill: {
        name: payload.customerName,
        contact: payload.accountPhone,
      },
      theme: { color: "#111111" },
      handler: async (response: {
        razorpay_order_id: string;
        razorpay_payment_id: string;
        razorpay_signature: string;
      }) => {
        try {
          const verifyRes = await fetch("/api/payments/verify", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(accessToken
                ? { Authorization: `Bearer ${accessToken}` }
                : {}),
            },
            body: JSON.stringify(response),
          });

          let verifyData: any;
          try {
            verifyData = await verifyRes.json();
          } catch {
            resolve({
              ok: false,
              error: "Payment response could not be read. Check your order status before retrying.",
            });
            return;
          }

          if (!verifyRes.ok || !verifyData.verified) {
            resolve({
              ok: false,
              error: verifyData.error || "Payment verification failed.",
            });
            return;
          }

          clearCheckoutKey();
          resolve({ ok: true, order: verifyData.order });
        } catch {
          resolve({
            ok: false,
            error: "Network error while verifying payment. Do not place another order until you check your order status.",
          });
        }
      },
      modal: {
        ondismiss: () => {
          resolve({
            ok: false,
            error: "PAYMENT_CANCELLED_BY_CUSTOMER",
          });
        },
      },
    });

    rzp.on("payment.failed", (response) => {
      const description = response?.error?.description;
      resolve({
        ok: false,
        error: typeof description === "string" && description.trim()
          ? `Payment failed: ${description}`
          : "Payment failed. Check your order status before retrying.",
      });
    });

    rzp.open();
    } catch {
      resolve({
        ok: false,
        error: "Razorpay checkout could not be opened. Check your order status before retrying.",
      });
    }
  });
}

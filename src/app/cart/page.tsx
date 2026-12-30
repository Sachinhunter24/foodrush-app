"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { MapPin, Plus, Pencil, ShoppingBag, ShieldCheck } from "lucide-react";
import { startChakhoCheckout } from "@/lib/checkout-client";
import { createClient } from "../../../lib/supabase/client";
import { useCartStore } from "../../../lib/cartStore";

const supabase = createClient();

interface CartEntry {
  id: string;
  name: string;
  price: number;
  qty: number;
  image?: string;
}

interface SavedAddress {
  id: string;
  tag: string;
  label: string;
  address_line: string;
  pincode: string;
  latitude: number | null;
  longitude: number | null;
  is_default: boolean;
}

function formatINR(value: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(value || 0);
}

export default function CartCheckoutPage() {
  const router = useRouter();
  const storeItems = useCartStore((state) => state.items);
  const increaseQuantity = useCartStore((state) => state.increaseQuantity);
  const decreaseQuantity = useCartStore((state) => state.decreaseQuantity);
  const clearCart = useCartStore((state) => state.clearCart);
  const setCartUser = useCartStore((state) => state.setCartUser);

  const [cartItems, setCartItems] = useState<CartEntry[]>([]);
  const [restaurantId, setRestaurantId] = useState('');
  const [restaurantDeliveryFee, setRestaurantDeliveryFee] = useState(20);
  const [freeDeliveryAbove, setFreeDeliveryAbove] = useState(99);
  const [cartUserId, setCartUserId] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [accountPhone, setAccountPhone] = useState("");
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [selectedAddress, setSelectedAddress] = useState<SavedAddress | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<"UPI" | "COD">("UPI");
  const [codEligible, setCodEligible] = useState(false);
  const [checkingEligibility, setCheckingEligibility] = useState(true);
  const [loadingCustomer, setLoadingCustomer] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [statusMsg, setStatusMsg] = useState("");

  useEffect(() => {
    let active = true;
    fetch('/api/menu', { cache: 'no-store' })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok || !result.success || !result.restaurant?.id) {
          throw new Error(result.error || 'Restaurant information is unavailable.');
        }
        if (active) {
          setRestaurantId(result.restaurant.id);
          setRestaurantDeliveryFee(Number(result.restaurant.delivery_fee ?? 20));
          setFreeDeliveryAbove(Number(result.restaurant.free_delivery_above ?? 99));
        }
      })
      .catch((error) => {
        if (active) setErrorMsg(error instanceof Error ? error.message : 'Restaurant unavailable.');
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;

    const applyUser = (userId: string | null) => {
      if (!active) return;
      setCartUser(userId);
      setCartUserId(userId);
      setAuthReady(true);
      setPaymentMethod("UPI");
      if (!userId) {
        setCheckingEligibility(false);
        setLoadingCustomer(false);
      }
    };

    supabase.auth.getSession().then(({ data }) => {
      applyUser(data.session?.user?.id ?? null);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => applyUser(session?.user?.id ?? null)
    );

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [setCartUser]);

  useEffect(() => {
    const next: CartEntry[] = storeItems.map(({ product, quantity }) => ({
      id: String(product.id),
      name: String(product.name),
      price: Number(product.price),
      qty: quantity,
      image: product.image_url || undefined,
    })).filter((item) =>
      item.id && item.name && Number.isFinite(item.price) &&
      item.price > 0 && Number.isInteger(item.qty) && item.qty > 0
    );

    setCartItems(next);
  }, [storeItems]);

  useEffect(() => {
    if (!authReady) return;

    if (!cartUserId) {
      setLoadingCustomer(false);
      setCheckingEligibility(false);
      setErrorMsg("Please log in to continue checkout.");
      return;
    }

    let active = true;

    async function loadCustomerData() {
      setLoadingCustomer(true);
      setCheckingEligibility(true);
      setErrorMsg("");

      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const token = sessionData.session?.access_token;
        const userId = sessionData.session?.user?.id;

        if (!token || !userId || userId !== cartUserId) {
          throw new Error("Your session changed. Please refresh checkout.");
        }

        const [profileResult, addressResponse, eligibilityResponse] =
          await Promise.all([
            supabase
              .from("profiles")
              .select("full_name, phone")
              .eq("id", userId)
              .maybeSingle(),
            fetch("/api/customer/address", {
              headers: { Authorization: `Bearer ${token}` },
              cache: "no-store",
            }),
            fetch("/api/orders/cod-eligibility", {
              headers: { Authorization: `Bearer ${token}` },
              cache: "no-store",
            }),
          ]);

        if (!active) return;

        const metadata = sessionData.session?.user?.user_metadata || {};
        setCustomerName(
          profileResult.data?.full_name ||
          metadata.full_name ||
          metadata.name ||
          ""
        );
        setAccountPhone(
          profileResult.data?.phone ||
          sessionData.session?.user?.phone ||
          ""
        );

        if (!addressResponse.ok) {
          throw new Error("Could not load your saved delivery addresses.");
        }

        const addressResult = await addressResponse.json();
        const list: SavedAddress[] = addressResult.addresses || [];
        setAddresses(list);

        const storedId = localStorage.getItem(
          `chakho_checkout_address_id:${userId}`
        );
        const chosen =
          list.find((item) => item.id === storedId) ||
          list.find((item) => item.is_default) ||
          list[0] ||
          null;

        setSelectedAddress(chosen);

        if (chosen) {
          localStorage.setItem(
            `chakho_checkout_address_id:${userId}`,
            chosen.id
          );
          localStorage.setItem(
            `chakho_delivery_address:${userId}`,
            chosen.address_line
          );
          localStorage.setItem(
            `chakho_pincode:${userId}`,
            chosen.pincode || ""
          );
          if (chosen.latitude != null && chosen.longitude != null) {
            localStorage.setItem(`chakho_lat:${userId}`, String(chosen.latitude));
            localStorage.setItem(`chakho_lng:${userId}`, String(chosen.longitude));
          }
        }

        if (eligibilityResponse.ok) {
          const eligibility = await eligibilityResponse.json();
          if (active) setCodEligible(eligibility.eligible === true);
        } else {
          setCodEligible(false);
        }
      } catch (error) {
        if (active) {
          setCodEligible(false);
          setErrorMsg(
            error instanceof Error
              ? error.message
              : "Unable to load checkout details."
          );
        }
      } finally {
        if (active) {
          setLoadingCustomer(false);
          setCheckingEligibility(false);
        }
      }
    }

    loadCustomerData();
    return () => { active = false; };
  }, [authReady, cartUserId]);

  const subtotal = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.price * item.qty, 0),
    [cartItems]
  );

  const deliveryFee = cartItems.length && subtotal < freeDeliveryAbove ? restaurantDeliveryFee : 0;
  const grandTotal = subtotal + deliveryFee;

  function updateQty(id: string, delta: number) {
    if (delta > 0) increaseQuantity(id);
    else decreaseQuantity(id);
  }

  async function handlePlaceOrder(event: React.FormEvent) {
    event.preventDefault();
    setErrorMsg("");
    setStatusMsg("");

    if (!cartItems.length) {
      setErrorMsg("Your cart is empty. Add items before checkout.");
      return;
    }
    if (!customerName.trim() || customerName.trim().length < 2) {
      window.alert("Please set your name in your profile before placing the order.");
      return;
    }
    if (!/^[6-9]\d{9}$/.test(accountPhone.trim())) {
      window.alert("Please set a valid 10-digit mobile number in your profile.");
      return;
    }
    if (!selectedAddress) {
      window.alert("Please add and select your delivery address before placing the order.");
      return;
    }
    if (
      !selectedAddress.address_line ||
      !/^\d{6}$/.test(selectedAddress.pincode || "")
    ) {
      window.alert("Your delivery address is incomplete. Please update your address and pincode.");
      return;
    }
    if (paymentMethod === "COD" && !codEligible) {
      setPaymentMethod("UPI");
      window.alert("COD is available only after your first successful online order. Online payment has been selected.");
      return;
    }


    setSubmitting(true);

    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      const userId = data.session?.user?.id;

      if (!token || !userId || userId !== cartUserId) {
        throw new Error("Your account changed. Please refresh checkout.");
      }

      const checkoutAddress = selectedAddress;
      const hasGpsCoordinates =
        checkoutAddress.latitude != null &&
        checkoutAddress.longitude != null &&
        Number.isFinite(Number(checkoutAddress.latitude)) &&
        Number.isFinite(Number(checkoutAddress.longitude)) &&
        Number(checkoutAddress.latitude) >= -90 &&
        Number(checkoutAddress.latitude) <= 90 &&
        Number(checkoutAddress.longitude) >= -180 &&
        Number(checkoutAddress.longitude) <= 180;

      const result = await startChakhoCheckout({
        restaurantId,
        addressId: checkoutAddress.id,
        accountPhone: accountPhone.trim(),
        customerName: customerName.trim(),
        deliveryAddress: checkoutAddress.address_line,
        pincode: checkoutAddress.pincode,
        paymentMethod,
        items: cartItems.map(({ id, name, price, qty }) => ({
          id, name, price, qty,
        })),
        lat: hasGpsCoordinates ? Number(checkoutAddress.latitude) : null,
        lng: hasGpsCoordinates ? Number(checkoutAddress.longitude) : null,
        accessToken: token,
        userId,
      });

      if (!result.ok) {
        if (result.error === "PAYMENT_CANCELLED_BY_CUSTOMER") return;
        setErrorMsg(result.error || "Order could not be completed.");
        return;
      }

      clearCart();
      window.localStorage.removeItem(`foodrush-customer-cart:${userId}`);
      setCartItems([]);
      setStatusMsg("Order confirmed. Opening your orders...");
      router.push("/orders");
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : "Unexpected checkout error."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto max-w-3xl space-y-5 px-4 py-6 pb-12 sm:px-6">
      <header className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-neutral-900 text-white">
          <ShoppingBag className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Your Cart</h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            Review your items and confirm delivery.
          </p>
        </div>
      </header>

      {errorMsg && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
          {errorMsg}
        </div>
      )}
      {statusMsg && (
        <div role="status" className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800 dark:border-green-900 dark:bg-green-950 dark:text-green-200">
          {statusMsg}
        </div>
      )}

      <section className="rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-4 shadow-sm sm:p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-bold">Order items</h2>
          <Link href="/" className="text-xs font-bold text-neutral-600 dark:text-neutral-300 underline underline-offset-4">
            Add more
          </Link>
        </div>

        {cartItems.length === 0 ? (
          <div className="py-8 text-center">
            <ShoppingBag className="mx-auto mb-2 h-8 w-8 text-neutral-300" />
            <p className="text-sm text-neutral-500 dark:text-neutral-400">Your cart is empty.</p>
            <Link href="/" className="mt-3 inline-block rounded-xl bg-neutral-900 px-5 py-2.5 text-sm font-bold text-white">
              Browse menu
            </Link>
          </div>
        ) : (
          <div className="divide-y divide-neutral-100 dark:divide-neutral-700">
            {cartItems.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{item.name}</p>
                  <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                    {formatINR(item.price)} each
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button type="button" onClick={() => updateQty(item.id, -1)} aria-label={`Decrease ${item.name}`} className="h-8 w-8 rounded-lg border border-neutral-300 bg-white text-neutral-900 font-bold dark:border-neutral-600 dark:bg-neutral-700 dark:text-white">−</button>
                  <span className="w-5 text-center text-sm font-semibold">{item.qty}</span>
                  <button type="button" onClick={() => updateQty(item.id, 1)} disabled={item.qty >= 20} aria-label={`Increase ${item.name}`} className="h-8 w-8 rounded-lg border border-neutral-300 bg-white text-neutral-900 font-bold dark:border-neutral-600 dark:bg-neutral-700 dark:text-white disabled:cursor-not-allowed disabled:opacity-40">+</button>
                  <span className="w-20 text-right text-sm font-bold">{formatINR(item.price * item.qty)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-4 shadow-sm sm:p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-bold">Deliver to</h2>
            <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
              Your saved delivery address
            </p>
          </div>
          <Link
            href="/profile/addresses?returnTo=cart"
            className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 dark:border-neutral-600 px-3 py-2 text-xs font-bold hover:bg-neutral-50 dark:bg-neutral-800"
          >
            <Plus className="h-3.5 w-3.5" /> Add
          </Link>
        </div>

        {loadingCustomer ? (
          <p className="rounded-xl bg-neutral-50 dark:bg-neutral-800 p-4 text-sm text-neutral-500 dark:text-neutral-400">
            Loading your saved details...
          </p>
        ) : !cartUserId ? (
          <div className="rounded-xl bg-neutral-50 dark:bg-neutral-800 p-4">
            <p className="text-sm font-semibold">Login required</p>
            <Link href="/login" className="mt-2 inline-block text-sm font-bold underline">
              Login to continue
            </Link>
          </div>
        ) : selectedAddress ? (
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white dark:bg-neutral-900 px-2.5 py-1 text-xs font-bold text-neutral-700 dark:text-neutral-200">
                <MapPin className="h-3.5 w-3.5" />
                {selectedAddress.label || selectedAddress.tag}
              </span>
              <Link href="/profile/addresses?returnTo=cart" className="inline-flex items-center gap-1 text-xs font-bold text-neutral-700 dark:text-neutral-200 underline underline-offset-4">
                <Pencil className="h-3 w-3" /> Change
              </Link>
            </div>
            <p className="text-sm font-bold text-neutral-900 dark:text-neutral-100">{customerName || "Name not added"}</p>
            <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-300">{accountPhone || "Mobile number not added"}</p>
            <p className="mt-3 text-sm leading-6 text-neutral-800 dark:text-neutral-200">
              {selectedAddress.address_line}
            </p>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              PIN: {selectedAddress.pincode}
            </p>
            {addresses.length > 1 && (
              <p className="mt-3 border-t border-neutral-200 dark:border-neutral-700 pt-3 text-xs text-neutral-500 dark:text-neutral-400">
                {addresses.length} saved addresses. Use Change to select another for this order.
              </p>
            )}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-neutral-300 dark:border-neutral-600 p-5 text-center">
            <MapPin className="mx-auto mb-2 h-6 w-6 text-neutral-400" />
            <p className="text-sm font-semibold">No saved address found</p>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">Add your delivery address to continue.</p>
            <Link href="/profile/addresses?returnTo=cart" className="mt-3 inline-flex items-center gap-1 rounded-xl bg-neutral-900 px-4 py-2.5 text-xs font-bold text-white">
              <Plus className="h-3.5 w-3.5" /> Add delivery address
            </Link>
          </div>
        )}

        {( !customerName || !/^[6-9]\d{9}$/.test(accountPhone.trim()) ) && cartUserId && !loadingCustomer && (
          <div className="mt-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-200">
            Complete your name and mobile number in your profile before ordering.
            <Link href="/profile/edit" className="ml-1 font-bold underline">Update profile</Link>
          </div>
        )}
      </section>

      <form onSubmit={handlePlaceOrder} className="space-y-4">
        <section className="rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-4 shadow-sm sm:p-5">
          <h2 className="mb-3 font-bold">Payment method</h2>
          <button
            type="button"
            onClick={() => setPaymentMethod("UPI")}
            className={`w-full rounded-xl border p-3.5 text-left transition ${
              paymentMethod === "UPI"
                ? "border-neutral-900 bg-neutral-50 dark:bg-neutral-800 ring-1 ring-neutral-900"
                : "border-neutral-200 dark:border-neutral-700"
            }`}
          >
            <span className="block text-sm font-bold">Pay online</span>
            <span className="mt-1 block text-xs text-neutral-500 dark:text-neutral-400">
              UPI, cards and supported Razorpay methods
            </span>
          </button>

          <div className="mt-3">
            {checkingEligibility ? (
              <p className="text-xs text-neutral-500 dark:text-neutral-400">Checking Cash on Delivery eligibility...</p>
            ) : codEligible ? (
              <button
                type="button"
                onClick={() => setPaymentMethod("COD")}
                className={`w-full rounded-xl border p-3.5 text-left transition ${
                  paymentMethod === "COD"
                    ? "border-neutral-900 bg-neutral-50 dark:bg-neutral-800 ring-1 ring-neutral-900"
                    : "border-neutral-200 dark:border-neutral-700"
                }`}
              >
                <span className="block text-sm font-bold">Cash on Delivery</span>
                <span className="mt-1 block text-xs text-neutral-500 dark:text-neutral-400">
                  Available for eligible returning customers
                </span>
              </button>
            ) : (
              <p className="rounded-xl bg-neutral-50 dark:bg-neutral-800 p-3 text-xs text-neutral-500 dark:text-neutral-400">
                Cash on Delivery becomes available after your first successful online order.
              </p>
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-4 shadow-sm sm:p-5">
          <h2 className="mb-3 font-bold">Bill details</h2>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between text-neutral-600 dark:text-neutral-300">
              <span>Item subtotal</span><span>{formatINR(subtotal)}</span>
            </div>
            <div className="flex justify-between text-neutral-600 dark:text-neutral-300">
              <span>Delivery fee</span><span>{formatINR(deliveryFee)}</span>
            </div>
            <div className="flex justify-between border-t border-neutral-200 dark:border-neutral-700 pt-3 text-base font-extrabold">
              <span>To pay</span><span>{formatINR(grandTotal)}</span>
            </div>
          </div>
        </section>

        <button
          type="submit"
          disabled={
            submitting || loadingCustomer || checkingEligibility ||
            cartItems.length === 0 || !cartUserId
          }
          className="w-full rounded-2xl bg-neutral-900 py-4 text-sm font-extrabold text-white shadow-sm transition hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ? "Please wait…" : `Place order · ${formatINR(grandTotal)}`}
        </button>
        <p className="flex items-center justify-center gap-1.5 text-center text-xs text-neutral-500 dark:text-neutral-400">
          <ShieldCheck className="h-3.5 w-3.5" />
          Order confirmation requires successful server-side verification.
        </p>
      </form>
    </main>
  );
}

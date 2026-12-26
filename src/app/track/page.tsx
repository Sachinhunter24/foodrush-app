"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createBrowserClient } from "@supabase/ssr";

type Order = {
  id: string;
  order_code?: string;
  order_number?: string;
  status?: string;
  order_status?: string;
  payment_status?: string;
  payment_method?: string;
  grand_total?: number | string;
  total_amount?: number | string;
  delivery_address?: any;
  created_at?: string;
  updated_at?: string;
};

const money = (value: unknown) =>
  `₹${Number(value || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 2,
  })}`;

const getStatus = (order: Order) =>
  String(order.status || order.order_status || "PROCESSING").toUpperCase();

const getAddress = (value: any) => {
  if (!value) return "Delivery address unavailable";
  if (typeof value === "string") return value;
  return [
    value.addressLine1,
    value.address_line1,
    value.address,
    value.landmark,
    value.city,
    value.state,
    value.pincode,
  ].filter(Boolean).join(", ") || "Delivery address unavailable";
};

const statusSteps = [
  "CONFIRMED",
  "PREPARING",
  "READY_FOR_PICKUP",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];

function statusMessage(status: string) {
  const messages: Record<string, string> = {
    PENDING_PAYMENT: "Waiting for payment verification.",
    CONFIRMED: "Your order has been confirmed.",
    PREPARING: "The kitchen is preparing your food.",
    READY_FOR_PICKUP: "Your order is ready for pickup.",
    OUT_FOR_DELIVERY: "Your order is on its way!",
    DELIVERED: "Your order has been delivered.",
    CANCELLED: "This order has been cancelled.",
  };
  return messages[status] || "Your order is being processed.";
}

export default function TrackOrderPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [signedIn, setSignedIn] = useState(false);

  const supabase = useMemo(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key =
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (!url || !key) return null;

    try {
      return createBrowserClient(url, key);
    } catch {
      return null;
    }
  }, []);

  const loadOrders = useCallback(async () => {
    setRefreshing(true);
    setError("");

    try {
      if (!supabase) {
        throw new Error("Supabase configuration is missing.");
      }

      const { data, error: authError } = await supabase.auth.getSession();
      if (authError) throw authError;

      const token = data.session?.access_token;
      setSignedIn(Boolean(token));

      if (!token) {
        setOrders([]);
        throw new Error("Please log in to track your orders.");
      }

      const response = await fetch("/api/orders/list?scope=customer", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(result.error || "Unable to load your orders.");
      }

      const rows: Order[] = Array.isArray(result.orders)
        ? result.orders
        : [];

      setOrders(
        rows
          .filter((order) => {
            const status = getStatus(order);
            return status !== "DELIVERED" && status !== "CANCELLED";
          })
          .sort(
            (a, b) =>
              new Date(b.created_at || 0).getTime() -
              new Date(a.created_at || 0).getTime()
          )
      );
    } catch (err: any) {
      setError(err?.message || "Could not refresh order tracking.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [supabase]);

  useEffect(() => {
    loadOrders();
    const timer = window.setInterval(loadOrders, 20000);
    return () => window.clearInterval(timer);
  }, [loadOrders]);

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-8 text-slate-100">
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-black tracking-widest text-orange-400">
              CHAKHO • FOODRUSH
            </p>
            <h1 className="mt-1 text-2xl font-bold">Live Order Tracking</h1>
            <p className="mt-1 text-sm text-slate-400">
              Updates automatically while your order is active.
            </p>
          </div>
          <button
            onClick={loadOrders}
            disabled={refreshing}
            className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold hover:bg-slate-900 disabled:opacity-50"
          >
            {refreshing ? "Refreshing…" : "↻ Refresh"}
          </button>
        </header>

        {error && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-950/30 p-4 text-sm text-amber-200">
            {error}
            {!signedIn && (
              <Link href="/login" className="ml-2 font-bold underline">
                Login
              </Link>
            )}
          </div>
        )}

        {loading ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center text-slate-400">
            Loading your active orders…
          </div>
        ) : !error && orders.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center">
            <div className="text-4xl">🍽️</div>
            <h2 className="mt-3 text-lg font-bold">No active orders</h2>
            <p className="mt-2 text-sm text-slate-400">
              New orders will appear here. Delivered and cancelled orders remain in your order history.
            </p>
            <Link
              href="/customer"
              className="mt-5 inline-block rounded-xl bg-orange-500 px-5 py-3 font-bold text-white"
            >
              Explore menu
            </Link>
          </div>
        ) : (
          <section className="space-y-4">
            {orders.map((order) => {
              const status = getStatus(order);
              const currentStep = statusSteps.indexOf(status);
              const payment = String(order.payment_status || "PENDING").toUpperCase();

              return (
                <article
                  key={order.id}
                  className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900"
                >
                  <div className="border-b border-slate-800 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-bold text-orange-400">ORDER</p>
                        <p className="mt-1 font-bold">
                          {order.order_code || order.order_number || order.id}
                        </p>
                      </div>
                      <span className="rounded-full bg-blue-900/60 px-3 py-1 text-xs font-bold text-blue-200">
                        {status.replaceAll("_", " ")}
                      </span>
                    </div>
                    <p className="mt-3 text-sm text-slate-300">
                      {statusMessage(status)}
                    </p>
                  </div>

                  <div className="space-y-4 p-5">
                    <div>
                      <p className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
                        Order progress
                      </p>
                      <div className="space-y-3">
                        {statusSteps.map((step, index) => {
                          const completed =
                            currentStep >= 0 && index <= currentStep;
                          return (
                            <div key={step} className="flex items-center gap-3">
                              <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                                completed
                                  ? "bg-emerald-500 text-white"
                                  : "bg-slate-800 text-slate-500"
                              }`}>
                                {completed ? "✓" : index + 1}
                              </span>
                              <span className={`text-sm ${
                                completed ? "font-semibold text-slate-100" : "text-slate-500"
                              }`}>
                                {step.replaceAll("_", " ")}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                      {currentStep < 0 && (
                        <p className="mt-3 text-xs text-amber-300">
                          Your order is awaiting confirmation or payment processing.
                        </p>
                      )}
                    </div>

                    <div className="grid gap-3 border-t border-slate-800 pt-4 sm:grid-cols-2">
                      <div>
                        <p className="text-xs text-slate-500">Payment</p>
                        <p className="mt-1 text-sm font-semibold">
                          {String(order.payment_method || "N/A").toUpperCase()} · {payment}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-500">Order total</p>
                        <p className="mt-1 text-lg font-bold text-orange-400">
                          {money(order.grand_total ?? order.total_amount)}
                        </p>
                      </div>
                    </div>

                    <div className="border-t border-slate-800 pt-4">
                      <p className="text-xs text-slate-500">Delivery address</p>
                      <p className="mt-1 text-sm leading-6 text-slate-300">
                        {getAddress(order.delivery_address)}
                      </p>
                    </div>
                  </div>
                </article>
              );
            })}
          </section>
        )}

        <footer className="flex flex-wrap gap-4 border-t border-slate-800 pt-5 text-sm">
          <Link href="/orders" className="font-semibold text-orange-400 hover:underline">
            View order history
          </Link>
          <Link href="/customer" className="font-semibold text-slate-300 hover:underline">
            Back to menu
          </Link>
        </footer>
      </div>
    </main>
  );
}

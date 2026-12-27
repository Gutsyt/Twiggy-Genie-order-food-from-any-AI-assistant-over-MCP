"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  CheckCircle2,
  ChefHat,
  Truck,
  PackageCheck,
  Clock,
  XCircle,
  RefreshCw,
  MapPin,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";

const STAGES = [
  { key: "PLACED", label: "Placed", icon: Clock },
  { key: "ACCEPTED", label: "Accepted", icon: CheckCircle2 },
  { key: "PREPARING", label: "Preparing", icon: ChefHat },
  { key: "OUT_FOR_DELIVERY", label: "On the way", icon: Truck },
  { key: "DELIVERED", label: "Delivered", icon: PackageCheck },
];

export default function OrdersView() {
  const { orders, refreshOrders, showToast } = useAppStore();
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Poll live order status simulator every 5 seconds
  useEffect(() => {
    void refreshOrders();
    const timer = setInterval(() => {
      void refreshOrders();
    }, 5000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleRefresh = async () => {
    setRefreshing(true);
    await refreshOrders();
    setRefreshing(false);
  };

  const handleCancel = async (orderId: string) => {
    setCancellingId(orderId);
    try {
      await api.cancelOrder(orderId);
      await refreshOrders();
      showToast("info", `Order ${orderId} cancelled.`);
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Could not cancel order");
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div className="h-full overflow-y-auto px-5 sm:px-8 py-6">
      <div className="max-w-4xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
              Your Orders
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Live tracking automatically advances through each lifecycle stage.
            </p>
          </div>
          <button
            onClick={handleRefresh}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#F1E6DA] text-xs font-semibold text-slate-700 hover:border-orange-300 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>

        {orders.length === 0 ? (
          <div className="p-14 rounded-3xl bg-white border border-[#F1E6DA] text-center shadow-soft">
            <Truck className="w-10 h-10 text-orange-300 mx-auto mb-3" />
            <h3 className="text-base font-bold text-slate-900">No orders yet</h3>
            <p className="text-xs text-slate-500 mt-1">
              Place an order with Genie or from Restaurant Discovery to track it here.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {orders.map((order) => {
              const cancelled = order.status === "CANCELLED";
              const activeIdx = STAGES.findIndex((s) => s.key === order.status);

              return (
                <motion.div
                  key={order.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="bg-white rounded-3xl border border-[#F1E6DA] shadow-soft p-6"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                    <div>
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="text-base font-bold text-slate-900">
                          {order.restaurant_name}
                        </span>
                        <code className="px-2 py-0.5 rounded-lg bg-cream-100 text-[11px] font-mono font-semibold text-slate-700">
                          {order.id}
                        </code>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            cancelled
                              ? "bg-red-100 text-red-700"
                              : order.status === "DELIVERED"
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-orange-100 text-orange-700"
                          }`}
                        >
                          {order.status.replace(/_/g, " ")}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-1 inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3" /> {order.delivery_address} • ETA {order.eta_minutes} min
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="text-lg font-extrabold text-slate-900">
                        ₹{order.total.toFixed(2)}
                      </span>
                      {order.can_cancel && (
                        <button
                          disabled={cancellingId === order.id}
                          onClick={() => handleCancel(order.id)}
                          className="px-3 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold border border-red-200 transition disabled:opacity-50"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Animated Timeline */}
                  {cancelled ? (
                    <div className="py-5 flex items-center gap-2.5 text-red-600 text-sm font-medium">
                      <XCircle className="w-5 h-5" />
                      This order has been cancelled.
                    </div>
                  ) : (
                    <div className="py-6">
                      <div className="relative flex items-center justify-between">
                        <div className="absolute left-0 right-0 top-5 h-1 bg-slate-100 rounded-full -z-0" />
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{
                            width: `${(Math.max(0, activeIdx) / (STAGES.length - 1)) * 100}%`,
                          }}
                          transition={{ duration: 0.5 }}
                          className="absolute left-0 top-5 h-1 bg-gradient-to-r from-orange-400 to-orange-600 rounded-full -z-0"
                        />

                        {STAGES.map((st, idx) => {
                          const Icon = st.icon;
                          const done = idx <= activeIdx;
                          const current = idx === activeIdx;
                          return (
                            <div
                              key={st.key}
                              className="relative z-10 flex flex-col items-center gap-1.5"
                            >
                              <div
                                className={`w-10 h-10 rounded-full flex items-center justify-center border-2 transition ${
                                  done
                                    ? "bg-orange-500 border-orange-500 text-white shadow-md shadow-orange-500/20"
                                    : "bg-white border-slate-200 text-slate-400"
                                } ${current ? "ring-4 ring-orange-100" : ""}`}
                              >
                                <Icon className="w-4 h-4" />
                              </div>
                              <span
                                className={`text-[10px] sm:text-xs font-semibold ${
                                  done ? "text-slate-900" : "text-slate-400"
                                }`}
                              >
                                {st.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Items */}
                  <div className="pt-3 border-t border-slate-100 flex flex-wrap gap-2">
                    {order.items.map((it) => (
                      <span
                        key={it.dish_id}
                        className="px-3 py-1.5 rounded-xl bg-[#FFFBF7] border border-[#F1E6DA] text-xs font-medium text-slate-700"
                      >
                        {it.quantity}× {it.dish_name} • ₹{it.line_total.toFixed(0)}
                      </span>
                    ))}
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

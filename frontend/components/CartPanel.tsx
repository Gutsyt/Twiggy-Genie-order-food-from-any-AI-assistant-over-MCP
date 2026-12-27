"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ShoppingBag,
  Minus,
  Plus,
  Trash2,
  ShieldCheck,
  AlertTriangle,
  Clock,
  CheckCircle2,
  Loader2,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";

export default function CartPanel({ onClose }: { onClose?: () => void }) {
  const {
    cart,
    cartLoading,
    preview,
    setCart,
    setPreview,
    refreshOrders,
    setTab,
    showToast,
  } = useAppStore();

  const [busyDish, setBusyDish] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [hvConfirmed, setHvConfirmed] = useState(false);

  const handleQty = async (dishId: string, nextQty: number) => {
    setBusyDish(dishId);
    try {
      const updated =
        nextQty <= 0
          ? await api.removeFromCart(dishId)
          : await api.updateCartItem(dishId, nextQty);
      setCart(updated);
      // Invalidate stale preview whenever cart changes
      setPreview(null);
      setHvConfirmed(false);
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Failed to update cart");
    } finally {
      setBusyDish(null);
    }
  };

  const handleClear = async () => {
    try {
      const updated = await api.clearCart();
      setCart(updated);
      setPreview(null);
      setHvConfirmed(false);
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Failed to clear cart");
    }
  };

  const handlePreview = async () => {
    setPreviewing(true);
    try {
      const p = await api.previewOrder();
      setPreview(p);
      setHvConfirmed(false);
      showToast("info", "Order preview ready. Review and confirm below.");
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Preview blocked");
    } finally {
      setPreviewing(false);
    }
  };

  const handlePlaceOrder = async () => {
    if (!preview) return;
    if (preview.requires_high_value_confirm && !hvConfirmed) {
      showToast("error", "Please confirm the high-value order checkbox (> ₹2,000).");
      return;
    }
    setPlacing(true);
    try {
      const order = await api.placeOrder(preview.confirmation_id, hvConfirmed);
      setPreview(null);
      setHvConfirmed(false);
      const empty = await api.getCart();
      setCart(empty);
      await refreshOrders();
      showToast("success", `Order ${order.id} placed!`);
      setTab("orders");
      onClose?.();
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Order failed");
    } finally {
      setPlacing(false);
    }
  };

  const items = cart?.items || [];

  return (
    <div className="flex flex-col h-full bg-white border-l border-[#F1E6DA]">
      <div className="px-5 py-4 border-b border-[#F1E6DA] flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center">
            <ShoppingBag className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Your Cart</h2>
            <p className="text-[11px] text-slate-500">
              {cart?.restaurant_name || "Live synced via backend"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {items.length > 0 && (
            <button
              onClick={handleClear}
              className="text-xs font-medium text-slate-400 hover:text-red-500 transition"
              title="Clear cart"
            >
              Clear
            </button>
          )}
          {onClose && (
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 lg:hidden"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
        {cartLoading && !cart ? (
          <div className="space-y-3">
            {[1, 2].map((i) => (
              <div key={i} className="h-20 rounded-2xl bg-cream-100 animate-pulse" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center py-12 px-4">
            <div className="w-16 h-16 rounded-2xl bg-orange-50 text-orange-300 flex items-center justify-center mb-4">
              <ShoppingBag className="w-8 h-8" />
            </div>
            <p className="text-sm font-semibold text-slate-800">Your cart is empty</p>
            <p className="text-xs text-slate-500 mt-1 max-w-[210px]">
              Ask Genie to find something tasty or browse restaurants to add dishes.
            </p>
          </div>
        ) : (
          <AnimatePresence initial={false}>
            {items.map((item) => (
              <motion.div
                key={item.dish_id}
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="p-3.5 rounded-2xl bg-[#FFFBF7] border border-[#F1E6DA]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`w-2.5 h-2.5 rounded-sm border flex items-center justify-center shrink-0 ${
                          item.veg_type === "veg"
                            ? "border-emerald-600"
                            : item.veg_type === "egg"
                            ? "border-amber-500"
                            : "border-red-600"
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            item.veg_type === "veg"
                              ? "bg-emerald-600"
                              : item.veg_type === "egg"
                              ? "bg-amber-500"
                              : "bg-red-600"
                          }`}
                        />
                      </span>
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {item.dish_name}
                      </p>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      ₹{item.unit_price.toFixed(0)} each
                      {item.jain_friendly ? " • Jain" : ""}
                    </p>
                  </div>
                  <p className="text-sm font-bold text-slate-900 shrink-0">
                    ₹{item.line_total.toFixed(0)}
                  </p>
                </div>

                <div className="mt-3 flex items-center justify-between">
                  <div className="inline-flex items-center gap-1 bg-white border border-[#E7D8C9] rounded-xl p-0.5">
                    <button
                      disabled={busyDish === item.dish_id}
                      onClick={() => handleQty(item.dish_id, item.quantity - 1)}
                      className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-orange-50 text-slate-700 disabled:opacity-50"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-7 text-center text-xs font-bold text-slate-900">
                      {item.quantity}
                    </span>
                    <button
                      disabled={busyDish === item.dish_id}
                      onClick={() => handleQty(item.dish_id, item.quantity + 1)}
                      className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-orange-50 text-orange-600 disabled:opacity-50"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    disabled={busyDish === item.dish_id}
                    onClick={() => handleQty(item.dish_id, 0)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 transition"
                    title="Remove item"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        )}

        {/* Active Confirmation Preview Card */}
        {preview && items.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-2.5"
          >
            <div className="flex items-center gap-2 text-emerald-800">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span className="text-xs font-bold">Order Preview Verified</span>
            </div>
            <p className="text-[11px] text-emerald-700 break-all">
              Confirmation ID: <code className="font-mono font-semibold">{preview.confirmation_id}</code>
            </p>
            <p className="text-[11px] text-slate-600">
              Deliver to: <span className="font-medium text-slate-800">{preview.delivery_address}</span>
            </p>
            {preview.requires_high_value_confirm && (
              <label className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hvConfirmed}
                  onChange={(e) => setHvConfirmed(e.target.checked)}
                  className="mt-0.5 accent-orange-600"
                />
                <span className="text-[11px] text-amber-800 leading-snug">
                  <strong>High-value order (&gt; ₹2,000):</strong> I explicitly confirm placing this ₹{preview.total.toFixed(2)} order.
                </span>
              </label>
            )}
          </motion.div>
        )}
      </div>

      {/* Totals & CTA */}
      {items.length > 0 && cart && (
        <div className="p-5 border-t border-[#F1E6DA] bg-[#FFFDFB] space-y-3">
          {!cart.within_budget && (
            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-medium">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>
                Total ₹{cart.total.toFixed(2)} exceeds your ₹{cart.budget_limit.toFixed(0)} budget.
              </span>
            </div>
          )}

          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal</span>
              <span>₹{cart.subtotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Delivery fee</span>
              <span>₹{cart.delivery_fee.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Taxes (5% GST)</span>
              <span>₹{cart.taxes.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-sm font-bold text-slate-900 pt-2 border-t border-[#F1E6DA]">
              <span>Total</span>
              <span>₹{cart.total.toFixed(2)}</span>
            </div>
          </div>

          {cart.eta_minutes && (
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <Clock className="w-3.5 h-3.5 text-orange-500" />
              Estimated delivery in <strong className="text-slate-700">{cart.eta_minutes} min</strong>
            </div>
          )}

          {!preview ? (
            <button
              onClick={handlePreview}
              disabled={previewing}
              className="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-center gap-2 transition disabled:opacity-60"
            >
              {previewing ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
              Preview & Verify Order
            </button>
          ) : (
            <button
              onClick={handlePlaceOrder}
              disabled={placing || (preview.requires_high_value_confirm && !hvConfirmed)}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-orange-500 to-orange-600 hover:from-orange-600 hover:to-orange-700 text-white text-sm font-semibold shadow-md shadow-orange-500/25 flex items-center justify-center gap-2 transition disabled:opacity-60"
            >
              {placing ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              Confirm & Place Order • ₹{preview.total.toFixed(2)}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

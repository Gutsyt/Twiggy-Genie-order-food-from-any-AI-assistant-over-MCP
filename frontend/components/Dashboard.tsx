"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Sparkles,
  Compass,
  Package,
  User as UserIcon,
  Plus,
  MessageSquare,
  ShoppingBag,
  Menu,
  X,
  Trash2,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAppStore, type AppTab } from "@/store/useAppStore";
import ChatView from "./ChatView";
import DiscoveryView from "./DiscoveryView";
import OrdersView from "./OrdersView";
import ProfileView from "./ProfileView";
import CartPanel from "./CartPanel";

export default function Dashboard() {
  const {
    user,
    activeTab,
    setTab,
    cart,
    orders,
    sessions,
    activeSessionId,
    selectSession,
    refreshSessions,
    mobileCartOpen,
    setMobileCartOpen,
    toast,
    clearToast,
  } = useAppStore();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const navItems: { id: AppTab; label: string; icon: typeof Sparkles; badge?: number }[] = [
    { id: "chat", label: "Genie Chat", icon: Sparkles },
    { id: "discover", label: "Restaurants", icon: Compass },
    {
      id: "orders",
      label: "Orders",
      icon: Package,
      badge: orders.filter((o) => !["DELIVERED", "CANCELLED"].includes(o.status)).length || undefined,
    },
    { id: "profile", label: "Profile", icon: UserIcon },
  ];

  const handleDeleteSession = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    try {
      await api.deleteChatSession(id);
      if (activeSessionId === id) {
        await selectSession(null);
      }
      await refreshSessions();
    } catch {
      // ignore
    }
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#FFF8F1] border-r border-[#F1E6DA]">
      <div className="px-5 py-4 flex items-center justify-between border-b border-[#F1E6DA]">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-orange-500 to-orange-600 text-white flex items-center justify-center shadow-md shadow-orange-500/20">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <span className="text-base font-extrabold tracking-tight text-slate-900">
              Twiggy <span className="text-orange-600">Genie</span>
            </span>
          </div>
        </div>
        <button
          onClick={() => setMobileNavOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-white"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-3">
        <button
          onClick={() => {
            void selectSession(null);
            setMobileNavOpen(false);
          }}
          className="w-full py-2.5 px-3.5 rounded-xl bg-white border border-[#E7D8C9] hover:border-orange-400 text-sm font-semibold text-slate-800 flex items-center justify-center gap-2 shadow-sm transition"
        >
          <Plus className="w-4 h-4 text-orange-600" />
          New Chat
        </button>
      </div>

      <nav className="px-3 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                setTab(item.id);
                setMobileNavOpen(false);
              }}
              className={`w-full px-3.5 py-2.5 rounded-xl text-sm font-semibold flex items-center justify-between transition ${
                active
                  ? "bg-orange-500 text-white shadow-sm shadow-orange-500/20"
                  : "text-slate-600 hover:bg-white hover:text-slate-900"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="w-4 h-4" />
                {item.label}
              </span>
              {item.badge !== undefined && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                    active ? "bg-white text-orange-600" : "bg-orange-100 text-orange-700"
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Chat history */}
      <div className="flex-1 overflow-y-auto px-3 mt-5">
        <p className="px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
          Recent Chats
        </p>
        <div className="space-y-1">
          {sessions.length === 0 ? (
            <p className="px-3 text-xs text-slate-400">No conversations yet.</p>
          ) : (
            sessions.map((s) => (
              <div
                key={s.id}
                onClick={() => {
                  void selectSession(s.id);
                  setMobileNavOpen(false);
                }}
                className={`group px-3 py-2 rounded-xl flex items-center justify-between gap-2 cursor-pointer text-xs font-medium transition ${
                  activeSessionId === s.id && activeTab === "chat"
                    ? "bg-white text-slate-900 border border-[#F1E6DA] shadow-sm"
                    : "text-slate-600 hover:bg-white/70"
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <MessageSquare className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                  <span className="truncate">{s.title}</span>
                </span>
                <button
                  onClick={(e) => handleDeleteSession(e, s.id)}
                  className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-red-50 hover:text-red-600 transition"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* User Footer */}
      <div
        onClick={() => {
          setTab("profile");
          setMobileNavOpen(false);
        }}
        className="p-3.5 border-t border-[#F1E6DA] cursor-pointer hover:bg-white/60 transition"
      >
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-full bg-orange-100 text-orange-700 font-bold text-sm flex items-center justify-center shrink-0">
            {(user?.name || "U").charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900 truncate">{user?.name}</p>
            <p className="text-[10px] text-slate-500 capitalize truncate">
              {user?.diet} • {user?.city}
            </p>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="h-screen w-full overflow-hidden flex flex-col lg:flex-row bg-[#FFFBF7]">
      {/* Mobile Header */}
      <header className="lg:hidden px-4 py-3 bg-white border-b border-[#F1E6DA] flex items-center justify-between shrink-0">
        <button
          onClick={() => setMobileNavOpen(true)}
          className="p-2 rounded-xl hover:bg-cream-100 text-slate-700"
        >
          <Menu className="w-5 h-5" />
        </button>
        <span className="text-base font-extrabold text-slate-900">
          Twiggy <span className="text-orange-600">Genie</span>
        </span>
        <button
          onClick={() => setMobileCartOpen(true)}
          className="relative p-2 rounded-xl bg-orange-50 text-orange-600"
        >
          <ShoppingBag className="w-5 h-5" />
          {(cart?.item_count || 0) > 0 && (
            <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-orange-600 text-white text-[10px] font-bold flex items-center justify-center">
              {cart?.item_count}
            </span>
          )}
        </button>
      </header>

      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 h-full">{sidebarContent}</aside>

      {/* Mobile Left Drawer */}
      <AnimatePresence>
        {mobileNavOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-900/40 lg:hidden"
            onClick={() => setMobileNavOpen(false)}
          >
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              onClick={(e) => e.stopPropagation()}
              className="w-72 h-full"
            >
              {sidebarContent}
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 h-full overflow-hidden">
        {activeTab === "chat" && <ChatView />}
        {activeTab === "discover" && <DiscoveryView />}
        {activeTab === "orders" && <OrdersView />}
        {activeTab === "profile" && <ProfileView />}
      </main>

      {/* Desktop Persistent Right Cart Panel */}
      <aside className="hidden lg:block w-80 xl:w-[340px] shrink-0 h-full">
        <CartPanel />
      </aside>

      {/* Mobile Right Cart Drawer */}
      <AnimatePresence>
        {mobileCartOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-900/40 flex justify-end lg:hidden"
            onClick={() => setMobileCartOpen(false)}
          >
            <motion.aside
              initial={{ x: 340 }}
              animate={{ x: 0 }}
              exit={{ x: 340 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm h-full"
            >
              <CartPanel onClose={() => setMobileCartOpen(false)} />
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Toast Notifications */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            onClick={clearToast}
            className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-[60] px-4 py-2.5 rounded-2xl shadow-lg text-xs font-semibold cursor-pointer ${
              toast.type === "success"
                ? "bg-emerald-600 text-white"
                : toast.type === "error"
                ? "bg-red-600 text-white"
                : "bg-slate-900 text-white"
            }`}
          >
            {toast.text}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

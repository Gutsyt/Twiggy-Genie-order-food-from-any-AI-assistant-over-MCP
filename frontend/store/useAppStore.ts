"use client";

import { create } from "zustand";
import { api } from "@/lib/api";
import type {
  Cart,
  ChatMessage,
  ChatSession,
  Order,
  OrderPreview,
  UserProfile,
} from "@/lib/types";

export type AppTab = "chat" | "discover" | "orders" | "profile";

interface AppState {
  token: string | null;
  user: UserProfile | null;
  authChecked: boolean;

  activeTab: AppTab;
  mobileCartOpen: boolean;

  cart: Cart | null;
  cartLoading: boolean;
  preview: OrderPreview | null;
  toast: { type: "success" | "error" | "info"; text: string } | null;

  orders: Order[];
  sessions: ChatSession[];
  activeSessionId: string | null;
  messages: ChatMessage[];

  setTab: (tab: AppTab) => void;
  setMobileCartOpen: (open: boolean) => void;
  showToast: (type: "success" | "error" | "info", text: string) => void;
  clearToast: () => void;

  setAuth: (token: string, user: UserProfile) => void;
  logout: () => void;
  bootstrap: () => Promise<void>;

  refreshCart: () => Promise<void>;
  setCart: (cart: Cart) => void;
  setPreview: (preview: OrderPreview | null) => void;
  refreshOrders: () => Promise<void>;
  refreshSessions: () => Promise<void>;
  selectSession: (id: string | null) => Promise<void>;
  setMessages: (msgs: ChatMessage[]) => void;
  setUser: (user: UserProfile) => void;
}

export const useAppStore = create<AppState>((set, get) => ({
  token: null,
  user: null,
  authChecked: false,

  activeTab: "chat",
  mobileCartOpen: false,

  cart: null,
  cartLoading: false,
  preview: null,
  toast: null,

  orders: [],
  sessions: [],
  activeSessionId: null,
  messages: [],

  setTab: (tab) => set({ activeTab: tab }),
  setMobileCartOpen: (open) => set({ mobileCartOpen: open }),
  showToast: (type, text) => {
    set({ toast: { type, text } });
    setTimeout(() => {
      if (get().toast?.text === text) set({ toast: null });
    }, 4000);
  },
  clearToast: () => set({ toast: null }),

  setAuth: (token, user) => {
    if (typeof window !== "undefined") {
      localStorage.setItem("twiggy_token", token);
    }
    set({ token, user, authChecked: true, activeTab: "chat" });
    void get().refreshCart();
    void get().refreshOrders();
    void get().refreshSessions();
  },

  logout: () => {
    if (typeof window !== "undefined") {
      localStorage.removeItem("twiggy_token");
    }
    set({
      token: null,
      user: null,
      cart: null,
      preview: null,
      orders: [],
      sessions: [],
      activeSessionId: null,
      messages: [],
      activeTab: "chat",
    });
  },

  bootstrap: async () => {
    if (typeof window === "undefined") return;
    const token = localStorage.getItem("twiggy_token");
    if (!token) {
      set({ authChecked: true, token: null, user: null });
      return;
    }
    try {
      const user = await api.getProfile();
      set({ token, user, authChecked: true });
      await Promise.all([
        get().refreshCart(),
        get().refreshOrders(),
        get().refreshSessions(),
      ]);
    } catch {
      localStorage.removeItem("twiggy_token");
      set({ token: null, user: null, authChecked: true });
    }
  },

  refreshCart: async () => {
    if (!get().token) return;
    set({ cartLoading: true });
    try {
      const cart = await api.getCart();
      set({ cart });
    } catch {
      // ignore transient error
    } finally {
      set({ cartLoading: false });
    }
  },

  setCart: (cart) => set({ cart }),
  setPreview: (preview) => set({ preview }),

  refreshOrders: async () => {
    if (!get().token) return;
    try {
      const orders = await api.listOrders();
      set({ orders });
    } catch {
      // ignore
    }
  },

  refreshSessions: async () => {
    if (!get().token) return;
    try {
      const sessions = await api.listChatSessions();
      set({ sessions });
    } catch {
      // ignore
    }
  },

  selectSession: async (id) => {
    set({ activeSessionId: id, activeTab: "chat" });
    if (!id) {
      set({ messages: [] });
      return;
    }
    try {
      const messages = await api.getSessionMessages(id);
      set({ messages });
    } catch {
      set({ messages: [] });
    }
  },

  setMessages: (messages) => set({ messages }),
  setUser: (user) => set({ user }),
}));

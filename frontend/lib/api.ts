import type {
  Cart,
  ChatMessage,
  ChatSession,
  Order,
  OrderPreview,
  Restaurant,
  RestaurantMenuResponse,
  UserProfile,
} from "./types";

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://localhost:8000";

function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("twiggy_token");
}

function extractErrorMessage(data: unknown, fallback: string): string {
  if (!data || typeof data !== "object") return fallback;
  const d = (data as Record<string, unknown>).detail;
  if (typeof d === "string") return d;
  if (d && typeof d === "object" && "message" in d && typeof (d as Record<string, unknown>).message === "string") {
    return (d as Record<string, unknown>).message as string;
  }
  if ("error" in data && typeof (data as Record<string, unknown>).error === "string") {
    return (data as Record<string, unknown>).error as string;
  }
  return fallback;
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    cache: "no-store",
  });

  if (!res.ok) {
    let errData: unknown = null;
    try {
      errData = await res.json();
    } catch {
      errData = null;
    }
    throw new Error(extractErrorMessage(errData, `Request failed (${res.status})`));
  }
  return (await res.json()) as T;
}

export const api = {
  signup: (payload: {
    name: string;
    email: string;
    password: string;
    city: string;
    address: string;
    diet: string;
    allergens: string[];
    default_budget: number;
  }) =>
    apiFetch<{ token: string; user: UserProfile }>("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    apiFetch<{ token: string; user: UserProfile }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getProfile: () => apiFetch<UserProfile>("/api/profile"),

  updateProfile: (payload: Partial<UserProfile>) =>
    apiFetch<UserProfile>("/api/profile", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  getFilterMeta: () =>
    apiFetch<{ cities: string[]; cuisines: string[]; allergens: string[] }>("/api/meta/filters"),

  searchRestaurants: (params: Record<string, string | number | boolean | undefined>) => {
    const sp = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== "" && v !== null) {
        sp.set(k, String(v));
      }
    });
    const qs = sp.toString();
    return apiFetch<Restaurant[]>(`/api/restaurants${qs ? `?${qs}` : ""}`);
  },

  getMenu: (restaurantId: string, onlyCompatible = false) =>
    apiFetch<RestaurantMenuResponse>(
      `/api/restaurants/${encodeURIComponent(restaurantId)}/menu?only_compatible=${onlyCompatible}`
    ),

  getCart: () => apiFetch<Cart>("/api/cart"),

  addToCart: (dish_id: string, quantity = 1) =>
    apiFetch<Cart>("/api/cart/items", {
      method: "POST",
      body: JSON.stringify({ dish_id, quantity }),
    }),

  updateCartItem: (dish_id: string, quantity: number) =>
    apiFetch<Cart>(`/api/cart/items/${encodeURIComponent(dish_id)}`, {
      method: "PUT",
      body: JSON.stringify({ quantity }),
    }),

  removeFromCart: (dish_id: string) =>
    apiFetch<Cart>(`/api/cart/items/${encodeURIComponent(dish_id)}`, {
      method: "DELETE",
    }),

  clearCart: () => apiFetch<Cart>("/api/cart", { method: "DELETE" }),

  previewOrder: (max_budget?: number) =>
    apiFetch<OrderPreview>("/api/orders/preview", {
      method: "POST",
      body: JSON.stringify(max_budget ? { max_budget } : {}),
    }),

  placeOrder: (confirmation_id: string, high_value_confirmed = false) =>
    apiFetch<Order>("/api/orders", {
      method: "POST",
      body: JSON.stringify({ confirmation_id, high_value_confirmed }),
    }),

  listOrders: () => apiFetch<Order[]>("/api/orders"),

  trackOrder: (order_id: string) =>
    apiFetch<Order>(`/api/orders/${encodeURIComponent(order_id)}`),

  cancelOrder: (order_id: string) =>
    apiFetch<Order>(`/api/orders/${encodeURIComponent(order_id)}/cancel`, {
      method: "POST",
    }),

  listChatSessions: () => apiFetch<ChatSession[]>("/api/chat/sessions"),

  createChatSession: () =>
    apiFetch<ChatSession>("/api/chat/sessions", { method: "POST" }),

  getSessionMessages: (sessionId: string) =>
    apiFetch<ChatMessage[]>(`/api/chat/sessions/${encodeURIComponent(sessionId)}/messages`),

  deleteChatSession: (sessionId: string) =>
    apiFetch<{ ok: boolean }>(`/api/chat/sessions/${encodeURIComponent(sessionId)}`, {
      method: "DELETE",
    }),
};

export async function streamGenieChat(
  payload: { message: string; session_id?: string | null; high_value_confirmed?: boolean },
  onEvent: (event: string, data: Record<string, unknown>) => void,
  signal?: AbortSignal
): Promise<void> {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/chat/stream`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(payload),
    signal,
  });

  if (!res.ok || !res.body) {
    let msg = `Chat stream failed (${res.status})`;
    try {
      const err = await res.json();
      msg = extractErrorMessage(err, msg);
    } catch {
      // ignore
    }
    throw new Error(msg);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const chunks = buffer.split("\n\n");
    buffer = chunks.pop() || "";

    for (const chunk of chunks) {
      const lines = chunk.split("\n");
      let evName = "message";
      const dataLines: string[] = [];
      for (const line of lines) {
        if (line.startsWith("event:")) {
          evName = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).trim());
        }
      }
      if (dataLines.length > 0) {
        try {
          const parsed = JSON.parse(dataLines.join("\n"));
          onEvent(evName, parsed);
        } catch {
          // ignore malformed chunk
        }
      }
    }
  }
}

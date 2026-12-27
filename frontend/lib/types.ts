export type DietType = "veg" | "nonveg" | "jain" | "eggetarian";

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  address: string;
  city: string;
  lat?: number | null;
  lng?: number | null;
  diet: DietType;
  allergens: string[];
  default_budget: number;
  created_at: string;
}

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  description_is_untrusted_data?: boolean;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  distance_km: number;
  travel_minutes: number;
  estimated_eta_minutes: number;
  matching_dish_count?: number | null;
}

export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[] | null;
  price: number;
  prep_minutes: number;
  rating: number;
  eta_minutes?: number | null;
  compatible_with_profile: boolean;
  incompatibility_reasons: string[];
}

export interface RestaurantMenuResponse {
  restaurant: Restaurant;
  dishes: Dish[];
}

export interface CartItem {
  dish_id: string;
  dish_name: string;
  restaurant_id: string;
  restaurant_name: string;
  unit_price: number;
  quantity: number;
  line_total: number;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[] | null;
  prep_minutes: number;
}

export interface Cart {
  items: CartItem[];
  restaurant_id: string | null;
  restaurant_name: string | null;
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  eta_minutes: number | null;
  within_budget: boolean;
  budget_limit: number;
  requires_high_value_confirm: boolean;
}

export interface OrderPreview {
  confirmation_id: string;
  expires_at: string;
  restaurant_id: string;
  restaurant_name: string;
  delivery_address: string;
  items: CartItem[];
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  eta_minutes: number;
  within_budget: boolean;
  budget_limit: number;
  requires_high_value_confirm: boolean;
  high_value_warning?: string | null;
  safety_checks: Record<string, unknown>;
}

export interface OrderItem {
  dish_id: string;
  dish_name: string;
  unit_price: number;
  quantity: number;
  line_total: number;
  veg_type: string;
  jain_friendly: boolean;
  allergens: string[] | null;
}

export interface Order {
  id: string;
  restaurant_id: string | null;
  restaurant_name: string;
  confirmation_id: string;
  status: "PLACED" | "ACCEPTED" | "PREPARING" | "OUT_FOR_DELIVERY" | "DELIVERED" | "CANCELLED";
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  eta_minutes: number;
  delivery_address: string;
  status_history: { status: string; timestamp: string }[];
  items: OrderItem[];
  can_cancel: boolean;
  created_at: string;
  updated_at: string;
}

export interface ToolTraceEntry {
  tool: string;
  args: Record<string, unknown>;
  status: "running" | "success" | "error";
  duration_ms?: number;
  summary?: string;
  result?: Record<string, unknown>;
}

export interface ChatMessage {
  id: string | number;
  role: "user" | "assistant";
  content: string;
  tool_trace?: ToolTraceEntry[];
  metadata?: {
    confirmation_id?: string | null;
    requires_high_value_confirm?: boolean;
    mode?: string;
    notice?: string;
    [key: string]: unknown;
  };
  created_at: string;
}

export interface ChatSession {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  message_count: number;
}

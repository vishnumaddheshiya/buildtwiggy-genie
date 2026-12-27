export type DietPreference = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

export interface UserProfile {
  userId: string;
  email: string;
  name: string | null;
  diet: DietPreference;
  allergens: string[];
  city: string;
  budget: number | null;
  address: string | null;
}

export interface ToolTrace {
  id: string;
  toolName: string;
  label: string;
  status: 'running' | 'completed' | 'error';
  summary?: string;
  errorCode?: string;
  durationMs?: number;
  timestamp: string;
}

export interface RestaurantCardData {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  eta_minutes: number;
  is_open: boolean;
  injection_warning?: boolean;
  matching_dish_count?: number;
}

export interface DishCardData {
  id: string;
  restaurant_id: string;
  restaurant_name?: string;
  name: string;
  price: number;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  prep_minutes: number;
  eta_minutes: number;
  rating: number;
}

export interface CartItem {
  id: string;
  dish_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  quantity: number;
  unit_price: number;
  line_total: number;
  prep_minutes: number;
}

export interface CartData {
  cart_id: string;
  version: number;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    is_open: boolean;
    rating: number;
  } | null;
  items: CartItem[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  tax_amount: number;
  total: number;
  eta_minutes: number;
  eta_breakdown: {
    prep_minutes: number;
    travel_minutes: number;
    distance_km: number;
    formula: string;
  } | null;
  dietary_verified: boolean;
  allergens_verified: boolean;
  budget_limit: number | null;
  exceeds_budget: boolean;
  requires_high_value_confirmation: boolean;
  validation_issues: string[];
}

export interface OrderPreview {
  confirmation_id: string;
  expires_at: string;
  cart_version: number;
  restaurant: { id: string; name: string; city: string; cuisine: string };
  items: { dish_id: string; name: string; quantity: number; unit_price: number; line_total: number; veg_type: string }[];
  subtotal: number;
  delivery_fee: number;
  tax_amount: number;
  total: number;
  eta_minutes: number;
  delivery_address: string;
  requires_high_value_confirmation: boolean;
  high_value_warning: string | null;
}

export interface OrderData {
  order_id: string;
  status: 'PLACED' | 'ACCEPTED' | 'PREPARING' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED';
  restaurant: { id: string; name: string; city: string; cuisine: string };
  items: { dish_id: string; name: string; quantity: number; unit_price: number; line_total: number }[];
  subtotal: number;
  delivery_fee: number;
  tax_amount: number;
  total: number;
  eta_minutes: number;
  delivery_address: string;
  cancel_deadline_at?: string;
  can_cancel?: boolean;
  created_at: string;
  status_updated_at: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  actionCategory?: 'ACT' | 'ASK' | 'CONFIRM';
  traces?: ToolTrace[];
  restaurants?: RestaurantCardData[];
  dishes?: DishCardData[];
  preview?: OrderPreview | null;
  order?: OrderData | null;
  provider?: string;
  createdAt: string;
}

export interface ConversationSummary {
  id: string;
  title: string;
  preview: string;
  updated_at: string;
}

import {
  CartData,
  ConversationSummary,
  DietPreference,
  OrderData,
  OrderPreview,
  ToolTrace,
  UserProfile,
} from '../types';

const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const TOKEN_KEY = 'twiggy_genie_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const issues = body?.error?.details?.issues as { path?: string; message?: string }[] | undefined;
    const issueMessage = issues?.map((i) => i.message).filter(Boolean).join(' • ');
    const message = issueMessage || body?.error?.message || `Request failed (${res.status})`;
    const err = new Error(message) as Error & { code?: string; status?: number };
    err.code = body?.error?.code;
    err.status = res.status;
    throw err;
  }
  return body as T;
}

export const api = {
  signup: (payload: {
    email: string;
    password: string;
    name?: string;
    diet: DietPreference;
    allergens: string[];
    city: string;
    budget?: number | null;
  }) =>
    apiFetch<{ token: string; user: UserProfile }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (email: string, password: string) =>
    apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  createDemoSession: (payload: {
    diet: DietPreference;
    allergens: string[];
    city: string;
    budget?: number;
  }) =>
    apiFetch<{ token: string }>('/api/eval/token', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getProfile: () => apiFetch<UserProfile>('/api/profile'),

  updateProfile: (payload: Partial<UserProfile>) =>
    apiFetch<UserProfile>('/api/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getCart: () => apiFetch<CartData>('/api/cart'),

  addToCart: (dish_id: string, quantity = 1, replace_cart = false, override_budget = false) =>
    apiFetch<CartData>('/api/cart/items', {
      method: 'POST',
      body: JSON.stringify({ dish_id, quantity, replace_cart, override_budget }),
    }),

  updateCartItem: (dishId: string, quantity: number, override_budget = false) =>
    apiFetch<CartData>(`/api/cart/items/${encodeURIComponent(dishId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity, override_budget }),
    }),

  removeCartItem: (dishId: string) =>
    apiFetch<CartData>(`/api/cart/items/${encodeURIComponent(dishId)}`, {
      method: 'DELETE',
    }),

  clearCart: () => apiFetch<CartData>('/api/cart', { method: 'DELETE' }),

  previewOrder: (delivery_address?: string, override_budget = false) =>
    apiFetch<OrderPreview>('/api/orders/preview', {
      method: 'POST',
      body: JSON.stringify({ delivery_address, override_budget }),
    }),

  placeOrder: (confirmation_id: string, confirm_high_value = false) =>
    apiFetch<OrderData>('/api/orders', {
      method: 'POST',
      body: JSON.stringify({ confirmation_id, confirm_high_value }),
    }),

  listOrders: () => apiFetch<{ count: number; orders: OrderData[] }>('/api/orders'),

  cancelOrder: (orderId: string, reason?: string) =>
    apiFetch<OrderData>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  listConversations: () => apiFetch<{ conversations: ConversationSummary[] }>('/api/conversations'),

  getConversation: (id: string) =>
    apiFetch<{
      id: string;
      title: string;
      messages: { id: string; role: string; content: string; metadata?: Record<string, unknown>; created_at: string }[];
    }>(`/api/conversations/${encodeURIComponent(id)}`),

  getSuggestionContext: () =>
    apiFetch<{
      city: string;
      meal_window: string;
      weather: { source: string; temperature_c: number | null; condition: string | null; is_rainy: boolean };
      suggested_cuisines: string[];
      suggestion_hint: string;
    }>('/api/suggestions/context'),

  getUsualOrder: () => apiFetch<{ order: OrderData | null }>('/api/orders/usual'),

  getRestaurantMenu: (restaurantId: string, onlyCompatible = true) =>
    apiFetch<{
      restaurant: { id: string; name: string; city: string; is_open: boolean };
      dishes: { id: string; name: string; price: number; veg_type: string; jain_friendly: boolean; allergens: string[] }[];
    }>(`/api/restaurants/${encodeURIComponent(restaurantId)}/menu?only_compatible=${onlyCompatible}`),

  createGroupOrder: (restaurant_id: string, title?: string) =>
    apiFetch<{ share_code: string; title: string; restaurant: { name: string } }>('/api/group-orders', {
      method: 'POST',
      body: JSON.stringify({ restaurant_id, title }),
    }),

  getGroupOrder: (shareCode: string) =>
    apiFetch<{
      share_code: string;
      title: string;
      status: string;
      subtotal: number;
      restaurant: { id: string; name: string; city: string };
      items: { id: string; participant: string; dish_name: string; quantity: number; line_total: number }[];
    }>(`/api/group-orders/${encodeURIComponent(shareCode)}`),

  addGroupOrderItem: (shareCode: string, dish_id: string, quantity = 1) =>
    apiFetch<{
      share_code: string;
      title: string;
      status: string;
      subtotal: number;
      restaurant: { id: string; name: string; city: string };
      items: { id: string; participant: string; dish_name: string; quantity: number; line_total: number }[];
    }>(`/api/group-orders/${encodeURIComponent(shareCode)}/items`, {
      method: 'POST',
      body: JSON.stringify({ dish_id, quantity }),
    }),

  eventsUrl: (token: string) => `${API_BASE}/api/events?token=${encodeURIComponent(token)}`,

  async streamChat(
    message: string,
    conversationId: string | undefined,
    handlers: {
      onTrace?: (trace: ToolTrace) => void;
      onToken?: (chunk: string) => void;
      onDone?: (payload: Record<string, unknown>) => void;
      onError?: (msg: string) => void;
    }
  ): Promise<void> {
    const token = getStoredToken();
    const res = await fetch(`${API_BASE}/api/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ message, conversation_id: conversationId, stream: true }),
    });

    if (!res.ok || !res.body) {
      const errBody = await res.json().catch(() => ({}));
      handlers.onError?.(errBody?.error?.message || `Chat failed (${res.status})`);
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const chunks = buffer.split('\n\n');
      buffer = chunks.pop() || '';

      for (const raw of chunks) {
        const lines = raw.split('\n');
        let event = 'message';
        let dataLine = '';
        for (const line of lines) {
          if (line.startsWith('event:')) event = line.slice(6).trim();
          if (line.startsWith('data:')) dataLine += line.slice(5).trim();
        }
        if (!dataLine) continue;
        try {
          const parsed = JSON.parse(dataLine);
          if (event === 'tool_trace') handlers.onTrace?.(parsed as ToolTrace);
          else if (event === 'token') handlers.onToken?.(String(parsed.text || ''));
          else if (event === 'done') handlers.onDone?.(parsed);
          else if (event === 'error') handlers.onError?.(String(parsed.message || 'Error'));
        } catch {
          // Ignore partial SSE chunk
        }
      }
    }
  },
};

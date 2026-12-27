export type DietPreference = 'veg' | 'jain' | 'eggetarian' | 'nonveg';
export type VegType = 'veg' | 'egg' | 'nonveg';

export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export type AgentActionCategory = 'ACT' | 'ASK' | 'CONFIRM';

export const ORDER_LIFECYCLE: readonly OrderStatus[] = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
] as const;

export const CANCELLABLE_ORDER_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'PLACED',
  'ACCEPTED',
]);

export interface CityCoordinates {
  lat: number;
  lng: number;
}

export const CITY_CENTROIDS: Record<string, CityCoordinates> = {
  bengaluru: { lat: 12.96801, lng: 77.5871 },
  bangalore: { lat: 12.96801, lng: 77.5871 },
  mumbai: { lat: 19.05897, lng: 72.87822 },
  delhi: { lat: 28.62248, lng: 77.21457 },
  'new delhi': { lat: 28.62248, lng: 77.21457 },
  hyderabad: { lat: 17.38923, lng: 78.48036 },
  pune: { lat: 18.51159, lng: 73.87447 },
  chennai: { lat: 13.06893, lng: 80.27467 },
  kolkata: { lat: 22.5726, lng: 88.3639 },
};

export interface AuthContext {
  userId: string;
  email: string;
  isEvalUser: boolean;
}

export interface UserProfileDTO {
  userId: string;
  email: string;
  name: string | null;
  diet: DietPreference;
  allergens: string[];
  city: string;
  budget: number | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  language: string;
}

export interface ToolTraceEvent {
  id: string;
  toolName: string;
  label: string;
  status: 'running' | 'completed' | 'error';
  input?: Record<string, unknown>;
  summary?: string;
  errorCode?: string;
  durationMs?: number;
  timestamp: string;
}

export interface DomainEvent {
  type: 'order_status' | 'cart_updated' | 'tool_trace' | 'group_order_updated';
  userId: string;
  payload: Record<string, unknown>;
  timestamp: string;
}

export const HIGH_VALUE_THRESHOLD_INR = Number(
  process.env.HIGH_VALUE_THRESHOLD_INR || 2000
);

export const CONFIRMATION_TTL_MINUTES = Number(
  process.env.CONFIRMATION_TTL_MINUTES || 10
);

export function toNumber(value: unknown): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'string') return Number(value);
  if (value && typeof (value as { toNumber?: () => number }).toNumber === 'function') {
    return (value as { toNumber: () => number }).toNumber();
  }
  return Number(value);
}

export function normalizeCityName(city: string): string {
  const trimmed = city.trim().toLowerCase();
  if (trimmed === 'bangalore') return 'Bengaluru';
  if (trimmed === 'new delhi') return 'Delhi';
  return trimmed
    .split(/\s+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

/**
 * Decimal-safe monetary arithmetic performed exclusively in integer paise.
 * Avoids IEEE-754 floating point rounding errors in totals, taxes, and budget checks.
 */

export function rupeesToPaise(rupees: number | string): number {
  const n = typeof rupees === 'string' ? Number(rupees) : rupees;
  if (!Number.isFinite(n)) {
    throw new Error(`Invalid monetary value: ${rupees}`);
  }
  return Math.round(n * 100);
}

export function paiseToRupees(paise: number): number {
  return Math.round(paise) / 100;
}

export function paiseToFixedString(paise: number): string {
  return (Math.round(paise) / 100).toFixed(2);
}

export interface PriceBreakdown {
  subtotalPaise: number;
  deliveryFeePaise: number;
  taxPaise: number;
  totalPaise: number;
  subtotal: number;
  deliveryFee: number;
  taxAmount: number;
  totalAmount: number;
}

export const FREE_DELIVERY_SUBTOTAL_PAISE = 49900; // ₹499
export const BASE_DELIVERY_FEE_PAISE = 2900; // ₹29
export const PER_KM_DELIVERY_FEE_PAISE = 400; // ₹4/km
export const MAX_DELIVERY_FEE_PAISE = 5900; // ₹59
export const GST_RATE_BPS = 500; // 5.00%

export function calculateDeliveryFeePaise(subtotalPaise: number, distanceKm: number): number {
  if (subtotalPaise <= 0) return 0;
  if (subtotalPaise >= FREE_DELIVERY_SUBTOTAL_PAISE) return 0;
  const distCharge = Math.round(Math.max(0, distanceKm) * PER_KM_DELIVERY_FEE_PAISE);
  return Math.min(MAX_DELIVERY_FEE_PAISE, BASE_DELIVERY_FEE_PAISE + distCharge);
}

export function calculatePriceBreakdown(
  items: readonly { unitPricePaise: number; quantity: number }[],
  distanceKm: number
): PriceBreakdown {
  const subtotalPaise = items.reduce(
    (sum, item) => sum + Math.round(item.unitPricePaise) * Math.round(item.quantity),
    0
  );
  const deliveryFeePaise = calculateDeliveryFeePaise(subtotalPaise, distanceKm);
  // 5% GST on food subtotal rounded to nearest paisa
  const taxPaise = Math.round((subtotalPaise * GST_RATE_BPS) / 10000);
  const totalPaise = subtotalPaise + deliveryFeePaise + taxPaise;

  return {
    subtotalPaise,
    deliveryFeePaise,
    taxPaise,
    totalPaise,
    subtotal: paiseToRupees(subtotalPaise),
    deliveryFee: paiseToRupees(deliveryFeePaise),
    taxAmount: paiseToRupees(taxPaise),
    totalAmount: paiseToRupees(totalPaise),
  };
}

export function formatInr(amount: number): string {
  return `₹${amount.toFixed(amount % 1 === 0 ? 0 : 2)}`;
}

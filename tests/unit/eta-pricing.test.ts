import { calculateDeliveryEta, calculatePriceBreakdown, haversineDistanceKm, rupeesToPaise } from '@twiggy/shared';

describe('ETA & Decimal-Safe Pricing', () => {
  test('computes ETA strictly as prep_minutes + travel_minutes', () => {
    const eta = calculateDeliveryEta(
      { lat: 12.9716, lng: 77.5946 },
      { lat: 13.0016, lng: 77.6146 },
      15
    );
    expect(eta.etaMinutes).toBe(eta.prepMinutes + eta.travelMinutes);
    expect(eta.prepMinutes).toBe(15);
    expect(eta.travelMinutes).toBeGreaterThanOrEqual(8);
    expect(eta.distanceKm).toBeGreaterThan(0);
    expect(haversineDistanceKm({ lat: 12.97, lng: 77.59 }, { lat: 12.97, lng: 77.59 })).toBe(0);
  });

  test('performs integer-paise arithmetic with zero float drift', () => {
    const pricing = calculatePriceBreakdown(
      [
        { unitPricePaise: rupeesToPaise(199.99), quantity: 1 },
        { unitPricePaise: rupeesToPaise(100.01), quantity: 1 },
      ],
      3.5
    );
    expect(pricing.subtotalPaise).toBe(30000);
    expect(pricing.subtotal).toBe(300);
    expect(pricing.taxPaise).toBe(1500); // 5% GST
    expect(pricing.deliveryFeePaise).toBe(2900 + Math.round(3.5 * 400)); // ₹29 + ₹14 = ₹43
    expect(pricing.totalPaise).toBe(35800);
    expect(pricing.totalAmount).toBe(358);
  });

  test('waives delivery fee for subtotals >= ₹499', () => {
    const pricing = calculatePriceBreakdown([{ unitPricePaise: rupeesToPaise(500), quantity: 1 }], 6);
    expect(pricing.deliveryFeePaise).toBe(0);
    expect(pricing.totalAmount).toBe(525); // 500 + 5% GST
  });
});

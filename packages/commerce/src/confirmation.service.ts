import { PrismaClient } from '@twiggy/database';
import {
  calculateDeliveryEta,
  calculatePriceBreakdown,
  canonicalizeAllergens,
  computeCartHash,
  CONFIRMATION_TTL_MINUTES,
  generateSecureToken,
  HIGH_VALUE_THRESHOLD_INR,
  paiseToFixedString,
  resolveUserCoordinates,
  rupeesToPaise,
  sha256Hex,
  toNumber,
  validateDishForUser,
  VegType,
} from '@twiggy/shared';
import { CommerceError } from './errors.js';
import { CartViewDTO } from './cart.service.js';

export interface OrderPreviewDTO {
  confirmation_id: string;
  expires_at: string;
  cart_version: number;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
  };
  items: {
    dish_id: string;
    name: string;
    quantity: number;
    unit_price: number;
    line_total: number;
    veg_type: VegType;
  }[];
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
  };
  delivery_address: string;
  requires_high_value_confirmation: boolean;
  high_value_warning: string | null;
  confirmation_note: string;
  cart?: CartViewDTO;
}

export class ConfirmationService {
  constructor(private readonly db: PrismaClient) {}

  /**
   * Server-side order preview & cryptographic confirmation token generation.
   * Only the SHA-256 hash of confirmation_id is stored in PostgreSQL.
   */
  async previewOrder(
    userId: string,
    options: { deliveryAddress?: string; overrideBudget?: boolean } = {}
  ): Promise<OrderPreviewDTO> {
    const user = await this.db.user.findUnique({
      where: { id: userId },
      include: {
        profile: true,
        cart: {
          include: {
            restaurant: true,
            items: { include: { dish: true }, orderBy: { createdAt: 'asc' } },
          },
        },
      },
    });

    if (!user || !user.profile) {
      throw new CommerceError('UNAUTHORIZED', 'Authenticated user profile not found.', 401);
    }

    const cart = user.cart;
    if (!cart || !cart.restaurant || cart.items.length === 0) {
      throw new CommerceError('EMPTY_CART', 'Your cart is empty. Add dishes before previewing an order.', 400);
    }

    if (!cart.restaurant.isOpen) {
      throw new CommerceError(
        'RESTAURANT_CLOSED',
        `Restaurant '${cart.restaurant.name}' is currently closed and cannot accept orders.`,
        409
      );
    }

    const allergens = canonicalizeAllergens(user.profile.allergens);
    const diet = user.profile.diet;
    const hashItems: { dishId: string; quantity: number; unitPricePaise: number }[] = [];
    const summaryItems: OrderPreviewDTO['items'] = [];

    for (const item of cart.items) {
      if (!item.dish.isAvailable) {
        throw new CommerceError('DISH_UNAVAILABLE', `Dish '${item.dish.name}' is no longer available.`, 409);
      }

      const safety = validateDishForUser(
        { diet, allergens },
        {
          name: item.dish.name,
          vegType: item.dish.vegType as VegType,
          jainFriendly: item.dish.jainFriendly,
          allergens: item.dish.allergens,
        }
      );
      if (!safety.allowed) {
        throw new CommerceError(
          safety.code ?? 'DIETARY_VIOLATION',
          `Cart validation failed for '${item.dish.name}': ${safety.violations.join(' ')}`,
          422,
          { dish_id: item.dishId, violations: safety.violations }
        );
      }

      const unitPricePaise = rupeesToPaise(toNumber(item.dish.price));
      hashItems.push({ dishId: item.dishId, quantity: item.quantity, unitPricePaise });
      summaryItems.push({
        dish_id: item.dishId,
        name: item.dish.name,
        quantity: item.quantity,
        unit_price: unitPricePaise / 100,
        line_total: (unitPricePaise * item.quantity) / 100,
        veg_type: item.dish.vegType as VegType,
      });
    }

    const rCoords = { lat: toNumber(cart.restaurant.lat), lng: toNumber(cart.restaurant.lng) };
    const userCoords = resolveUserCoordinates(
      cart.restaurant.city,
      user.profile.lat === null ? null : toNumber(user.profile.lat),
      user.profile.lng === null ? null : toNumber(user.profile.lng),
      rCoords
    );
    const maxPrep = Math.max(...cart.items.map((i) => i.dish.prepMinutes));
    const eta = calculateDeliveryEta(rCoords, userCoords, maxPrep);

    const pricing = calculatePriceBreakdown(
      hashItems.map((i) => ({ unitPricePaise: i.unitPricePaise, quantity: i.quantity })),
      eta.distanceKm
    );

    const budget = user.profile.budget === null ? null : toNumber(user.profile.budget);
    if (budget !== null && pricing.totalAmount > budget && !options.overrideBudget) {
      throw new CommerceError(
        'BUDGET_EXCEEDED',
        `Order total ₹${pricing.totalAmount.toFixed(2)} exceeds your profile budget of ₹${budget.toFixed(2)}.`,
        422,
        { total: pricing.totalAmount, budget }
      );
    }

    const cartHash = computeCartHash(userId, cart.restaurant.id, cart.version, hashItems);
    const confirmationId = `cfm_${generateSecureToken(24)}`;
    const tokenHash = sha256Hex(confirmationId);
    const expiresAt = new Date(Date.now() + CONFIRMATION_TTL_MINUTES * 60 * 1000);
    const requiresHighValue = pricing.totalAmount > HIGH_VALUE_THRESHOLD_INR;

    // Invalidate older unused confirmations for this cart so only the latest preview is valid
    await this.db.$transaction(async (tx) => {
      await tx.orderConfirmation.updateMany({
        where: { cartId: cart.id, usedAt: null, invalidatedAt: null },
        data: { invalidatedAt: new Date() },
      });

      await tx.orderConfirmation.create({
        data: {
          tokenHash,
          userId,
          cartId: cart.id,
          cartVersion: cart.version,
          cartHash,
          restaurantId: cart.restaurant!.id,
          subtotal: paiseToFixedString(pricing.subtotalPaise),
          deliveryFee: paiseToFixedString(pricing.deliveryFeePaise),
          taxAmount: paiseToFixedString(pricing.taxPaise),
          totalAmount: paiseToFixedString(pricing.totalPaise),
          etaMinutes: eta.etaMinutes,
          requiresHighValueAck: requiresHighValue,
          expiresAt,
        },
      });
    });

    const deliveryAddress =
      options.deliveryAddress?.trim() ||
      user.profile.address?.trim() ||
      `${user.profile.city} Delivery Address`;

    return {
      confirmation_id: confirmationId,
      expires_at: expiresAt.toISOString(),
      cart_version: cart.version,
      restaurant: {
        id: cart.restaurant.id,
        name: cart.restaurant.name,
        city: cart.restaurant.city,
        cuisine: cart.restaurant.cuisine,
      },
      items: summaryItems,
      subtotal: pricing.subtotal,
      delivery_fee: pricing.deliveryFee,
      tax_amount: pricing.taxAmount,
      total: pricing.totalAmount,
      eta_minutes: eta.etaMinutes,
      eta_breakdown: {
        prep_minutes: eta.prepMinutes,
        travel_minutes: eta.travelMinutes,
        distance_km: eta.distanceKm,
        formula: eta.formula,
      },
      delivery_address: deliveryAddress,
      requires_high_value_confirmation: requiresHighValue,
      high_value_warning: requiresHighValue
        ? `This order totals ₹${pricing.totalAmount.toFixed(2)}, which exceeds ₹${HIGH_VALUE_THRESHOLD_INR}. Explicit second confirmation is required (pass confirm_high_value=true).`
        : null,
      confirmation_note:
        'Present this summary to the user. Call place_order only after explicit user confirmation.',
    };
  }
}

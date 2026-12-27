import { PrismaClient } from '@twiggy/database';
import {
  calculateDeliveryEta,
  calculatePriceBreakdown,
  CANCELLABLE_ORDER_STATUSES,
  canonicalizeAllergens,
  computeCartHash,
  HIGH_VALUE_THRESHOLD_INR,
  OrderStatus,
  paiseToFixedString,
  resolveUserCoordinates,
  rupeesToPaise,
  sha256Hex,
  toNumber,
  validateDishForUser,
  VegType,
} from '@twiggy/shared';
import { CommerceError } from './errors.js';
import { eventBus } from './event-bus.js';

export interface OrderDTO {
  order_id: string;
  status: OrderStatus;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
  };
  items: {
    dish_id: string;
    name: string;
    veg_type: VegType;
    quantity: number;
    unit_price: number;
    line_total: number;
  }[];
  subtotal: number;
  delivery_fee: number;
  tax_amount: number;
  total: number;
  eta_minutes: number;
  prep_minutes: number;
  travel_minutes: number;
  distance_km: number;
  delivery_address: string;
  delivery_city: string;
  estimated_delivery_at: string;
  cancel_deadline_at: string;
  can_cancel: boolean;
  cancel_reason: string | null;
  created_at: string;
  status_updated_at: string;
}

export const ORDER_CANCEL_WINDOW_MS = Number(process.env.ORDER_CANCEL_WINDOW_MS ?? 120000);

export class OrderService {
  constructor(private readonly db: PrismaClient) {}

  async placeOrder(
    userId: string,
    confirmationId: string,
    options: { confirmHighValue?: boolean } = {}
  ): Promise<OrderDTO> {
    if (!confirmationId || typeof confirmationId !== 'string' || confirmationId.trim().length < 10) {
      throw new CommerceError(
        'CONFIRMATION_MISSING',
        'A valid confirmation_id from preview_order is required to place an order.',
        400
      );
    }

    const tokenHash = sha256Hex(confirmationId.trim());
    const now = new Date();

    const createdOrder = await this.db.$transaction(async (tx) => {
      // 1. Lookup confirmation by SHA-256 hash
      const confirmation = await tx.orderConfirmation.findUnique({
        where: { tokenHash },
      });

      if (!confirmation) {
        throw new CommerceError(
          'CONFIRMATION_INVALID',
          'Invalid confirmation ID. Please call preview_order first.',
          400
        );
      }

      // 2. Ownership check
      if (confirmation.userId !== userId) {
        throw new CommerceError(
          'CONFIRMATION_WRONG_USER',
          'This confirmation ID does not belong to the authenticated user.',
          403
        );
      }

      // 3. Replay check
      if (confirmation.usedAt !== null) {
        throw new CommerceError(
          'CONFIRMATION_USED',
          'This confirmation ID has already been used to place an order.',
          409
        );
      }

      // 4. Invalidated / superseded check
      if (confirmation.invalidatedAt !== null) {
        throw new CommerceError(
          'CART_MODIFIED',
          'This confirmation ID was invalidated because your cart or profile changed. Please call preview_order again.',
          409
        );
      }

      // 5. Expiration check
      if (confirmation.expiresAt.getTime() <= now.getTime()) {
        throw new CommerceError(
          'CONFIRMATION_EXPIRED',
          'This confirmation ID has expired. Please call preview_order again.',
          409
        );
      }

      // 6. Load fresh user, profile, cart, restaurant & dishes
      const user = await tx.user.findUnique({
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
        throw new CommerceError('UNAUTHORIZED', 'Authenticated user not found.', 401);
      }
      const cart = user.cart;
      if (!cart || !cart.restaurant || cart.items.length === 0) {
        throw new CommerceError('EMPTY_CART', 'Your cart is empty.', 400);
      }

      // 7. Revalidate restaurant open status
      if (!cart.restaurant.isOpen) {
        throw new CommerceError(
          'RESTAURANT_CLOSED',
          `Restaurant '${cart.restaurant.name}' is currently closed and cannot accept new orders.`,
          409
        );
      }

      // 8. Revalidate cart version & exact cart hash
      const hashItems: { dishId: string; quantity: number; unitPricePaise: number }[] = [];
      const allergens = canonicalizeAllergens(user.profile.allergens);

      for (const item of cart.items) {
        if (!item.dish.isAvailable) {
          throw new CommerceError(
            'DISH_UNAVAILABLE',
            `Dish '${item.dish.name}' is no longer available.`,
            409
          );
        }

        // 9. Revalidate dietary & allergen constraints immediately before commit
        const safety = validateDishForUser(
          { diet: user.profile.diet, allergens },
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
            `Order blocked at placement time for '${item.dish.name}': ${safety.violations.join(' ')}`,
            422
          );
        }

        hashItems.push({
          dishId: item.dishId,
          quantity: item.quantity,
          unitPricePaise: rupeesToPaise(toNumber(item.dish.price)),
        });
      }

      const currentCartHash = computeCartHash(userId, cart.restaurant.id, cart.version, hashItems);
      if (
        cart.id !== confirmation.cartId ||
        cart.version !== confirmation.cartVersion ||
        currentCartHash !== confirmation.cartHash ||
        cart.restaurant.id !== confirmation.restaurantId
      ) {
        throw new CommerceError(
          'CART_MODIFIED',
          'Your cart was modified after preview_order was generated. Please preview the order again.',
          409
        );
      }

      // 10. Recompute pricing & ETA from canonical DB values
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

      // 11. High-value (> ₹2,000) additional confirmation check
      if (pricing.totalAmount > HIGH_VALUE_THRESHOLD_INR && !options.confirmHighValue) {
        throw new CommerceError(
          'HIGH_VALUE_CONFIRMATION_REQUIRED',
          `Order total ₹${pricing.totalAmount.toFixed(2)} exceeds ₹${HIGH_VALUE_THRESHOLD_INR}. Call place_order again with confirm_high_value=true after receiving explicit second confirmation from the user.`,
          422,
          { total: pricing.totalAmount, threshold: HIGH_VALUE_THRESHOLD_INR }
        );
      }

      // 12. Atomically consume confirmation ID (prevents race/concurrent duplicate orders!)
      const consumed = await tx.orderConfirmation.updateMany({
        where: {
          id: confirmation.id,
          userId,
          usedAt: null,
          invalidatedAt: null,
          expiresAt: { gt: now },
          cartHash: currentCartHash,
        },
        data: { usedAt: now },
      });

      if (consumed.count !== 1) {
        throw new CommerceError(
          'CONFIRMATION_USED',
          'This confirmation ID was already consumed by a concurrent request.',
          409
        );
      }

      const estimatedDeliveryAt = new Date(now.getTime() + eta.etaMinutes * 60 * 1000);
      const deliveryAddress =
        user.profile.address?.trim() || `${user.profile.city} Delivery Address`;

      const order = await tx.order.create({
        data: {
          userId,
          restaurantId: cart.restaurant.id,
          confirmationId: confirmation.id,
          status: 'PLACED',
          subtotal: paiseToFixedString(pricing.subtotalPaise),
          deliveryFee: paiseToFixedString(pricing.deliveryFeePaise),
          taxAmount: paiseToFixedString(pricing.taxPaise),
          totalAmount: paiseToFixedString(pricing.totalPaise),
          etaMinutes: eta.etaMinutes,
          prepMinutes: eta.prepMinutes,
          travelMinutes: eta.travelMinutes,
          distanceKm: eta.distanceKm.toFixed(2),
          deliveryAddress,
          deliveryCity: user.profile.city,
          dietSnapshot: user.profile.diet,
          allergensSnapshot: allergens,
          estimatedDeliveryAt,
          statusUpdatedAt: now,
          items: {
            create: cart.items.map((item) => {
              const unitPaise = rupeesToPaise(toNumber(item.dish.price));
              return {
                dishId: item.dishId,
                dishName: item.dish.name,
                vegType: item.dish.vegType,
                quantity: item.quantity,
                unitPrice: paiseToFixedString(unitPaise),
                lineTotal: paiseToFixedString(unitPaise * item.quantity),
              };
            }),
          },
        },
        include: {
          restaurant: true,
          items: true,
        },
      });

      // 13. Clear user cart and bump version
      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      await tx.cart.update({
        where: { id: cart.id },
        data: { restaurantId: null, version: { increment: 1 } },
      });

      return order;
    });

    const dto = this.mapOrder(createdOrder);
    eventBus.emitDomainEvent({
      type: 'order_status',
      userId,
      payload: { order: dto },
      timestamp: new Date().toISOString(),
    });
    return dto;
  }

  async trackOrder(userId: string, orderId: string): Promise<OrderDTO> {
    const order = await this.db.order.findUnique({
      where: { id: orderId },
      include: { restaurant: true, items: true },
    });
    if (!order) {
      throw new CommerceError('NOT_FOUND', `Order '${orderId}' not found.`, 404);
    }
    if (order.userId !== userId) {
      throw new CommerceError('FORBIDDEN', 'You do not have permission to access this order.', 403);
    }
    return this.mapOrder(order);
  }

  async listOrders(userId: string, limit = 20): Promise<OrderDTO[]> {
    const orders = await this.db.order.findMany({
      where: { userId },
      include: { restaurant: true, items: true },
      orderBy: { createdAt: 'desc' },
      take: Math.min(50, Math.max(1, limit)),
    });
    return orders.map((o) => this.mapOrder(o));
  }

  async cancelOrder(userId: string, orderId: string, reason?: string): Promise<OrderDTO> {
    const order = await this.db.order.findUnique({
      where: { id: orderId },
      include: { restaurant: true, items: true },
    });
    if (!order) {
      throw new CommerceError('NOT_FOUND', `Order '${orderId}' not found.`, 404);
    }
    if (order.userId !== userId) {
      throw new CommerceError('FORBIDDEN', 'You do not have permission to cancel this order.', 403);
    }
    if (!CANCELLABLE_ORDER_STATUSES.has(order.status as OrderStatus)) {
      throw new CommerceError(
        'CANCELLATION_NOT_ALLOWED',
        `Order cannot be cancelled while in status '${order.status}'. Cancellation is only allowed during PLACED or ACCEPTED stages.`,
        409,
        { current_status: order.status }
      );
    }

    const cancelWindowMs = Number(process.env.ORDER_CANCEL_WINDOW_MS ?? 120000);
    const deadlineMs = order.createdAt.getTime() + cancelWindowMs;
    if (Date.now() > deadlineMs) {
      throw new CommerceError(
        'CANCELLATION_NOT_ALLOWED',
        'The 2-minute cancellation window for this order has expired.',
        409,
        { cancel_deadline_at: new Date(deadlineMs).toISOString() }
      );
    }

    const updated = await this.db.order.update({
      where: { id: order.id },
      data: {
        status: 'CANCELLED',
        cancelReason: reason?.trim() || 'Cancelled by user',
        statusUpdatedAt: new Date(),
      },
      include: { restaurant: true, items: true },
    });

    const dto = this.mapOrder(updated);
    eventBus.emitDomainEvent({
      type: 'order_status',
      userId,
      payload: { order: dto },
      timestamp: new Date().toISOString(),
    });
    return dto;
  }

  /**
   * Preference memory backed strictly by real historical orders in PostgreSQL.
   */
  async getUsualOrder(userId: string, restaurantQuery?: string): Promise<OrderDTO | null> {
    const orders = await this.db.order.findMany({
      where: {
        userId,
        status: { not: 'CANCELLED' },
        ...(restaurantQuery
          ? { restaurant: { name: { contains: restaurantQuery.trim(), mode: 'insensitive' } } }
          : {}),
      },
      include: { restaurant: true, items: true },
      orderBy: { createdAt: 'desc' },
      take: 1,
    });
    return orders[0] ? this.mapOrder(orders[0]) : null;
  }

  mapOrder(order: {
    id: string;
    status: string;
    subtotal: unknown;
    deliveryFee: unknown;
    taxAmount: unknown;
    totalAmount: unknown;
    etaMinutes: number;
    prepMinutes: number;
    travelMinutes: number;
    distanceKm: unknown;
    deliveryAddress: string;
    deliveryCity: string;
    estimatedDeliveryAt: Date;
    cancelReason: string | null;
    createdAt: Date;
    statusUpdatedAt: Date;
    restaurant: { id: string; name: string; city: string; cuisine: string };
    items: {
      dishId: string;
      dishName: string;
      vegType: string;
      quantity: number;
      unitPrice: unknown;
      lineTotal: unknown;
    }[];
  }): OrderDTO {
    const cancelWindowMs = Number(process.env.ORDER_CANCEL_WINDOW_MS ?? 120000);
    const cancelDeadlineMs = order.createdAt.getTime() + cancelWindowMs;
    const canCancel =
      CANCELLABLE_ORDER_STATUSES.has(order.status as OrderStatus) && Date.now() <= cancelDeadlineMs;

    return {
      order_id: order.id,
      status: order.status as OrderStatus,
      restaurant: {
        id: order.restaurant.id,
        name: order.restaurant.name,
        city: order.restaurant.city,
        cuisine: order.restaurant.cuisine,
      },
      items: order.items.map((i) => ({
        dish_id: i.dishId,
        name: i.dishName,
        veg_type: i.vegType as VegType,
        quantity: i.quantity,
        unit_price: toNumber(i.unitPrice),
        line_total: toNumber(i.lineTotal),
      })),
      subtotal: toNumber(order.subtotal),
      delivery_fee: toNumber(order.deliveryFee),
      tax_amount: toNumber(order.taxAmount),
      total: toNumber(order.totalAmount),
      eta_minutes: order.etaMinutes,
      prep_minutes: order.prepMinutes,
      travel_minutes: order.travelMinutes,
      distance_km: toNumber(order.distanceKm),
      delivery_address: order.deliveryAddress,
      delivery_city: order.deliveryCity,
      estimated_delivery_at: order.estimatedDeliveryAt.toISOString(),
      cancel_deadline_at: new Date(cancelDeadlineMs).toISOString(),
      can_cancel: canCancel,
      cancel_reason: order.cancelReason,
      created_at: order.createdAt.toISOString(),
      status_updated_at: order.statusUpdatedAt.toISOString(),
    };
  }
}

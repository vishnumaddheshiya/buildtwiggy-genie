import { PrismaClient } from '@twiggy/database';
import {
  canonicalizeAllergens,
  generateSecureToken,
  paiseToFixedString,
  rupeesToPaise,
  toNumber,
  validateDishForUser,
  VegType,
} from '@twiggy/shared';
import { CommerceError } from './errors.js';
import { eventBus } from './event-bus.js';

export class GroupOrderService {
  constructor(private readonly db: PrismaClient) {}

  async createGroupOrder(hostUserId: string, restaurantId: string, title = 'Group Order') {
    const restaurant = await this.db.restaurant.findUnique({ where: { id: restaurantId } });
    if (!restaurant) {
      throw new CommerceError('NOT_FOUND', `Restaurant '${restaurantId}' not found.`, 404);
    }
    if (!restaurant.isOpen) {
      throw new CommerceError('RESTAURANT_CLOSED', `Restaurant '${restaurant.name}' is currently closed.`, 409);
    }

    const shareCode = generateSecureToken(6).toUpperCase();
    const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000);

    const group = await this.db.groupOrder.create({
      data: {
        shareCode,
        hostUserId,
        restaurantId,
        title: title.trim() || 'Group Order',
        status: 'OPEN',
        expiresAt,
      },
      include: {
        restaurant: true,
        items: { include: { dish: true, user: true } },
      },
    });

    return this.mapGroup(group);
  }

  async getByShareCode(shareCode: string) {
    const group = await this.db.groupOrder.findUnique({
      where: { shareCode: shareCode.trim().toUpperCase() },
      include: {
        restaurant: true,
        items: { include: { dish: true, user: true }, orderBy: { createdAt: 'asc' } },
      },
    });
    if (!group) {
      throw new CommerceError('NOT_FOUND', `Group order '${shareCode}' not found.`, 404);
    }
    return this.mapGroup(group);
  }

  async addItem(shareCode: string, userId: string, dishId: string, quantity = 1) {
    const [group, user, dish] = await Promise.all([
      this.db.groupOrder.findUnique({
        where: { shareCode: shareCode.trim().toUpperCase() },
        include: { restaurant: true },
      }),
      this.db.user.findUnique({ where: { id: userId }, include: { profile: true } }),
      this.db.dish.findUnique({ where: { id: dishId } }),
    ]);

    if (!group) throw new CommerceError('NOT_FOUND', `Group order '${shareCode}' not found.`, 404);
    if (group.status !== 'OPEN' || group.expiresAt.getTime() <= Date.now()) {
      throw new CommerceError('GROUP_ORDER_CLOSED', 'This group order is no longer open for items.', 409);
    }
    if (!group.restaurant.isOpen) {
      throw new CommerceError('RESTAURANT_CLOSED', `Restaurant '${group.restaurant.name}' is closed.`, 409);
    }
    if (!user || !user.profile) {
      throw new CommerceError('UNAUTHORIZED', 'Authenticated user profile not found.', 401);
    }
    if (!dish || dish.restaurantId !== group.restaurantId) {
      throw new CommerceError(
        'VALIDATION_ERROR',
        `Dish '${dishId}' does not belong to group order restaurant '${group.restaurant.name}'.`,
        400
      );
    }

    // Individual per-user dietary & allergen validation
    const safety = validateDishForUser(
      { diet: user.profile.diet, allergens: canonicalizeAllergens(user.profile.allergens) },
      {
        name: dish.name,
        vegType: dish.vegType as VegType,
        jainFriendly: dish.jainFriendly,
        allergens: dish.allergens,
      }
    );
    if (!safety.allowed) {
      throw new CommerceError(
        safety.code ?? 'DIETARY_VIOLATION',
        `Blocked '${dish.name}' for your profile: ${safety.violations.join(' ')}`,
        422
      );
    }

    const unitPricePaise = rupeesToPaise(toNumber(dish.price));

    await this.db.groupOrderItem.upsert({
      where: {
        groupOrderId_userId_dishId: {
          groupOrderId: group.id,
          userId,
          dishId,
        },
      },
      create: {
        groupOrderId: group.id,
        userId,
        dishId,
        quantity,
        unitPrice: paiseToFixedString(unitPricePaise),
      },
      update: {
        quantity: { increment: quantity },
        unitPrice: paiseToFixedString(unitPricePaise),
      },
    });

    const updated = await this.getByShareCode(shareCode);
    eventBus.emitDomainEvent({
      type: 'group_order_updated',
      userId: group.hostUserId,
      payload: { groupOrder: updated },
      timestamp: new Date().toISOString(),
    });
    return updated;
  }

  private mapGroup(group: {
    id: string;
    shareCode: string;
    hostUserId: string;
    title: string;
    status: string;
    expiresAt: Date;
    restaurant: { id: string; name: string; city: string; cuisine: string; isOpen: boolean };
    items: {
      id: string;
      userId: string;
      dishId: string;
      quantity: number;
      unitPrice: unknown;
      user: { name: string | null; email: string };
      dish: { name: string; vegType: string };
    }[];
  }) {
    const subtotalPaise = group.items.reduce(
      (sum, i) => sum + rupeesToPaise(toNumber(i.unitPrice)) * i.quantity,
      0
    );
    return {
      id: group.id,
      share_code: group.shareCode,
      host_user_id: group.hostUserId,
      title: group.title,
      status: group.status,
      expires_at: group.expiresAt.toISOString(),
      restaurant: {
        id: group.restaurant.id,
        name: group.restaurant.name,
        city: group.restaurant.city,
        cuisine: group.restaurant.cuisine,
        is_open: group.restaurant.isOpen,
      },
      items: group.items.map((i) => ({
        id: i.id,
        user_id: i.userId,
        participant: i.user.name || i.user.email.split('@')[0],
        dish_id: i.dishId,
        dish_name: i.dish.name,
        veg_type: i.dish.vegType,
        quantity: i.quantity,
        unit_price: toNumber(i.unitPrice),
        line_total: (rupeesToPaise(toNumber(i.unitPrice)) * i.quantity) / 100,
      })),
      subtotal: subtotalPaise / 100,
    };
  }
}

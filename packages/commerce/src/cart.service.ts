import { PrismaClient } from '@twiggy/database';
import {
  calculateDeliveryEta,
  calculatePriceBreakdown,
  canonicalizeAllergens,
  computeCartHash,
  HIGH_VALUE_THRESHOLD_INR,
  paiseToRupees,
  resolveUserCoordinates,
  rupeesToPaise,
  toNumber,
  UserProfileDTO,
  validateDishForUser,
  VegType,
} from '@twiggy/shared';
import { CommerceError } from './errors.js';
import { eventBus } from './event-bus.js';

export interface CartItemView {
  id: string;
  dish_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  quantity: number;
  unit_price: number;
  line_total: number;
  prep_minutes: number;
}

export interface CartViewDTO {
  cart_id: string;
  version: number;
  cart_hash: string | null;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    is_open: boolean;
    rating: number;
  } | null;
  items: CartItemView[];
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

export class CartService {
  constructor(private readonly db: PrismaClient) {}

  async getOrCreateCart(userId: string) {
    let cart = await this.db.cart.findUnique({
      where: { userId },
      include: {
        restaurant: true,
        items: { include: { dish: true }, orderBy: { createdAt: 'asc' } },
      },
    });
    if (!cart) {
      cart = await this.db.cart.create({
        data: { userId, version: 1 },
        include: {
          restaurant: true,
          items: { include: { dish: true }, orderBy: { createdAt: 'asc' } },
        },
      });
    }
    return cart;
  }

  private async getUserProfileOrThrow(userId: string): Promise<UserProfileDTO> {
    const user = await this.db.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });
    if (!user) {
      throw new CommerceError('UNAUTHORIZED', 'Authenticated user not found.', 401);
    }
    const profile =
      user.profile ??
      (await this.db.userProfile.create({
        data: { userId, diet: 'veg', allergens: [], city: 'Bengaluru' },
      }));
    return {
      userId: user.id,
      email: user.email,
      name: user.name,
      diet: profile.diet as UserProfileDTO['diet'],
      allergens: canonicalizeAllergens(profile.allergens),
      city: profile.city,
      budget: profile.budget === null ? null : toNumber(profile.budget),
      address: profile.address,
      lat: profile.lat === null ? null : toNumber(profile.lat),
      lng: profile.lng === null ? null : toNumber(profile.lng),
      language: profile.language,
    };
  }

  async viewCart(userId: string): Promise<CartViewDTO> {
    const [cart, profile] = await Promise.all([
      this.getOrCreateCart(userId),
      this.getUserProfileOrThrow(userId),
    ]);

    if (!cart.restaurant || cart.items.length === 0) {
      return {
        cart_id: cart.id,
        version: cart.version,
        cart_hash: null,
        restaurant: null,
        items: [],
        item_count: 0,
        subtotal: 0,
        delivery_fee: 0,
        tax_amount: 0,
        total: 0,
        eta_minutes: 0,
        eta_breakdown: null,
        dietary_verified: true,
        allergens_verified: true,
        budget_limit: profile.budget,
        exceeds_budget: false,
        requires_high_value_confirmation: false,
        validation_issues: [],
      };
    }

    const rCoords = { lat: toNumber(cart.restaurant.lat), lng: toNumber(cart.restaurant.lng) };
    const userCoords = resolveUserCoordinates(cart.restaurant.city, profile.lat, profile.lng, rCoords);
    const maxPrep = Math.max(...cart.items.map((item) => item.dish.prepMinutes));
    const eta = calculateDeliveryEta(rCoords, userCoords, maxPrep);

    const validationIssues: string[] = [];
    let dietaryVerified = true;
    let allergensVerified = true;

    if (!cart.restaurant.isOpen) {
      validationIssues.push(`Restaurant '${cart.restaurant.name}' is currently closed.`);
    }

    const itemsView: CartItemView[] = [];
    const hashItems: { dishId: string; quantity: number; unitPricePaise: number }[] = [];

    for (const item of cart.items) {
      const unitPricePaise = rupeesToPaise(toNumber(item.dish.price));
      const lineTotalPaise = unitPricePaise * item.quantity;

      const check = validateDishForUser(
        { diet: profile.diet, allergens: profile.allergens },
        {
          name: item.dish.name,
          vegType: item.dish.vegType as VegType,
          jainFriendly: item.dish.jainFriendly,
          allergens: item.dish.allergens,
        }
      );

      if (!check.allowed) {
        if (check.code === 'ALLERGEN_VIOLATION') allergensVerified = false;
        else dietaryVerified = false;
        validationIssues.push(`${item.dish.name}: ${check.violations.join(' ')}`);
      }
      if (!item.dish.isAvailable) {
        validationIssues.push(`${item.dish.name} is currently unavailable.`);
      }

      hashItems.push({ dishId: item.dishId, quantity: item.quantity, unitPricePaise });
      itemsView.push({
        id: item.id,
        dish_id: item.dishId,
        name: item.dish.name,
        veg_type: item.dish.vegType as VegType,
        jain_friendly: item.dish.jainFriendly,
        spice_level: item.dish.spiceLevel,
        allergens: canonicalizeAllergens(item.dish.allergens),
        quantity: item.quantity,
        unit_price: paiseToRupees(unitPricePaise),
        line_total: paiseToRupees(lineTotalPaise),
        prep_minutes: item.dish.prepMinutes,
      });
    }

    const pricing = calculatePriceBreakdown(
      hashItems.map((i) => ({ unitPricePaise: i.unitPricePaise, quantity: i.quantity })),
      eta.distanceKm
    );

    const cartHash = computeCartHash(userId, cart.restaurant.id, cart.version, hashItems);
    const exceedsBudget = profile.budget !== null && pricing.totalAmount > profile.budget;
    const requiresHighValue = pricing.totalAmount > HIGH_VALUE_THRESHOLD_INR;

    return {
      cart_id: cart.id,
      version: cart.version,
      cart_hash: cartHash,
      restaurant: {
        id: cart.restaurant.id,
        name: cart.restaurant.name,
        city: cart.restaurant.city,
        cuisine: cart.restaurant.cuisine,
        is_open: cart.restaurant.isOpen,
        rating: toNumber(cart.restaurant.rating),
      },
      items: itemsView,
      item_count: itemsView.reduce((sum, i) => sum + i.quantity, 0),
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
      dietary_verified: dietaryVerified,
      allergens_verified: allergensVerified,
      budget_limit: profile.budget,
      exceeds_budget: exceedsBudget,
      requires_high_value_confirmation: requiresHighValue,
      validation_issues: validationIssues,
    };
  }

  async addToCart(
    userId: string,
    dishId: string,
    quantity = 1,
    options: { replaceCart?: boolean; overrideBudget?: boolean } = {}
  ): Promise<CartViewDTO> {
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
      throw new CommerceError('VALIDATION_ERROR', 'Quantity must be an integer between 1 and 50.', 400);
    }

    const [profile, dish] = await Promise.all([
      this.getUserProfileOrThrow(userId),
      this.db.dish.findUnique({ where: { id: dishId }, include: { restaurant: true } }),
    ]);

    if (!dish) {
      throw new CommerceError('NOT_FOUND', `Dish '${dishId}' not found.`, 404);
    }

    // 1. Restaurant open check
    if (!dish.restaurant.isOpen) {
      throw new CommerceError(
        'RESTAURANT_CLOSED',
        `Cannot add items from '${dish.restaurant.name}' because the restaurant is currently closed.`,
        409,
        { restaurant_id: dish.restaurantId, restaurant_name: dish.restaurant.name }
      );
    }

    // 2. Dish availability check
    if (!dish.isAvailable) {
      throw new CommerceError(
        'DISH_UNAVAILABLE',
        `Dish '${dish.name}' is currently unavailable.`,
        409,
        { dish_id: dish.id }
      );
    }

    // 3. Dietary & allergen safety checks (NEVER bypassed!)
    const safety = validateDishForUser(
      { diet: profile.diet, allergens: profile.allergens },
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
        `Blocked '${dish.name}': ${safety.violations.join(' ')}`,
        422,
        {
          dish_id: dish.id,
          dish_name: dish.name,
          user_diet: profile.diet,
          user_allergens: profile.allergens,
          dish_veg_type: dish.vegType,
          dish_jain_friendly: dish.jainFriendly,
          dish_allergens: canonicalizeAllergens(dish.allergens),
          violations: safety.violations,
        }
      );
    }

    const dishPricePaise = rupeesToPaise(toNumber(dish.price));

    // Transactional cart update + confirmation invalidation
    await this.db.$transaction(async (tx) => {
      let cart = await tx.cart.findUnique({
        where: { userId },
        include: { items: { include: { dish: true } } },
      });
      if (!cart) {
        cart = await tx.cart.create({
          data: { userId, version: 1 },
          include: { items: { include: { dish: true } } },
        });
      }

      if (cart.restaurantId && cart.restaurantId !== dish.restaurantId && cart.items.length > 0) {
        if (!options.replaceCart) {
          throw new CommerceError(
            'DIFFERENT_RESTAURANT',
            `Your cart already contains items from restaurant '${cart.restaurantId}'. Pass replace_cart=true to switch restaurants.`,
            409,
            { current_restaurant_id: cart.restaurantId, requested_restaurant_id: dish.restaurantId }
          );
        }
        await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
        cart.items = [];
      }

      // 4. Budget safety check on the projected payable total
      if (profile.budget !== null && !options.overrideBudget) {
        const projectedItems = cart.items
          .filter((i) => i.dishId !== dish.id)
          .map((i) => ({ unitPricePaise: rupeesToPaise(toNumber(i.dish.price)), quantity: i.quantity }));
        const existingQty = cart.items.find((i) => i.dishId === dish.id)?.quantity ?? 0;
        projectedItems.push({ unitPricePaise: dishPricePaise, quantity: existingQty + quantity });

        const rCoords = { lat: toNumber(dish.restaurant.lat), lng: toNumber(dish.restaurant.lng) };
        const userCoords = resolveUserCoordinates(dish.restaurant.city, profile.lat, profile.lng, rCoords);
        const eta = calculateDeliveryEta(rCoords, userCoords, dish.prepMinutes);
        const projected = calculatePriceBreakdown(projectedItems, eta.distanceKm);

        if (projected.totalAmount > profile.budget) {
          throw new CommerceError(
            'BUDGET_EXCEEDED',
            `Adding ${quantity}x '${dish.name}' brings the estimated total to ₹${projected.totalAmount.toFixed(2)}, which exceeds your budget of ₹${profile.budget.toFixed(2)}.`,
            422,
            {
              projected_total: projected.totalAmount,
              budget: profile.budget,
              subtotal: projected.subtotal,
              delivery_fee: projected.deliveryFee,
              tax_amount: projected.taxAmount,
            }
          );
        }
      }

      const existingItem = cart.items.find((i) => i.dishId === dish.id);
      if (existingItem) {
        const newQty = existingItem.quantity + quantity;
        if (newQty > 50) {
          throw new CommerceError('VALIDATION_ERROR', 'Maximum quantity per dish is 50.', 400);
        }
        await tx.cartItem.update({
          where: { id: existingItem.id },
          data: { quantity: newQty, unitPrice: dish.price },
        });
      } else {
        await tx.cartItem.create({
          data: {
            cartId: cart.id,
            dishId: dish.id,
            quantity,
            unitPrice: dish.price,
          },
        });
      }

      // Bump cart version & invalidate any previous confirmation IDs
      await tx.cart.update({
        where: { id: cart.id },
        data: { restaurantId: dish.restaurantId, version: { increment: 1 } },
      });

      await tx.orderConfirmation.updateMany({
        where: { cartId: cart.id, usedAt: null, invalidatedAt: null },
        data: { invalidatedAt: new Date() },
      });
    });

    const updated = await this.viewCart(userId);
    eventBus.emitDomainEvent({
      type: 'cart_updated',
      userId,
      payload: { cart: updated },
      timestamp: new Date().toISOString(),
    });
    return updated;
  }

  async updateCartItem(
    userId: string,
    dishId: string,
    quantity: number,
    options: { overrideBudget?: boolean } = {}
  ): Promise<CartViewDTO> {
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > 50) {
      throw new CommerceError('VALIDATION_ERROR', 'Quantity must be an integer between 0 and 50.', 400);
    }
    if (quantity === 0) {
      return this.removeCartItem(userId, dishId);
    }

    const profile = await this.getUserProfileOrThrow(userId);

    await this.db.$transaction(async (tx) => {
      const cart = await tx.cart.findUnique({
        where: { userId },
        include: { restaurant: true, items: { include: { dish: true } } },
      });
      if (!cart || !cart.restaurant) {
        throw new CommerceError('NOT_FOUND', 'Cart is empty.', 404);
      }
      const target = cart.items.find((i) => i.dishId === dishId);
      if (!target) {
        throw new CommerceError('NOT_FOUND', `Dish '${dishId}' is not in your cart.`, 404);
      }

      if (profile.budget !== null && !options.overrideBudget) {
        const projectedItems = cart.items.map((i) => ({
          unitPricePaise: rupeesToPaise(toNumber(i.dish.price)),
          quantity: i.dishId === dishId ? quantity : i.quantity,
        }));
        const rCoords = { lat: toNumber(cart.restaurant.lat), lng: toNumber(cart.restaurant.lng) };
        const userCoords = resolveUserCoordinates(cart.restaurant.city, profile.lat, profile.lng, rCoords);
        const eta = calculateDeliveryEta(rCoords, userCoords, target.dish.prepMinutes);
        const projected = calculatePriceBreakdown(projectedItems, eta.distanceKm);
        if (projected.totalAmount > profile.budget) {
          throw new CommerceError(
            'BUDGET_EXCEEDED',
            `Updating '${target.dish.name}' to quantity ${quantity} brings the total to ₹${projected.totalAmount.toFixed(2)}, exceeding your budget of ₹${profile.budget.toFixed(2)}.`,
            422,
            { projected_total: projected.totalAmount, budget: profile.budget }
          );
        }
      }

      await tx.cartItem.update({
        where: { id: target.id },
        data: { quantity, unitPrice: target.dish.price },
      });
      await tx.cart.update({ where: { id: cart.id }, data: { version: { increment: 1 } } });
      await tx.orderConfirmation.updateMany({
        where: { cartId: cart.id, usedAt: null, invalidatedAt: null },
        data: { invalidatedAt: new Date() },
      });
    });

    const updated = await this.viewCart(userId);
    eventBus.emitDomainEvent({
      type: 'cart_updated',
      userId,
      payload: { cart: updated },
      timestamp: new Date().toISOString(),
    });
    return updated;
  }

  async removeCartItem(userId: string, dishId: string): Promise<CartViewDTO> {
    await this.db.$transaction(async (tx) => {
      const cart = await tx.cart.findUnique({ where: { userId }, include: { items: true } });
      if (!cart) return;

      const target = cart.items.find((i) => i.dishId === dishId);
      if (!target) {
        throw new CommerceError('NOT_FOUND', `Dish '${dishId}' is not in your cart.`, 404);
      }

      await tx.cartItem.delete({ where: { id: target.id } });
      const remaining = cart.items.length - 1;

      await tx.cart.update({
        where: { id: cart.id },
        data: {
          restaurantId: remaining === 0 ? null : cart.restaurantId,
          version: { increment: 1 },
        },
      });
      await tx.orderConfirmation.updateMany({
        where: { cartId: cart.id, usedAt: null, invalidatedAt: null },
        data: { invalidatedAt: new Date() },
      });
    });

    const updated = await this.viewCart(userId);
    eventBus.emitDomainEvent({
      type: 'cart_updated',
      userId,
      payload: { cart: updated },
      timestamp: new Date().toISOString(),
    });
    return updated;
  }

  async clearCart(userId: string): Promise<CartViewDTO> {
    await this.db.$transaction(async (tx) => {
      const cart = await tx.cart.findUnique({ where: { userId } });
      if (!cart) return;
      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      await tx.cart.update({
        where: { id: cart.id },
        data: { restaurantId: null, version: { increment: 1 } },
      });
      await tx.orderConfirmation.updateMany({
        where: { cartId: cart.id, usedAt: null, invalidatedAt: null },
        data: { invalidatedAt: new Date() },
      });
    });

    const updated = await this.viewCart(userId);
    eventBus.emitDomainEvent({
      type: 'cart_updated',
      userId,
      payload: { cart: updated },
      timestamp: new Date().toISOString(),
    });
    return updated;
  }
}

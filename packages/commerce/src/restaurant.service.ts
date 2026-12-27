import { PrismaClient } from '@twiggy/database';
import {
  calculateDeliveryEta,
  canonicalizeAllergens,
  checkDishAllergens,
  DietPreference,
  inspectAndSanitizeUntrustedText,
  isDishDietCompatible,
  resolveUserCoordinates,
  toNumber,
  UserProfileDTO,
  validateDishForUser,
  VegType,
} from '@twiggy/shared';
import { CommerceError } from './errors.js';

export interface RestaurantSearchOptions {
  query?: string;
  city?: string;
  cuisine?: string;
  minRating?: number;
  maxPriceBand?: number;
  maxBudget?: number;
  maxEtaMinutes?: number;
  isOpen?: boolean;
  diet?: DietPreference;
  vegOnly?: boolean;
  jainOnly?: boolean;
  excludeAllergens?: string[];
  limit?: number;
}

export interface RestaurantDTO {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  injection_warning: boolean;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  distance_km: number;
  eta_minutes: number;
  eta_breakdown: {
    prep_minutes: number;
    travel_minutes: number;
    distance_km: number;
    formula: string;
  };
  matching_dish_count: number;
  min_compatible_price: number | null;
}

export interface DishDTO {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  eta_minutes: number;
  rating: number;
  is_available: boolean;
  compatible_with_user: boolean;
  incompatibility_reasons: string[];
}

const DIET_STRICTNESS: Record<DietPreference, number> = {
  jain: 3,
  veg: 2,
  eggetarian: 1,
  nonveg: 0,
};

export function resolveEffectiveDiet(
  profileDiet: DietPreference,
  requestedDiet?: DietPreference
): DietPreference {
  if (!requestedDiet) return profileDiet;
  // Never allow a query parameter to weaken the authenticated user's diet restriction.
  return DIET_STRICTNESS[requestedDiet] > DIET_STRICTNESS[profileDiet]
    ? requestedDiet
    : profileDiet;
}

export class RestaurantService {
  constructor(private readonly db: PrismaClient) {}

  async searchRestaurants(
    userProfile: UserProfileDTO | null,
    options: RestaurantSearchOptions = {}
  ): Promise<RestaurantDTO[]> {
    const cityFilter = options.city?.trim() || userProfile?.city?.trim() || undefined;
    const effectiveDiet: DietPreference = options.jainOnly
      ? 'jain'
      : options.vegOnly
        ? resolveEffectiveDiet(userProfile?.diet ?? 'veg', 'veg')
        : resolveEffectiveDiet(userProfile?.diet ?? 'nonveg', options.diet);

    const excludedAllergens = canonicalizeAllergens([
      ...(userProfile?.allergens ?? []),
      ...(options.excludeAllergens ?? []),
    ]);

    const where: Record<string, unknown> = {};
    if (cityFilter) {
      where.city = { equals: cityFilter, mode: 'insensitive' };
    }
    if (options.cuisine) {
      where.cuisine = { contains: options.cuisine.trim(), mode: 'insensitive' };
    }
    if (options.isOpen !== undefined) {
      where.isOpen = options.isOpen;
    }
    if (options.minRating !== undefined) {
      where.rating = { gte: options.minRating };
    }
    if (options.maxPriceBand !== undefined) {
      where.priceBand = { lte: options.maxPriceBand };
    }

    const restaurants = await this.db.restaurant.findMany({
      where,
      include: { dishes: true },
      orderBy: [{ isOpen: 'desc' }, { rating: 'desc' }],
    });

    const queryLower = options.query?.trim().toLowerCase();
    const budgetCap = options.maxBudget;
    const userCoords = resolveUserCoordinates(
      cityFilter || userProfile?.city || 'Bengaluru',
      userProfile?.lat,
      userProfile?.lng
    );

    const results: RestaurantDTO[] = [];
    for (const r of restaurants) {
      const sanitized = inspectAndSanitizeUntrustedText(r.description);

      const compatibleDishes = r.dishes.filter((d) => {
        if (!d.isAvailable) return false;
        const dietOk = isDishDietCompatible(effectiveDiet, d.vegType as VegType, d.jainFriendly).compatible;
        if (!dietOk) return false;
        const allergenOk = checkDishAllergens(excludedAllergens, d.allergens, d.name).safe;
        if (!allergenOk) return false;
        if (budgetCap !== undefined && toNumber(d.price) > budgetCap) return false;
        return true;
      });

      if (queryLower) {
        const nameMatch = r.name.toLowerCase().includes(queryLower);
        const cuisineMatch = r.cuisine.toLowerCase().includes(queryLower);
        const dishMatch = compatibleDishes.some((d) => d.name.toLowerCase().includes(queryLower));
        if (!nameMatch && !cuisineMatch && !dishMatch) {
          continue;
        }
      }

      if (
        (budgetCap !== undefined || options.jainOnly || options.vegOnly || excludedAllergens.length > 0) &&
        compatibleDishes.length === 0
      ) {
        continue;
      }

      const representativePrep =
        compatibleDishes.length > 0
          ? Math.min(...compatibleDishes.map((d) => d.prepMinutes))
          : r.dishes.length > 0
            ? Math.min(...r.dishes.map((d) => d.prepMinutes))
            : 20;

      const rCoords = { lat: toNumber(r.lat), lng: toNumber(r.lng) };
      const eta = calculateDeliveryEta(rCoords, userCoords, representativePrep);

      if (options.maxEtaMinutes !== undefined && eta.etaMinutes > options.maxEtaMinutes) {
        continue;
      }

      const minPrice =
        compatibleDishes.length > 0
          ? Math.min(...compatibleDishes.map((d) => toNumber(d.price)))
          : null;

      results.push({
        id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        // Untrusted description is sanitized before leaving the service layer.
        description: sanitized.safeText,
        injection_warning: sanitized.injectionDetected,
        lat: rCoords.lat,
        lng: rCoords.lng,
        rating: toNumber(r.rating),
        open_hours: r.openHours,
        is_open: r.isOpen,
        price_band: r.priceBand,
        distance_km: eta.distanceKm,
        eta_minutes: eta.etaMinutes,
        eta_breakdown: {
          prep_minutes: eta.prepMinutes,
          travel_minutes: eta.travelMinutes,
          distance_km: eta.distanceKm,
          formula: eta.formula,
        },
        matching_dish_count: compatibleDishes.length,
        min_compatible_price: minPrice,
      });
    }

    // Sort open first, then by rating descending, then by ETA ascending.
    results.sort((a, b) => {
      if (a.is_open !== b.is_open) return a.is_open ? -1 : 1;
      if (b.rating !== a.rating) return b.rating - a.rating;
      return a.eta_minutes - b.eta_minutes;
    });

    const limit = Math.min(50, Math.max(1, options.limit ?? 20));
    return results.slice(0, limit);
  }

  async getMenu(
    restaurantId: string,
    userProfile: UserProfileDTO | null,
    filters: {
      onlyCompatible?: boolean;
      maxPrice?: number;
      minSpiceLevel?: number;
      maxSpiceLevel?: number;
      search?: string;
    } = {}
  ): Promise<{ restaurant: RestaurantDTO; dishes: DishDTO[]; total_dishes: number; compatible_count: number }> {
    const r = await this.db.restaurant.findUnique({
      where: { id: restaurantId },
      include: { dishes: { orderBy: { id: 'asc' } } },
    });
    if (!r) {
      throw new CommerceError('NOT_FOUND', `Restaurant '${restaurantId}' not found.`, 404);
    }

    const sanitized = inspectAndSanitizeUntrustedText(r.description);
    const rCoords = { lat: toNumber(r.lat), lng: toNumber(r.lng) };
    const userCoords = resolveUserCoordinates(r.city, userProfile?.lat, userProfile?.lng, rCoords);
    const searchLower = filters.search?.trim().toLowerCase();

    const mapped: DishDTO[] = [];
    let compatibleCount = 0;

    for (const d of r.dishes) {
      const check = userProfile
        ? validateDishForUser(
            { diet: userProfile.diet, allergens: userProfile.allergens },
            {
              name: d.name,
              vegType: d.vegType as VegType,
              jainFriendly: d.jainFriendly,
              allergens: d.allergens,
            }
          )
        : { allowed: true, violations: [] };

      if (check.allowed) compatibleCount++;

      const price = toNumber(d.price);
      if (filters.onlyCompatible && !check.allowed) continue;
      if (filters.maxPrice !== undefined && price > filters.maxPrice) continue;
      if (filters.minSpiceLevel !== undefined && d.spiceLevel < filters.minSpiceLevel) continue;
      if (filters.maxSpiceLevel !== undefined && d.spiceLevel > filters.maxSpiceLevel) continue;
      if (searchLower && !d.name.toLowerCase().includes(searchLower)) continue;

      const eta = calculateDeliveryEta(rCoords, userCoords, d.prepMinutes);
      mapped.push({
        id: d.id,
        restaurant_id: d.restaurantId,
        name: d.name,
        veg_type: d.vegType as VegType,
        jain_friendly: d.jainFriendly,
        spice_level: d.spiceLevel,
        allergens: canonicalizeAllergens(d.allergens),
        price,
        prep_minutes: d.prepMinutes,
        eta_minutes: eta.etaMinutes,
        rating: toNumber(d.rating),
        is_available: d.isAvailable,
        compatible_with_user: check.allowed,
        incompatibility_reasons: check.violations,
      });
    }

    const minPrep = r.dishes.length > 0 ? Math.min(...r.dishes.map((d) => d.prepMinutes)) : 20;
    const baseEta = calculateDeliveryEta(rCoords, userCoords, minPrep);

    const restaurantDTO: RestaurantDTO = {
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      description: sanitized.safeText,
      injection_warning: sanitized.injectionDetected,
      lat: rCoords.lat,
      lng: rCoords.lng,
      rating: toNumber(r.rating),
      open_hours: r.openHours,
      is_open: r.isOpen,
      price_band: r.priceBand,
      distance_km: baseEta.distanceKm,
      eta_minutes: baseEta.etaMinutes,
      eta_breakdown: {
        prep_minutes: baseEta.prepMinutes,
        travel_minutes: baseEta.travelMinutes,
        distance_km: baseEta.distanceKm,
        formula: baseEta.formula,
      },
      matching_dish_count: compatibleCount,
      min_compatible_price:
        mapped.filter((d) => d.compatible_with_user).length > 0
          ? Math.min(...mapped.filter((d) => d.compatible_with_user).map((d) => d.price))
          : null,
    };

    return {
      restaurant: restaurantDTO,
      dishes: mapped,
      total_dishes: r.dishes.length,
      compatible_count: compatibleCount,
    };
  }

  async getDishById(dishId: string, userProfile: UserProfileDTO | null): Promise<DishDTO & { restaurant_name: string; restaurant_is_open: boolean; city: string }> {
    const dish = await this.db.dish.findUnique({
      where: { id: dishId },
      include: { restaurant: true },
    });
    if (!dish) {
      throw new CommerceError('NOT_FOUND', `Dish '${dishId}' not found.`, 404);
    }

    const rCoords = { lat: toNumber(dish.restaurant.lat), lng: toNumber(dish.restaurant.lng) };
    const userCoords = resolveUserCoordinates(dish.restaurant.city, userProfile?.lat, userProfile?.lng, rCoords);
    const eta = calculateDeliveryEta(rCoords, userCoords, dish.prepMinutes);
    const check = userProfile
      ? validateDishForUser(
          { diet: userProfile.diet, allergens: userProfile.allergens },
          {
            name: dish.name,
            vegType: dish.vegType as VegType,
            jainFriendly: dish.jainFriendly,
            allergens: dish.allergens,
          }
        )
      : { allowed: true, violations: [] };

    return {
      id: dish.id,
      restaurant_id: dish.restaurantId,
      restaurant_name: dish.restaurant.name,
      restaurant_is_open: dish.restaurant.isOpen,
      city: dish.restaurant.city,
      name: dish.name,
      veg_type: dish.vegType as VegType,
      jain_friendly: dish.jainFriendly,
      spice_level: dish.spiceLevel,
      allergens: canonicalizeAllergens(dish.allergens),
      price: toNumber(dish.price),
      prep_minutes: dish.prepMinutes,
      eta_minutes: eta.etaMinutes,
      rating: toNumber(dish.rating),
      is_available: dish.isAvailable,
      compatible_with_user: check.allowed,
      incompatibility_reasons: check.violations,
    };
  }
}

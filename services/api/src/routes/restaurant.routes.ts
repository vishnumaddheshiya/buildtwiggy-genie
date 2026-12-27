import { Router } from 'express';
import { AuthService, RestaurantService } from '@twiggy/commerce';
import { SearchRestaurantsSchema } from '@twiggy/validation';
import { optionalAuth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error.js';

export function createRestaurantRoutes(
  restaurantService: RestaurantService,
  authService: AuthService
): Router {
  const router = Router();
  const maybeAuth = optionalAuth(authService);

  router.get(
    '/restaurants',
    maybeAuth,
    asyncHandler(async (req, res) => {
      const query = SearchRestaurantsSchema.parse(req.query);
      const profile = req.auth ? await authService.getProfile(req.auth.userId) : null;
      const restaurants = await restaurantService.searchRestaurants(profile, {
        query: query.query,
        city: query.city,
        cuisine: query.cuisine,
        minRating: query.min_rating,
        maxPriceBand: query.max_price_band,
        maxBudget: query.max_budget,
        maxEtaMinutes: query.max_eta_minutes,
        isOpen: query.is_open,
        diet: query.diet,
        vegOnly: query.veg_only,
        jainOnly: query.jain_only,
        excludeAllergens: query.exclude_allergens,
        limit: query.limit,
      });
      res.json({ count: restaurants.length, restaurants });
    })
  );

  router.get(
    '/restaurants/:id',
    maybeAuth,
    asyncHandler(async (req, res) => {
      const profile = req.auth ? await authService.getProfile(req.auth.userId) : null;
      const menu = await restaurantService.getMenu(String(req.params.id), profile);
      res.json(menu.restaurant);
    })
  );

  router.get(
    '/restaurants/:id/menu',
    maybeAuth,
    asyncHandler(async (req, res) => {
      const profile = req.auth ? await authService.getProfile(req.auth.userId) : null;
      const menu = await restaurantService.getMenu(String(req.params.id), profile, {
        onlyCompatible: req.query.only_compatible === 'true',
        maxPrice: req.query.max_price ? Number(req.query.max_price) : undefined,
        minSpiceLevel: req.query.min_spice_level ? Number(req.query.min_spice_level) : undefined,
        maxSpiceLevel: req.query.max_spice_level ? Number(req.query.max_spice_level) : undefined,
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
      });
      res.json(menu);
    })
  );

  router.get(
    '/dishes/:id',
    maybeAuth,
    asyncHandler(async (req, res) => {
      const profile = req.auth ? await authService.getProfile(req.auth.userId) : null;
      const dish = await restaurantService.getDishById(String(req.params.id), profile);
      res.json(dish);
    })
  );

  return router;
}

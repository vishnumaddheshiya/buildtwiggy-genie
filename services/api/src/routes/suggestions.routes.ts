import { Router } from 'express';
import { AuthService, getTimeAndWeatherContext } from '@twiggy/commerce';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error.js';

export function createSuggestionsRoutes(authService: AuthService): Router {
  const router = Router();
  const auth = requireAuth(authService);

  router.get(
    '/context',
    auth,
    asyncHandler(async (req, res) => {
      const profile = await authService.getProfile(req.auth!.userId);
      const context = await getTimeAndWeatherContext(profile.city, profile.lat, profile.lng);
      res.json(context);
    })
  );

  return router;
}

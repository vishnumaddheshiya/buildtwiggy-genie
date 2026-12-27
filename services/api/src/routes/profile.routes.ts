import { Router } from 'express';
import { AuthService } from '@twiggy/commerce';
import { UpdateProfileSchema } from '@twiggy/validation';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error.js';

export function createProfileRoutes(authService: AuthService): Router {
  const router = Router();
  const auth = requireAuth(authService);

  router.get(
    '/',
    auth,
    asyncHandler(async (req, res) => {
      const profile = await authService.getProfile(req.auth!.userId);
      res.json(profile);
    })
  );

  router.put(
    '/',
    auth,
    asyncHandler(async (req, res) => {
      const input = UpdateProfileSchema.parse(req.body);
      const updated = await authService.updateProfile(req.auth!.userId, input);
      res.json(updated);
    })
  );

  return router;
}

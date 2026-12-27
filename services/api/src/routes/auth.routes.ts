import { Router } from 'express';
import { AuthService } from '@twiggy/commerce';
import { LoginSchema, SignupSchema } from '@twiggy/validation';
import { asyncHandler } from '../middleware/error.js';

export function createAuthRoutes(authService: AuthService): Router {
  const router = Router();

  router.post(
    '/signup',
    asyncHandler(async (req, res) => {
      const input = SignupSchema.parse(req.body);
      const result = await authService.signup(input);
      res.status(201).json(result);
    })
  );

  router.post(
    '/login',
    asyncHandler(async (req, res) => {
      const input = LoginSchema.parse(req.body);
      const result = await authService.login(input);
      res.status(200).json(result);
    })
  );

  return router;
}

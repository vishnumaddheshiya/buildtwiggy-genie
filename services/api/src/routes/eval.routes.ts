import { Router } from 'express';
import { AuthService } from '@twiggy/commerce';
import { EvalTokenRequestSchema } from '@twiggy/validation';
import { asyncHandler } from '../middleware/error.js';

/**
 * Mandatory evaluation token contract:
 * POST /api/eval/token
 * Request:  { "diet": "veg" | "jain" | "eggetarian" | "nonveg", "allergens": [...], "city": "...", "budget"?: number }
 * Response: { "token": "JWT_TOKEN" }
 */
export function createEvalRoutes(authService: AuthService): Router {
  const router = Router();

  router.post(
    '/token',
    asyncHandler(async (req, res) => {
      const input = EvalTokenRequestSchema.parse(req.body);
      const { token } = await authService.issueEvalToken(input);
      res.status(200).json({ token });
    })
  );

  return router;
}

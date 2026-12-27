import { Router } from 'express';
import { AuthService, GroupOrderService } from '@twiggy/commerce';
import { AddGroupOrderItemSchema, CreateGroupOrderSchema } from '@twiggy/validation';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error.js';

export function createGroupOrderRoutes(
  groupOrderService: GroupOrderService,
  authService: AuthService
): Router {
  const router = Router();
  const auth = requireAuth(authService);

  router.post(
    '/',
    auth,
    asyncHandler(async (req, res) => {
      const input = CreateGroupOrderSchema.parse(req.body);
      const group = await groupOrderService.createGroupOrder(
        req.auth!.userId,
        input.restaurant_id,
        input.title
      );
      res.status(201).json(group);
    })
  );

  router.get(
    '/:shareCode',
    auth,
    asyncHandler(async (req, res) => {
      const group = await groupOrderService.getByShareCode(String(req.params.shareCode));
      res.json(group);
    })
  );

  router.post(
    '/:shareCode/items',
    auth,
    asyncHandler(async (req, res) => {
      const input = AddGroupOrderItemSchema.parse(req.body);
      const group = await groupOrderService.addItem(
        String(req.params.shareCode),
        req.auth!.userId,
        input.dish_id,
        input.quantity
      );
      res.json(group);
    })
  );

  return router;
}

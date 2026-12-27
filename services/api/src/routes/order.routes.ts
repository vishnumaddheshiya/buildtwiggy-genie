import { Router } from 'express';
import { AuthService, ConfirmationService, OrderService } from '@twiggy/commerce';
import { CancelOrderSchema, PlaceOrderSchema, PreviewOrderSchema } from '@twiggy/validation';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error.js';

export function createOrderRoutes(
  orderService: OrderService,
  confirmationService: ConfirmationService,
  authService: AuthService
): Router {
  const router = Router();
  const auth = requireAuth(authService);

  router.post(
    '/preview',
    auth,
    asyncHandler(async (req, res) => {
      const input = PreviewOrderSchema.parse(req.body ?? {});
      const preview = await confirmationService.previewOrder(req.auth!.userId, {
        deliveryAddress: input.delivery_address,
        overrideBudget: input.override_budget,
      });
      res.json(preview);
    })
  );

  router.post(
    '/',
    auth,
    asyncHandler(async (req, res) => {
      const input = PlaceOrderSchema.parse(req.body);
      const order = await orderService.placeOrder(req.auth!.userId, input.confirmation_id, {
        confirmHighValue: input.confirm_high_value,
      });
      res.status(201).json(order);
    })
  );

  router.get(
    '/',
    auth,
    asyncHandler(async (req, res) => {
      const orders = await orderService.listOrders(req.auth!.userId);
      res.json({ count: orders.length, orders });
    })
  );

  router.get(
    '/usual',
    auth,
    asyncHandler(async (req, res) => {
      const q = typeof req.query.restaurant === 'string' ? req.query.restaurant : undefined;
      const usual = await orderService.getUsualOrder(req.auth!.userId, q);
      res.json({ order: usual });
    })
  );

  router.get(
    '/:id',
    auth,
    asyncHandler(async (req, res) => {
      const order = await orderService.trackOrder(req.auth!.userId, String(req.params.id));
      res.json(order);
    })
  );

  router.post(
    '/:id/cancel',
    auth,
    asyncHandler(async (req, res) => {
      const input = CancelOrderSchema.parse(req.body ?? {});
      const order = await orderService.cancelOrder(req.auth!.userId, String(req.params.id), input.reason);
      res.json(order);
    })
  );

  return router;
}

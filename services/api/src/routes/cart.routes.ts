import { Router } from 'express';
import { AuthService, CartService } from '@twiggy/commerce';
import { AddToCartSchema, UpdateCartItemSchema } from '@twiggy/validation';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error.js';

export function createCartRoutes(cartService: CartService, authService: AuthService): Router {
  const router = Router();
  const auth = requireAuth(authService);

  router.get(
    '/',
    auth,
    asyncHandler(async (req, res) => {
      const cart = await cartService.viewCart(req.auth!.userId);
      res.json(cart);
    })
  );

  router.post(
    '/items',
    auth,
    asyncHandler(async (req, res) => {
      const input = AddToCartSchema.parse(req.body);
      const cart = await cartService.addToCart(req.auth!.userId, input.dish_id, input.quantity, {
        replaceCart: input.replace_cart,
        overrideBudget: input.override_budget,
      });
      res.status(200).json(cart);
    })
  );

  router.patch(
    '/items/:dishId',
    auth,
    asyncHandler(async (req, res) => {
      const input = UpdateCartItemSchema.parse(req.body);
      const cart = await cartService.updateCartItem(
        req.auth!.userId,
        String(req.params.dishId),
        input.quantity,
        { overrideBudget: input.override_budget }
      );
      res.json(cart);
    })
  );

  router.delete(
    '/items/:dishId',
    auth,
    asyncHandler(async (req, res) => {
      const cart = await cartService.removeCartItem(req.auth!.userId, String(req.params.dishId));
      res.json(cart);
    })
  );

  router.delete(
    '/',
    auth,
    asyncHandler(async (req, res) => {
      const cart = await cartService.clearCart(req.auth!.userId);
      res.json(cart);
    })
  );

  return router;
}

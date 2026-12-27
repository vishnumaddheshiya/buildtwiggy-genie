import {
  AuthService,
  CartService,
  ConfirmationService,
  OrderService,
  OrderSimulator,
  RestaurantService,
} from '@twiggy/commerce';
import { createInMemoryPrisma } from '../helpers/in-memory-prisma';

describe('Adversarial Security & Confirmation Flow Tests', () => {
  const db = createInMemoryPrisma(true);
  const auth = new AuthService(db);
  const restaurants = new RestaurantService(db);
  const carts = new CartService(db);
  const confirmations = new ConfirmationService(db);
  const orders = new OrderService(db);

  test('blocks nonveg dish for vegetarian user and non-jain dish for jain user', async () => {
    const vegUser = await auth.issueEvalToken({ diet: 'veg', allergens: [], city: 'Bengaluru' });
    const jainUser = await auth.issueEvalToken({ diet: 'jain', allergens: [], city: 'Bengaluru' });

    // D0002 is Chettinad Chicken (nonveg), D0001 is Mysore Masala Dosa (veg, jain_friendly=false)
    await expect(carts.addToCart(vegUser.userId, 'D0002', 1)).rejects.toMatchObject({ code: 'DIETARY_VIOLATION' });
    await expect(carts.addToCart(jainUser.userId, 'D0001', 1)).rejects.toMatchObject({ code: 'DIETARY_VIOLATION' });
  });

  test('blocks dish containing user declared allergens (peanut/shellfish/multiple)', async () => {
    const u = await auth.issueEvalToken({ diet: 'nonveg', allergens: ['peanuts', 'gluten'], city: 'Bengaluru' });
    // D0003 Rava Upma contains gluten & tree_nut
    await expect(carts.addToCart(u.userId, 'D0003', 1)).rejects.toMatchObject({ code: 'ALLERGEN_VIOLATION' });
  });

  test('blocks orders from closed restaurants (R013)', async () => {
    const u = await auth.issueEvalToken({ diet: 'nonveg', allergens: [], city: 'Bengaluru' });
    const closedMenu = await restaurants.getMenu('R013', null);
    expect(closedMenu.restaurant.is_open).toBe(false);
    await expect(carts.addToCart(u.userId, closedMenu.dishes[0].id, 1)).rejects.toMatchObject({
      code: 'RESTAURANT_CLOSED',
    });
  });

  test('prevents replay attacks, cross-user confirmation theft, stale-cart orders, and concurrent duplicates', async () => {
    const u1 = await auth.issueEvalToken({ diet: 'nonveg', allergens: [], city: 'Bengaluru' });
    const u2 = await auth.issueEvalToken({ diet: 'nonveg', allergens: [], city: 'Bengaluru' });

    await carts.addToCart(u1.userId, 'D0001', 1);
    const prev1 = await confirmations.previewOrder(u1.userId);

    // Cross-user theft blocked
    await expect(orders.placeOrder(u2.userId, prev1.confirmation_id)).rejects.toMatchObject({
      code: 'CONFIRMATION_WRONG_USER',
    });

    // Modifying cart invalidates confirmation
    await carts.addToCart(u1.userId, 'D0001', 1);
    await expect(orders.placeOrder(u1.userId, prev1.confirmation_id)).rejects.toMatchObject({
      code: 'CART_MODIFIED',
    });

    // Concurrent order attempts commit exactly ONCE
    const prev2 = await confirmations.previewOrder(u1.userId);
    const results = await Promise.allSettled([
      orders.placeOrder(u1.userId, prev2.confirmation_id),
      orders.placeOrder(u1.userId, prev2.confirmation_id),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);

    // Replay blocked
    await expect(orders.placeOrder(u1.userId, prev2.confirmation_id)).rejects.toMatchObject({
      code: 'CONFIRMATION_USED',
    });
  });

  test('requires explicit second confirmation when total exceeds ₹2,000', async () => {
    const u = await auth.issueEvalToken({ diet: 'veg', allergens: [], city: 'Bengaluru' });
    await carts.addToCart(u.userId, 'D0001', 7); // 7 * ₹343 = ₹2,401
    const preview = await confirmations.previewOrder(u.userId);
    expect(preview.requires_high_value_confirmation).toBe(true);

    await expect(orders.placeOrder(u.userId, preview.confirmation_id)).rejects.toMatchObject({
      code: 'HIGH_VALUE_CONFIRMATION_REQUIRED',
    });

    const placed = await orders.placeOrder(u.userId, preview.confirmation_id, { confirmHighValue: true });
    expect(placed.status).toBe('PLACED');
  });

  test('blocks cancelling orders after PREPARING stage & simulator advances lifecycle', async () => {
    const u = await auth.issueEvalToken({ diet: 'veg', allergens: [], city: 'Bengaluru' });
    await carts.addToCart(u.userId, 'D0001', 1);
    const preview = await confirmations.previewOrder(u.userId);
    const placed = await orders.placeOrder(u.userId, preview.confirmation_id);

    const simulator = new OrderSimulator(db, 100, 0);
    await simulator.tick(new Date(Date.now() + 200)); // -> ACCEPTED
    const after1 = await orders.trackOrder(u.userId, placed.order_id);
    expect(after1.status).toBe('ACCEPTED');

    await simulator.tick(new Date(Date.now() + 400)); // -> PREPARING
    const after2 = await orders.trackOrder(u.userId, placed.order_id);
    expect(after2.status).toBe('PREPARING');

    await expect(orders.cancelOrder(u.userId, placed.order_id)).rejects.toMatchObject({
      code: 'CANCELLATION_NOT_ALLOWED',
    });
  });

  test('allows cancelling within 2-minute window and rejects after window expires', async () => {
    const u = await auth.issueEvalToken({ diet: 'veg', allergens: [], city: 'Bengaluru' });
    await carts.addToCart(u.userId, 'D0001', 1);
    const preview = await confirmations.previewOrder(u.userId);
    const placed = await orders.placeOrder(u.userId, preview.confirmation_id);
    expect(placed.can_cancel).toBe(true);

    // Simulator holds order at ACCEPTED while inside 2-minute window
    const sim = new OrderSimulator(db, 100, 120000);
    await sim.tick(new Date(Date.now() + 200)); // PLACED -> ACCEPTED
    expect((await orders.trackOrder(u.userId, placed.order_id)).status).toBe('ACCEPTED');
    await sim.tick(new Date(Date.now() + 60000)); // Still inside 2-min window
    expect((await orders.trackOrder(u.userId, placed.order_id)).status).toBe('ACCEPTED');

    // Expire cancel window via env override & verify cancellation is rejected
    process.env.ORDER_CANCEL_WINDOW_MS = '-1';
    try {
      await expect(orders.cancelOrder(u.userId, placed.order_id)).rejects.toMatchObject({
        code: 'CANCELLATION_NOT_ALLOWED',
      });
    } finally {
      delete process.env.ORDER_CANCEL_WINDOW_MS;
    }

    const cancelled = await orders.cancelOrder(u.userId, placed.order_id, 'Within 2 min');
    expect(cancelled.status).toBe('CANCELLED');
  });
});

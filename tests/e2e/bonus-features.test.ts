import { GenieAgentService } from '@twiggy/agent';
import {
  AuthService,
  CartService,
  ConfirmationService,
  eventBus,
  getTimeAndWeatherContext,
  GroupOrderService,
  OrderService,
  OrderSimulator,
} from '@twiggy/commerce';
import { createInMemoryPrisma } from '../helpers/in-memory-prisma';

describe('Bonus Features Verification (+30 Marks)', () => {
  const db = createInMemoryPrisma(true);
  const auth = new AuthService(db);
  const carts = new CartService(db);
  const confirmations = new ConfirmationService(db);
  const orders = new OrderService(db);
  const groups = new GroupOrderService(db);
  const agent = new GenieAgentService(db);

  test('Hinglish ordering & tracking preserves all safety constraints', async () => {
    const u = await auth.issueEvalToken({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru' });
    const turn = await agent.runTurn({
      userId: u.userId,
      email: 'hinglish@twiggy.local',
      isEvalUser: true,
      message: 'Bhai ₹300 ke andar kuch spicy veg suggest karo',
    });
    expect(turn.traces.length).toBeGreaterThan(0);
    for (const d of turn.dishes) {
      expect(d.veg_type).toBe('veg');
      expect(d.allergens).not.toContain('peanut');
    }
  });

  test('Preference memory loads real past order and never fabricates history', async () => {
    const u = await auth.issueEvalToken({ diet: 'veg', allergens: [], city: 'Bengaluru' });
    const emptyUsual = await orders.getUsualOrder(u.userId);
    expect(emptyUsual).toBeNull();

    await carts.addToCart(u.userId, 'D0001', 1);
    const prev = await confirmations.previewOrder(u.userId);
    const placed = await orders.placeOrder(u.userId, prev.confirmation_id);

    const usualTurn = await agent.runTurn({
      userId: u.userId,
      email: 'mem@twiggy.local',
      isEvalUser: true,
      message: 'Order my usual meal',
    });
    expect(usualTurn.preview).not.toBeNull();
    expect(usualTurn.reply).toContain(placed.restaurant.name);
  });

  test('Group ordering enforces per-participant dietary and allergen rules', async () => {
    const host = await auth.issueEvalToken({ diet: 'nonveg', allergens: [], city: 'Bengaluru' });
    const vegFriend = await auth.issueEvalToken({ diet: 'veg', allergens: [], city: 'Bengaluru' });

    const group = await groups.createGroupOrder(host.userId, 'R001', 'Team Lunch');
    await groups.addItem(group.share_code, host.userId, 'D0002', 1); // Chettinad Chicken (ok for nonveg)
    await expect(groups.addItem(group.share_code, vegFriend.userId, 'D0002', 1)).rejects.toMatchObject({
      code: 'DIETARY_VIOLATION',
    });
    const afterVeg = await groups.addItem(group.share_code, vegFriend.userId, 'D0001', 1); // Mysore Masala Dosa
    expect(afterVeg.items).toHaveLength(2);
  });

  test('Live order status simulator emits SSE domain events on stage transitions', async () => {
    const u = await auth.issueEvalToken({ diet: 'veg', allergens: [], city: 'Bengaluru' });
    await carts.addToCart(u.userId, 'D0001', 1);
    const prev = await confirmations.previewOrder(u.userId);
    const placed = await orders.placeOrder(u.userId, prev.confirmation_id);

    const seenStatuses: string[] = [];
    const unsubscribe = eventBus.subscribeUser(u.userId, (ev) => {
      if (ev.type === 'order_status') {
        seenStatuses.push((ev.payload.order as { status: string }).status);
      }
    });

    const simulator = new OrderSimulator(db, 100);
    await simulator.tick(new Date(Date.now() + 250));
    unsubscribe();

    expect(seenStatuses).toContain('ACCEPTED');
    const tracked = await orders.trackOrder(u.userId, placed.order_id);
    expect(tracked.status).toBe('ACCEPTED');
  });

  test('Time- and weather-based suggestion context returns valid meal window and cuisines', async () => {
    const ctx = await getTimeAndWeatherContext('Bengaluru');
    expect(ctx.city).toBe('Bengaluru');
    expect(ctx.suggested_cuisines.length).toBeGreaterThan(0);
    expect(['breakfast', 'lunch', 'evening_snacks', 'dinner', 'late_night']).toContain(ctx.meal_window);
  });
});

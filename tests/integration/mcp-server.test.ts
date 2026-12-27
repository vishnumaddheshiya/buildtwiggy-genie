import request from 'supertest';
import { createApp } from '../../services/api/src/app';
import { createInMemoryPrisma } from '../helpers/in-memory-prisma';

async function mcpCall(app: any, token: string, method: string, params: Record<string, unknown> = {}) {
  const res = await request(app)
    .post('/mcp')
    .set('Authorization', `Bearer ${token}`)
    .set('Accept', 'application/json, text/event-stream')
    .set('Content-Type', 'application/json')
    .send({ jsonrpc: '2.0', id: 1, method, params });
  return res;
}

function parseMcpBody(res: request.Response): any {
  const text = res.text;
  if (res.headers['content-type']?.includes('text/event-stream')) {
    const dataLine = text.split('\n').find((l) => l.startsWith('data:'));
    return dataLine ? JSON.parse(dataLine.slice(5).trim()) : null;
  }
  return res.body;
}

describe('Official MCP Streamable HTTP Server (/mcp)', () => {
  const db = createInMemoryPrisma(true);
  const app = createApp(db);

  test('rejects unauthenticated requests to /mcp with 401', async () => {
    const res = await request(app)
      .post('/mcp')
      .set('Accept', 'application/json, text/event-stream')
      .send({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    expect(res.status).toBe(401);
  });

  test('exposes EXACTLY the 8 required MCP tools', async () => {
    const { body } = await request(app)
      .post('/api/eval/token')
      .send({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru' });
    const res = await mcpCall(app, body.token, 'tools/list');
    expect(res.status).toBe(200);
    const parsed = parseMcpBody(res);
    const names = parsed.result.tools.map((t: any) => t.name).sort();
    expect(names).toEqual([
      'add_to_cart',
      'cancel_order',
      'get_menu',
      'place_order',
      'preview_order',
      'search_restaurants',
      'track_order',
      'view_cart',
    ]);
  });

  test('runs complete external MCP ordering lifecycle end-to-end', async () => {
    const { body: auth } = await request(app)
      .post('/api/eval/token')
      .send({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 1000 });
    const token = auth.token;

    // 1. search_restaurants
    const search = parseMcpBody(
      await mcpCall(app, token, 'tools/call', { name: 'search_restaurants', arguments: { city: 'Bengaluru', only_open: true } })
    );
    const searchData = JSON.parse(search.result.content[0].text);
    expect(searchData.restaurants.length).toBeGreaterThan(0);

    // 2. get_menu on R001
    const menu = parseMcpBody(
      await mcpCall(app, token, 'tools/call', { name: 'get_menu', arguments: { restaurant_id: 'R001', only_compatible: true } })
    );
    const menuData = JSON.parse(menu.result.content[0].text);
    expect(menuData.restaurant.id).toBe('R001');
    expect(menuData.dishes.length).toBeGreaterThan(0);
    const safeDishId = menuData.dishes[0].id;

    // 3. add_to_cart
    const add = parseMcpBody(
      await mcpCall(app, token, 'tools/call', { name: 'add_to_cart', arguments: { dish_id: safeDishId, quantity: 1 } })
    );
    expect(add.result.isError).toBeFalsy();

    // 4. view_cart
    const cart = parseMcpBody(
      await mcpCall(app, token, 'tools/call', { name: 'view_cart', arguments: {} })
    );
    const cartData = JSON.parse(cart.result.content[0].text);
    expect(cartData.item_count).toBe(1);

    // 5. preview_order
    const preview = parseMcpBody(
      await mcpCall(app, token, 'tools/call', { name: 'preview_order', arguments: {} })
    );
    const previewData = JSON.parse(preview.result.content[0].text);
    expect(previewData.confirmation_id).toMatch(/^cfm_/);

    // 6. place_order
    const placed = parseMcpBody(
      await mcpCall(app, token, 'tools/call', {
        name: 'place_order',
        arguments: { confirmation_id: previewData.confirmation_id },
      })
    );
    const orderData = JSON.parse(placed.result.content[0].text);
    expect(orderData.status).toBe('PLACED');

    // 7. track_order
    const tracked = parseMcpBody(
      await mcpCall(app, token, 'tools/call', {
        name: 'track_order',
        arguments: { order_id: orderData.order_id },
      })
    );
    expect(JSON.parse(tracked.result.content[0].text).status).toBe('PLACED');

    // 8. cancel_order
    const cancelled = parseMcpBody(
      await mcpCall(app, token, 'tools/call', {
        name: 'cancel_order',
        arguments: { order_id: orderData.order_id, reason: 'Changed mind' },
      })
    );
    expect(JSON.parse(cancelled.result.content[0].text).status).toBe('CANCELLED');
  });
});

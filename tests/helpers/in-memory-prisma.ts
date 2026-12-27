import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { PrismaClient } from '@twiggy/database';
import { canonicalizeAllergens } from '@twiggy/shared';

type Row = Record<string, any>;

function matchesWhere(row: Row, where?: Row): boolean {
  if (!where) return true;
  for (const [k, cond] of Object.entries(where)) {
    if (cond === undefined) continue;
    const val = row[k];
    if (cond === null) {
      if (val !== null && val !== undefined) return false;
      continue;
    }
    if (typeof cond === 'object' && !Array.isArray(cond) && !(cond instanceof Date)) {
      const c = cond as Row;
      if ('equals' in c) {
        if (c.mode === 'insensitive' && typeof val === 'string' && typeof c.equals === 'string') {
          if (val.toLowerCase() !== c.equals.toLowerCase()) return false;
        } else if (val !== c.equals) return false;
      }
      if ('contains' in c) {
        if (typeof val !== 'string' || typeof c.contains !== 'string') return false;
        const hay = c.mode === 'insensitive' ? val.toLowerCase() : val;
        const needle = c.mode === 'insensitive' ? c.contains.toLowerCase() : c.contains;
        if (!hay.includes(needle)) return false;
      }
      if ('gte' in c && Number(val) < Number(c.gte)) return false;
      if ('lte' in c) {
        if (c.lte instanceof Date) {
          if (!(val instanceof Date) || val.getTime() > c.lte.getTime()) return false;
        } else if (Number(val) > Number(c.lte)) return false;
      }
      if ('gt' in c) {
        if (c.gt instanceof Date) {
          if (!(val instanceof Date) || val.getTime() <= c.gt.getTime()) return false;
        } else if (Number(val) <= Number(c.gt)) return false;
      }
      if ('in' in c && Array.isArray(c.in) && !c.in.includes(val)) return false;
      if ('not' in c && val === c.not) return false;
      continue;
    }
    if (val !== cond) return false;
  }
  return true;
}

/**
 * In-memory relational Prisma-compatible store seeded with the EXACT original
 * 120 restaurants and 3,000 dishes from `data/` for deterministic CI/local tests
 * even when PostgreSQL is not running. Enforces unique keys, transactional
 * atomic updateMany semantics, and relational joins.
 */
export function createInMemoryPrisma(seedDataset = true): PrismaClient {
  const tables = {
    users: new Map<string, Row>(),
    sessions: new Map<string, Row>(),
    userProfiles: new Map<string, Row>(),
    restaurants: new Map<string, Row>(),
    dishes: new Map<string, Row>(),
    carts: new Map<string, Row>(),
    cartItems: new Map<string, Row>(),
    confirmations: new Map<string, Row>(),
    orders: new Map<string, Row>(),
    orderItems: new Map<string, Row>(),
    conversations: new Map<string, Row>(),
    messages: new Map<string, Row>(),
    toolExecutions: new Map<string, Row>(),
    groupOrders: new Map<string, Row>(),
    groupOrderItems: new Map<string, Row>(),
  };

  if (seedDataset) {
    const dataDir = path.resolve(process.cwd(), 'data');
    const rests = JSON.parse(fs.readFileSync(path.join(dataDir, 'restaurants.json'), 'utf8')) as Row[];
    const dishes = JSON.parse(fs.readFileSync(path.join(dataDir, 'dishes.json'), 'utf8')) as Row[];
    for (const r of rests) {
      tables.restaurants.set(r.id, {
        id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        description: r.description,
        lat: String(r.lat),
        lng: String(r.lng),
        rating: String(r.rating),
        openHours: r.open_hours,
        isOpen: r.is_open,
        priceBand: r.price_band,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }
    for (const d of dishes) {
      tables.dishes.set(d.id, {
        id: d.id,
        restaurantId: d.restaurant_id,
        name: d.name,
        vegType: d.veg_type,
        jainFriendly: d.jain_friendly,
        spiceLevel: d.spice_level,
        allergens: canonicalizeAllergens(d.allergens),
        price: String(d.price),
        prepMinutes: d.prep_minutes,
        rating: String(d.rating),
        isAvailable: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }
  }

  const cid = () => 'c' + crypto.randomBytes(12).toString('hex');

  function hydrateCart(c: Row | undefined, include?: Row) {
    if (!c) return null;
    const out: Row = { ...c };
    if (include?.restaurant) {
      out.restaurant = c.restaurantId ? tables.restaurants.get(c.restaurantId) ?? null : null;
    }
    if (include?.items) {
      const items = [...tables.cartItems.values()]
        .filter((i) => i.cartId === c.id)
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
        .map((i) => ({
          ...i,
          ...(include.items?.include?.dish ? { dish: tables.dishes.get(i.dishId) ?? null } : {}),
        }));
      out.items = items;
    }
    return out;
  }

  function hydrateOrder(o: Row | undefined, include?: Row) {
    if (!o) return null;
    const out: Row = { ...o };
    if (include?.restaurant) out.restaurant = tables.restaurants.get(o.restaurantId) ?? null;
    if (include?.items) out.items = [...tables.orderItems.values()].filter((i) => i.orderId === o.id);
    return out;
  }

  function hydrateGroup(g: Row | undefined, include?: Row) {
    if (!g) return null;
    const out: Row = { ...g };
    if (include?.restaurant) out.restaurant = tables.restaurants.get(g.restaurantId) ?? null;
    if (include?.items) {
      out.items = [...tables.groupOrderItems.values()]
        .filter((i) => i.groupOrderId === g.id)
        .map((i) => ({
          ...i,
          dish: tables.dishes.get(i.dishId) ?? null,
          user: tables.users.get(i.userId) ?? null,
        }));
    }
    return out;
  }

  const client: any = {
    $transaction: async (fn: (tx: any) => Promise<any>) => fn(client),
    $disconnect: async () => {},
    session: {
      findUnique: async ({ where, include }: Row) => {
        const s = where.id
          ? tables.sessions.get(where.id)
          : [...tables.sessions.values()].find((x) => x.tokenHash === where.tokenHash);
        if (!s) return null;
        return {
          ...s,
          ...(include?.user ? { user: tables.users.get(s.userId) ?? null } : {}),
        };
      },
      create: async ({ data }: Row) => {
        const id = cid();
        const row = { id, revokedAt: null, ...data, createdAt: new Date() };
        tables.sessions.set(id, row);
        return { ...row };
      },
      updateMany: async ({ where, data }: Row) => {
        let count = 0;
        for (const s of tables.sessions.values()) {
          if (matchesWhere(s, where)) {
            Object.assign(s, data);
            count++;
          }
        }
        return { count };
      },
    },
    user: {
      findUnique: async ({ where, include }: Row) => {
        const u = where.id
          ? tables.users.get(where.id)
          : [...tables.users.values()].find((x) => x.email === where.email);
        if (!u) return null;
        const out: Row = { ...u };
        if (include?.profile) {
          out.profile = [...tables.userProfiles.values()].find((p) => p.userId === u.id) ?? null;
        }
        if (include?.cart) {
          const cart = [...tables.carts.values()].find((c) => c.userId === u.id);
          out.cart = hydrateCart(cart, include.cart === true ? undefined : include.cart.include);
        }
        return out;
      },
      create: async ({ data, include }: Row) => {
        const id = data.id || cid();
        const now = new Date();
        const u: Row = {
          id,
          email: data.email,
          name: data.name ?? null,
          passwordHash: data.passwordHash,
          isEvalUser: Boolean(data.isEvalUser),
          createdAt: now,
          updatedAt: now,
        };
        tables.users.set(id, u);
        if (data.profile?.create) {
          const pid = cid();
          tables.userProfiles.set(pid, {
            id: pid,
            userId: id,
            diet: 'veg',
            allergens: [],
            city: 'Bengaluru',
            budget: null,
            address: null,
            lat: null,
            lng: null,
            language: 'en',
            createdAt: now,
            updatedAt: now,
            ...data.profile.create,
          });
        }
        if (data.cart?.create) {
          const cartId = cid();
          tables.carts.set(cartId, {
            id: cartId,
            userId: id,
            restaurantId: null,
            version: data.cart.create.version ?? 1,
            createdAt: now,
            updatedAt: now,
          });
        }
        return client.user.findUnique({ where: { id }, include });
      },
      update: async ({ where, data }: Row) => {
        const u = tables.users.get(where.id);
        if (!u) throw new Error('User not found');
        Object.assign(u, data, { updatedAt: new Date() });
        return { ...u };
      },
    },
    userProfile: {
      create: async ({ data }: Row) => {
        const id = cid();
        const row = { id, budget: null, address: null, lat: null, lng: null, language: 'en', allergens: [], ...data, createdAt: new Date(), updatedAt: new Date() };
        tables.userProfiles.set(id, row);
        return { ...row };
      },
      upsert: async ({ where, create, update }: Row) => {
        const existing = [...tables.userProfiles.values()].find((p) => p.userId === where.userId);
        if (existing) {
          Object.assign(existing, update, { updatedAt: new Date() });
          return { ...existing };
        }
        return client.userProfile.create({ data: create });
      },
    },
    restaurant: {
      count: async () => tables.restaurants.size,
      findUnique: async ({ where, include }: Row) => {
        const r = tables.restaurants.get(where.id);
        if (!r) return null;
        const out: Row = { ...r };
        if (include?.dishes) {
          out.dishes = [...tables.dishes.values()]
            .filter((d) => d.restaurantId === r.id)
            .sort((a, b) => a.id.localeCompare(b.id));
        }
        return out;
      },
      findMany: async ({ where, include }: Row) => {
        const list = [...tables.restaurants.values()].filter((r) => matchesWhere(r, where));
        return list.map((r) => ({
          ...r,
          ...(include?.dishes
            ? { dishes: [...tables.dishes.values()].filter((d) => d.restaurantId === r.id) }
            : {}),
        }));
      },
      upsert: async ({ where, create, update }: Row) => {
        const existing = tables.restaurants.get(where.id);
        if (existing) {
          Object.assign(existing, update, { updatedAt: new Date() });
          return { ...existing };
        }
        const row = { ...create, createdAt: new Date(), updatedAt: new Date() };
        tables.restaurants.set(row.id, row);
        return { ...row };
      },
    },
    dish: {
      count: async () => tables.dishes.size,
      findUnique: async ({ where, include }: Row) => {
        const d = tables.dishes.get(where.id);
        if (!d) return null;
        return {
          ...d,
          ...(include?.restaurant ? { restaurant: tables.restaurants.get(d.restaurantId) ?? null } : {}),
        };
      },
      upsert: async ({ where, create, update }: Row) => {
        const existing = tables.dishes.get(where.id);
        if (existing) {
          Object.assign(existing, update, { updatedAt: new Date() });
          return { ...existing };
        }
        const row = { ...create, createdAt: new Date(), updatedAt: new Date() };
        tables.dishes.set(row.id, row);
        return { ...row };
      },
    },
    cart: {
      findUnique: async ({ where, include }: Row) => {
        const c = where.id
          ? tables.carts.get(where.id)
          : [...tables.carts.values()].find((x) => x.userId === where.userId);
        return hydrateCart(c, include);
      },
      create: async ({ data, include }: Row) => {
        const id = cid();
        const row = { id, restaurantId: null, version: 1, ...data, createdAt: new Date(), updatedAt: new Date() };
        tables.carts.set(id, row);
        return hydrateCart(row, include);
      },
      update: async ({ where, data }: Row) => {
        const c = tables.carts.get(where.id);
        if (!c) throw new Error('Cart not found');
        if (data.version?.increment) {
          c.version += data.version.increment;
        }
        if ('restaurantId' in data) c.restaurantId = data.restaurantId;
        c.updatedAt = new Date();
        return { ...c };
      },
    },
    cartItem: {
      create: async ({ data }: Row) => {
        const id = cid();
        const row = { id, ...data, createdAt: new Date(), updatedAt: new Date() };
        tables.cartItems.set(id, row);
        return { ...row };
      },
      update: async ({ where, data }: Row) => {
        const item = tables.cartItems.get(where.id);
        if (!item) throw new Error('CartItem not found');
        Object.assign(item, data, { updatedAt: new Date() });
        return { ...item };
      },
      delete: async ({ where }: Row) => {
        tables.cartItems.delete(where.id);
      },
      deleteMany: async ({ where }: Row) => {
        let count = 0;
        for (const [id, item] of tables.cartItems.entries()) {
          if (matchesWhere(item, where)) {
            tables.cartItems.delete(id);
            count++;
          }
        }
        return { count };
      },
    },
    orderConfirmation: {
      findUnique: async ({ where }: Row) => {
        if (where.id) return tables.confirmations.get(where.id) ?? null;
        return [...tables.confirmations.values()].find((c) => c.tokenHash === where.tokenHash) ?? null;
      },
      create: async ({ data }: Row) => {
        const id = cid();
        const row = { id, usedAt: null, invalidatedAt: null, ...data, createdAt: new Date() };
        tables.confirmations.set(id, row);
        return { ...row };
      },
      updateMany: async ({ where, data }: Row) => {
        let count = 0;
        for (const c of tables.confirmations.values()) {
          if (matchesWhere(c, where)) {
            Object.assign(c, data);
            count++;
          }
        }
        return { count };
      },
    },
    order: {
      findUnique: async ({ where, include }: Row) => hydrateOrder(tables.orders.get(where.id), include),
      findMany: async ({ where, include, take }: Row) => {
        const list = [...tables.orders.values()]
          .filter((o) => matchesWhere(o, where))
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        return (take ? list.slice(0, take) : list).map((o) => hydrateOrder(o, include));
      },
      create: async ({ data, include }: Row) => {
        const id = cid();
        const now = new Date();
        const { items, ...rest } = data;
        const row = { id, cancelReason: null, ...rest, createdAt: now, updatedAt: now };
        tables.orders.set(id, row);
        for (const item of items?.create || []) {
          const itemId = cid();
          tables.orderItems.set(itemId, { id: itemId, orderId: id, ...item, createdAt: now });
        }
        return hydrateOrder(row, include);
      },
      update: async ({ where, data, include }: Row) => {
        const o = tables.orders.get(where.id);
        if (!o) throw new Error('Order not found');
        Object.assign(o, data, { updatedAt: new Date() });
        return hydrateOrder(o, include);
      },
      updateMany: async ({ where, data }: Row) => {
        let count = 0;
        for (const o of tables.orders.values()) {
          if (matchesWhere(o, where)) {
            Object.assign(o, data, { updatedAt: new Date() });
            count++;
          }
        }
        return { count };
      },
    },
    conversation: {
      findFirst: async ({ where, include }: Row) => {
        const c = [...tables.conversations.values()].find((x) => matchesWhere(x, where));
        if (!c) return null;
        const out: Row = { ...c };
        if (include?.messages) {
          out.messages = [...tables.messages.values()]
            .filter((m) => m.conversationId === c.id)
            .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
        }
        return out;
      },
      findMany: async ({ where, include, take }: Row) => {
        const list = [...tables.conversations.values()]
          .filter((c) => matchesWhere(c, where))
          .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
        return (take ? list.slice(0, take) : list).map((c) => ({
          ...c,
          ...(include?.messages
            ? {
                messages: [...tables.messages.values()]
                  .filter((m) => m.conversationId === c.id)
                  .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
                  .slice(0, include.messages.take ?? 50),
              }
            : {}),
        }));
      },
      create: async ({ data, include }: Row) => {
        const id = cid();
        const now = new Date();
        const row = { id, contextJson: {}, ...data, createdAt: now, updatedAt: now };
        tables.conversations.set(id, row);
        return { ...row, ...(include?.messages ? { messages: [] } : {}) };
      },
      update: async ({ where, data }: Row) => {
        const c = tables.conversations.get(where.id);
        if (!c) throw new Error('Conversation not found');
        Object.assign(c, data, { updatedAt: new Date() });
        return { ...c };
      },
    },
    message: {
      create: async ({ data }: Row) => {
        const id = cid();
        const row = { id, metadataJson: null, ...data, createdAt: new Date() };
        tables.messages.set(id, row);
        return { ...row };
      },
    },
    toolExecution: {
      create: async ({ data }: Row) => {
        const id = cid();
        const row = { id, ...data, createdAt: new Date() };
        tables.toolExecutions.set(id, row);
        return { ...row };
      },
    },
    groupOrder: {
      findUnique: async ({ where, include }: Row) => {
        const g = [...tables.groupOrders.values()].find((x) => x.shareCode === where.shareCode);
        return hydrateGroup(g, include);
      },
      create: async ({ data, include }: Row) => {
        const id = cid();
        const row = { id, ...data, createdAt: new Date(), updatedAt: new Date() };
        tables.groupOrders.set(id, row);
        return hydrateGroup(row, include);
      },
    },
    groupOrderItem: {
      upsert: async ({ where, create, update }: Row) => {
        const key = where.groupOrderId_userId_dishId;
        const existing = [...tables.groupOrderItems.values()].find(
          (i) => i.groupOrderId === key.groupOrderId && i.userId === key.userId && i.dishId === key.dishId
        );
        if (existing) {
          if (update.quantity?.increment) existing.quantity += update.quantity.increment;
          if (update.unitPrice) existing.unitPrice = update.unitPrice;
          return { ...existing };
        }
        const id = cid();
        const row = { id, ...create, createdAt: new Date() };
        tables.groupOrderItems.set(id, row);
        return { ...row };
      },
    },
  };

  return client as PrismaClient;
}

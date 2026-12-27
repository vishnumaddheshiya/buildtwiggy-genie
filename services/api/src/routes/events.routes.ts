import { Router } from 'express';
import { AuthService, eventBus } from '@twiggy/commerce';
import { requireAuth } from '../middleware/auth.js';

export function createEventsRoutes(authService: AuthService): Router {
  const router = Router();
  const auth = requireAuth(authService, true);

  router.get('/', auth, (req, res) => {
    const userId = req.auth!.userId;

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, timestamp: new Date().toISOString() })}\n\n`);

    const unsubscribe = eventBus.subscribeUser(userId, (event) => {
      if (!res.writableEnded) {
        res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
      }
    });

    const keepAlive = setInterval(() => {
      if (!res.writableEnded) {
        res.write(': keepalive\n\n');
      }
    }, 25000);
    keepAlive.unref?.();

    req.on('close', () => {
      clearInterval(keepAlive);
      unsubscribe();
    });
  });

  return router;
}

import express, { Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { GenieAgentService } from '@twiggy/agent';
import {
  AuthService,
  CartService,
  ConfirmationService,
  GroupOrderService,
  OrderService,
  RestaurantService,
} from '@twiggy/commerce';
import { PrismaClient } from '@twiggy/database';
import { createMcpRouter, MCP_TOOL_NAMES } from '@twiggy/mcp';
import { errorHandler } from './middleware/error.js';
import { createAuthRoutes } from './routes/auth.routes.js';
import { createCartRoutes } from './routes/cart.routes.js';
import { createChatRoutes } from './routes/chat.routes.js';
import { createEvalRoutes } from './routes/eval.routes.js';
import { createEventsRoutes } from './routes/events.routes.js';
import { createGroupOrderRoutes } from './routes/group-order.routes.js';
import { createOrderRoutes } from './routes/order.routes.js';
import { createProfileRoutes } from './routes/profile.routes.js';
import { createRestaurantRoutes } from './routes/restaurant.routes.js';

export function createApp(db: PrismaClient): Express {
  const app = express();

  const authService = new AuthService(db);
  const restaurantService = new RestaurantService(db);
  const cartService = new CartService(db);
  const confirmationService = new ConfirmationService(db);
  const orderService = new OrderService(db);
  const groupOrderService = new GroupOrderService(db);
  const agentService = new GenieAgentService(db);

  app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
  app.use(
    cors({
      origin: true,
      credentials: true,
      allowedHeaders: ['Content-Type', 'Authorization', 'Mcp-Session-Id', 'Last-Event-ID'],
      exposedHeaders: ['Mcp-Session-Id'],
    })
  );
  app.use(express.json({ limit: '2mb' }));

  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'buildtwiggy-genie-api',
      mcp_endpoint: '/mcp',
      mcp_tools: MCP_TOOL_NAMES,
      llm_provider: process.env.LLM_PROVIDER || 'gemini',
      llm_configured: Boolean(
        process.env.GEMINI_API_KEY || process.env.GROQ_API_KEY || process.env.OPENROUTER_API_KEY
      ),
      timestamp: new Date().toISOString(),
    });
  });

  // Official MCP Streamable HTTP endpoint (authenticated via Bearer JWT)
  app.use('/mcp', createMcpRouter(db));

  // REST Commerce & Auth APIs
  app.use('/api/auth', createAuthRoutes(authService));
  app.use('/api/profile', createProfileRoutes(authService));
  app.use('/api/eval', createEvalRoutes(authService));
  app.use('/api', createRestaurantRoutes(restaurantService, authService));
  app.use('/api/cart', createCartRoutes(cartService, authService));
  app.use('/api/orders', createOrderRoutes(orderService, confirmationService, authService));
  app.use('/api/group-orders', createGroupOrderRoutes(groupOrderService, authService));
  app.use('/api/events', createEventsRoutes(authService));
  app.use('/api', createChatRoutes(agentService, authService));

  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found.' } });
  });

  app.use(errorHandler);
  return app;
}

import { Router, Request, Response } from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { CommerceError } from '@twiggy/commerce';
import { PrismaClient } from '@twiggy/database';
import { authenticateMcpRequest } from './auth.js';
import { createTwiggyMcpServer } from './server.js';
import { createMcpServices } from './tools/index.js';

/**
 * Express router serving the official MCP Streamable HTTP transport at `/mcp`.
 * Uses stateless per-request transport bound strictly to the authenticated user JWT
 * to guarantee zero cross-user session leakage across concurrent MCP clients.
 */
export function createMcpRouter(db: PrismaClient): Router {
  const router = Router();
  const services = createMcpServices(db);

  router.post('/', async (req: Request, res: Response) => {
    let auth;
    try {
      auth = await authenticateMcpRequest(req, services.authService);
    } catch (err) {
      const status = err instanceof CommerceError ? err.statusCode : 401;
      res.status(status).json({
        jsonrpc: '2.0',
        error: {
          code: -32001,
          message: err instanceof Error ? err.message : 'Unauthorized',
        },
        id: (req.body as { id?: unknown })?.id ?? null,
      });
      return;
    }

    const server = createTwiggyMcpServer(services, auth, { source: 'mcp' });
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });

    res.on('close', () => {
      void transport.close();
      void server.close();
    });

    try {
      await server.connect(transport);
      await transport.handleRequest(
        req as unknown as Parameters<typeof transport.handleRequest>[0],
        res,
        req.body
      );
    } catch (err) {
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: {
            code: -32603,
            message: err instanceof Error ? err.message : 'Internal MCP transport error',
          },
          id: null,
        });
      }
    }
  });

  router.get('/', (_req: Request, res: Response) => {
    res.status(405).json({
      jsonrpc: '2.0',
      error: {
        code: -32000,
        message: 'Stateless MCP Streamable HTTP server: use POST /mcp with Authorization: Bearer <token>.',
      },
      id: null,
    });
  });

  router.delete('/', (_req: Request, res: Response) => {
    res.status(200).json({ ok: true });
  });

  return router;
}

import {
  AuthService,
  CartService,
  CommerceError,
  ConfirmationService,
  OrderService,
  RestaurantService,
} from '@twiggy/commerce';
import { PrismaClient } from '@twiggy/database';
import { AuthContext, sanitizeForLog } from '@twiggy/shared';

export interface McpToolServices {
  db: PrismaClient;
  authService: AuthService;
  restaurantService: RestaurantService;
  cartService: CartService;
  confirmationService: ConfirmationService;
  orderService: OrderService;
}

export function createMcpServices(db: PrismaClient): McpToolServices {
  return {
    db,
    authService: new AuthService(db),
    restaurantService: new RestaurantService(db),
    cartService: new CartService(db),
    confirmationService: new ConfirmationService(db),
    orderService: new OrderService(db),
  };
}

export interface ToolTextResponse {
  [key: string]: unknown;
  content: { type: 'text'; text: string }[];
  isError?: boolean;
}

export async function executeAuditedTool<T>(
  services: McpToolServices,
  auth: AuthContext,
  toolName: string,
  input: Record<string, unknown>,
  fn: () => Promise<T>,
  options: { conversationId?: string; source?: string } = {}
): Promise<
  | { ok: true; data: T; response: ToolTextResponse; durationMs: number }
  | { ok: false; error: { code: string; message: string; details?: Record<string, unknown> }; response: ToolTextResponse; durationMs: number }
> {
  const startedAt = Date.now();
  const safeInput = sanitizeForLog(input) as Record<string, unknown>;

  try {
    const data = await fn();
    const durationMs = Date.now() - startedAt;

    services.db.toolExecution
      .create({
        data: {
          userId: auth.userId,
          conversationId: options.conversationId ?? null,
          source: options.source ?? 'mcp',
          toolName,
          inputJson: safeInput as object,
          outputJson: sanitizeForLog(data) as object,
          success: true,
          durationMs,
        },
      })
      .catch(() => {});

    return {
      ok: true,
      data,
      durationMs,
      response: {
        content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
      },
    };
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    const isCommerce = err instanceof CommerceError;
    const errorPayload = {
      code: isCommerce ? err.code : 'INTERNAL_ERROR',
      message: isCommerce ? err.message : err instanceof Error ? err.message : 'Unexpected tool error',
      ...(isCommerce && err.details ? { details: err.details } : {}),
    };

    services.db.toolExecution
      .create({
        data: {
          userId: auth.userId,
          conversationId: options.conversationId ?? null,
          source: options.source ?? 'mcp',
          toolName,
          inputJson: safeInput as object,
          outputJson: errorPayload as object,
          success: false,
          errorCode: errorPayload.code,
          durationMs,
        },
      })
      .catch(() => {});

    return {
      ok: false,
      error: errorPayload,
      durationMs,
      response: {
        isError: true,
        content: [{ type: 'text', text: JSON.stringify({ error: errorPayload }, null, 2) }],
      },
    };
  }
}

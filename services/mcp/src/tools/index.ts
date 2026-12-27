import {
  AuthService,
  CartService,
  CommerceError,
  ConfirmationService,
  eventBus,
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

const TOOL_LABELS: Record<string, string> = {
  search_restaurants: 'Searching restaurants',
  get_menu: 'Checking menu & allergens',
  add_to_cart: 'Validating & adding to cart',
  view_cart: 'Inspecting live cart',
  preview_order: 'Preparing order preview',
  place_order: 'Placing confirmed order',
  track_order: 'Tracking order status',
  cancel_order: 'Cancelling order',
};

export async function executeAuditedTool<T>(
  services: McpToolServices,
  auth: AuthContext,
  toolName: string,
  input: Record<string, unknown>,
  fn: () => Promise<T>,
  options: { conversationId?: string; source?: string } = {}
): Promise<{ ok: true; data: T; response: ToolTextResponse; durationMs: number } | { ok: false; error: { code: string; message: string; details?: Record<string, unknown> }; response: ToolTextResponse; durationMs: number }> {
  const startedAt = Date.now();
  const traceId = `tr_${startedAt}_${Math.random().toString(36).slice(2, 8)}`;
  const label = TOOL_LABELS[toolName] || toolName;
  const safeInput = sanitizeForLog(input) as Record<string, unknown>;

  eventBus.emitDomainEvent({
    type: 'tool_trace',
    userId: auth.userId,
    payload: {
      id: traceId,
      toolName,
      label,
      status: 'running',
      input: safeInput,
    },
    timestamp: new Date().toISOString(),
  });

  try {
    const data = await fn();
    const durationMs = Date.now() - startedAt;

    // Best-effort audit persistence (never breaks tool response)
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

    eventBus.emitDomainEvent({
      type: 'tool_trace',
      userId: auth.userId,
      payload: {
        id: traceId,
        toolName,
        label,
        status: 'completed',
        durationMs,
      },
      timestamp: new Date().toISOString(),
    });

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

    eventBus.emitDomainEvent({
      type: 'tool_trace',
      userId: auth.userId,
      payload: {
        id: traceId,
        toolName,
        label,
        status: 'error',
        errorCode: errorPayload.code,
        summary: errorPayload.message,
        durationMs,
      },
      timestamp: new Date().toISOString(),
    });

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

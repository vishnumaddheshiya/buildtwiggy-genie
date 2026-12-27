import { PrismaClient } from '@twiggy/database';
import { ORDER_LIFECYCLE, OrderStatus } from '@twiggy/shared';
import { eventBus } from './event-bus.js';
import { OrderService } from './order.service.js';

export class OrderSimulator {
  private timer: NodeJS.Timeout | null = null;
  private isTicking = false;
  private readonly orderService: OrderService;

  constructor(
    private readonly db: PrismaClient,
    private readonly stageIntervalMs = Number(process.env.ORDER_STAGE_INTERVAL_MS || 15000),
    private readonly cancelWindowMs = Number(process.env.ORDER_CANCEL_WINDOW_MS ?? 120000)
  ) {
    this.orderService = new OrderService(db);
  }

  start(): void {
    if (this.timer) return;
    const pollMs = Math.max(1000, Math.min(5000, Math.floor(this.stageIntervalMs / 2)));
    this.timer = setInterval(() => {
      void this.tick();
    }, pollMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async tick(now = new Date()): Promise<number> {
    if (this.isTicking) return 0;
    this.isTicking = true;
    let advanced = 0;

    try {
      const cutoff = new Date(now.getTime() - this.stageIntervalMs);
      const activeOrders = await this.db.order.findMany({
        where: {
          status: { in: ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY'] },
          statusUpdatedAt: { lte: cutoff },
        },
        take: 100,
      });

      for (const order of activeOrders) {
        const idx = ORDER_LIFECYCLE.indexOf(order.status as OrderStatus);
        if (idx === -1 || idx >= ORDER_LIFECYCLE.length - 1) continue;
        const nextStatus = ORDER_LIFECYCLE[idx + 1];

        // Keep order cancellable (PLACED / ACCEPTED) until the 2-minute cancel window passes
        if (
          order.status === 'ACCEPTED' &&
          now.getTime() < order.createdAt.getTime() + this.cancelWindowMs
        ) {
          continue;
        }

        const result = await this.db.order.updateMany({
          where: { id: order.id, status: order.status },
          data: { status: nextStatus, statusUpdatedAt: now },
        });

        if (result.count === 1) {
          advanced++;
          const full = await this.db.order.findUnique({
            where: { id: order.id },
            include: { restaurant: true, items: true },
          });
          if (full) {
            eventBus.emitDomainEvent({
              type: 'order_status',
              userId: full.userId,
              payload: { order: this.orderService.mapOrder(full) },
              timestamp: now.toISOString(),
            });
          }
        }
      }
    } catch (err) {
      console.error('[OrderSimulator] tick error:', err);
    } finally {
      this.isTicking = false;
    }

    return advanced;
  }
}

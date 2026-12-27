import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, MapPin, PackageCheck, XCircle } from 'lucide-react';
import { OrderData } from '../types';
import { Badge, Button } from './ui/primitives';

const STAGES = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'] as const;
const LABELS: Record<string, string> = {
  PLACED: 'Placed',
  ACCEPTED: 'Accepted',
  PREPARING: 'Preparing',
  OUT_FOR_DELIVERY: 'On the way',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

function formatCountdown(remainingSec: number): string {
  const m = Math.floor(remainingSec / 60);
  const s = remainingSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const OrderTrackingCard: React.FC<{
  order: OrderData;
  onCancel?: (orderId: string) => void;
}> = ({ order, onCancel }) => {
  const isCancelled = order.status === 'CANCELLED';
  const activeIdx = STAGES.indexOf(order.status as (typeof STAGES)[number]);
  const deadlineMs = order.cancel_deadline_at
    ? new Date(order.cancel_deadline_at).getTime()
    : new Date(order.created_at).getTime() + 120000;

  const [remainingSec, setRemainingSec] = useState(() =>
    Math.max(0, Math.ceil((deadlineMs - Date.now()) / 1000))
  );

  useEffect(() => {
    const update = () => {
      setRemainingSec(Math.max(0, Math.ceil((deadlineMs - Date.now()) / 1000)));
    };
    update();
    if (deadlineMs <= Date.now()) return;
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [deadlineMs]);

  const canCancel =
    (order.status === 'PLACED' || order.status === 'ACCEPTED') &&
    remainingSec > 0 &&
    order.can_cancel !== false;

  return (
    <div className="rounded-2xl border border-ink/10 bg-white p-4 shadow-card">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            {isCancelled ? (
              <XCircle className="h-4 w-4 text-rose-600" />
            ) : (
              <PackageCheck className="h-4 w-4 text-brand" />
            )}
            <h4 className="font-display text-sm font-bold text-ink">{order.restaurant.name}</h4>
          </div>
          <p className="mt-0.5 font-mono text-[11px] text-ink-subtle">#{order.order_id.slice(-10)}</p>
        </div>
        <Badge variant={isCancelled ? 'danger' : order.status === 'DELIVERED' ? 'veg' : 'brand'}>
          {LABELS[order.status] || order.status}
        </Badge>
      </div>

      {!isCancelled && (
        <ol className="mt-3.5 grid grid-cols-5 gap-1.5" aria-label="Order progress">
          {STAGES.map((stage, idx) => {
            const done = idx <= activeIdx;
            return (
              <li key={stage} className="flex flex-col items-center gap-1">
                <div
                  className={`h-1.5 w-full rounded-full transition-colors ${
                    done ? 'bg-brand' : 'bg-ink/10'
                  }`}
                />
                <span className={`text-[10px] font-medium ${done ? 'text-ink' : 'text-ink-subtle'}`}>
                  {LABELS[stage]}
                </span>
              </li>
            );
          })}
        </ol>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-ink/5 pt-2.5 text-xs text-ink-muted">
        <span className="inline-flex items-center gap-1">
          <Clock className="h-3.5 w-3.5" /> {order.eta_minutes} min ETA
        </span>
        <span className="inline-flex items-center gap-1">
          <MapPin className="h-3.5 w-3.5" /> {order.delivery_address}
        </span>
        <span className="font-display font-bold text-ink">₹{order.total}</span>
      </div>

      {canCancel && onCancel && (
        <div className="mt-2.5 flex items-center justify-between gap-2">
          <span className="text-[11px] text-ink-subtle">
            Cancel window: <strong className="font-mono text-ink">{formatCountdown(remainingSec)}</strong> left
          </span>
          <Button variant="ghost" size="sm" onClick={() => onCancel(order.order_id)}>
            Cancel order
          </Button>
        </div>
      )}
      {!canCancel && !isCancelled && (order.status === 'PLACED' || order.status === 'ACCEPTED') && (
        <p className="mt-2 text-[11px] text-ink-subtle">Cancellation window (2 min) has ended.</p>
      )}
      {order.status === 'DELIVERED' && (
        <p className="mt-2 flex items-center gap-1 text-xs font-medium text-emerald-700">
          <CheckCircle2 className="h-3.5 w-3.5" /> Delivered! Enjoy your meal.
        </p>
      )}
    </div>
  );
};

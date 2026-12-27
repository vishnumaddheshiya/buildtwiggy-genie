import React, { useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Users,
} from 'lucide-react';
import { CartData, OrderPreview } from '../types';
import { Badge, Button } from './ui/primitives';

export const LiveCart: React.FC<{
  cart: CartData | null;
  preview: OrderPreview | null;
  busy: boolean;
  onUpdateQty: (dishId: string, qty: number) => void;
  onRemove: (dishId: string) => void;
  onClear: () => void;
  onPreview: () => void;
  onConfirmPlace: (confirmationId: string, confirmHighValue: boolean) => void;
  onOpenGroupOrder: () => void;
}> = ({
  cart,
  preview,
  busy,
  onUpdateQty,
  onRemove,
  onClear,
  onPreview,
  onConfirmPlace,
  onOpenGroupOrder,
}) => {
  const [highValueAck, setHighValueAck] = useState(false);

  const isEmpty = !cart || cart.items.length === 0;

  return (
    <aside
      aria-label="Live Cart"
      className="flex h-full flex-col border-l border-ink/10 bg-white"
    >
      <div className="flex items-center justify-between border-b border-ink/10 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-soft text-brand">
            <ShoppingBag className="h-4 w-4" />
          </div>
          <div>
            <h2 className="font-display text-sm font-bold text-ink">Live Cart</h2>
            <p className="text-[11px] text-ink-subtle">
              {isEmpty ? 'No items yet' : `${cart.item_count} item${cart.item_count > 1 ? 's' : ''} • v${cart.version}`}
            </p>
          </div>
        </div>
        {!isEmpty && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onOpenGroupOrder}
              title="Start or join group order"
              className="rounded-lg p-1.5 text-ink-muted hover:bg-ink/5 hover:text-ink"
            >
              <Users className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onClear}
              title="Clear cart"
              className="rounded-lg p-1.5 text-ink-muted hover:bg-rose-50 hover:text-rose-600"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      <div className="scrollbar-thin flex-1 overflow-y-auto px-5 py-4">
        {isEmpty ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-canvas text-ink-subtle">
              <ShoppingBag className="h-5 w-5" />
            </div>
            <p className="text-sm font-semibold text-ink">Your cart is empty</p>
            <p className="mt-1 max-w-[200px] text-xs text-ink-muted">
              Ask Genie to find dishes matching your diet, allergens, budget, and delivery time.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {cart.restaurant && (
              <div className="rounded-xl border border-ink/10 bg-canvas/70 p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-display text-sm font-bold text-ink">{cart.restaurant.name}</p>
                  <Badge variant={cart.restaurant.is_open ? 'veg' : 'danger'}>
                    {cart.restaurant.is_open ? 'Open' : 'Closed'}
                  </Badge>
                </div>
                <p className="mt-0.5 text-[11px] text-ink-muted">
                  {cart.restaurant.cuisine} • {cart.restaurant.city}
                </p>
              </div>
            )}

            {/* Safety Verification Banner */}
            <div
              className={`flex items-start gap-2 rounded-xl border p-2.5 text-xs ${
                cart.dietary_verified && cart.allergens_verified
                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800'
                  : 'border-rose-200 bg-rose-50 text-rose-800'
              }`}
            >
              {cart.dietary_verified && cart.allergens_verified ? (
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              )}
              <div>
                <p className="font-semibold">
                  {cart.dietary_verified && cart.allergens_verified
                    ? 'Diet & Allergens Verified'
                    : 'Safety Violation Detected'}
                </p>
                <p className="mt-0.5 text-[11px] opacity-85">
                  {cart.validation_issues.length > 0
                    ? cart.validation_issues.join(' ')
                    : 'Re-checked server-side before preview and order commit.'}
                </p>
              </div>
            </div>

            {/* Cart Items */}
            <ul className="divide-y divide-ink/5">
              {cart.items.map((item) => (
                <li key={item.dish_id} className="py-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink">{item.name}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <Badge
                          variant={
                            item.jain_friendly ? 'jain' : item.veg_type === 'veg' ? 'veg' : item.veg_type === 'egg' ? 'egg' : 'nonveg'
                          }
                        >
                          {item.jain_friendly ? 'Jain' : item.veg_type}
                        </Badge>
                        <span className="text-[11px] text-ink-subtle">₹{item.unit_price} each</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemove(item.dish_id)}
                      aria-label={`Remove ${item.name}`}
                      className="text-ink-subtle hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="mt-2.5 flex items-center justify-between">
                    <div className="inline-flex items-center rounded-lg border border-ink/15 bg-canvas">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.dish_id, item.quantity - 1)}
                        disabled={busy}
                        aria-label={`Decrease quantity of ${item.name}`}
                        className="p-1.5 text-ink-muted hover:text-ink"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="min-w-[24px] text-center text-xs font-semibold">{item.quantity}</span>
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.dish_id, item.quantity + 1)}
                        disabled={busy}
                        aria-label={`Increase quantity of ${item.name}`}
                        className="p-1.5 text-ink-muted hover:text-ink"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                    <span className="font-display text-sm font-bold text-ink">₹{item.line_total}</span>
                  </div>
                </li>
              ))}
            </ul>

            {/* Price & ETA breakdown */}
            <div className="space-y-1.5 rounded-xl border border-ink/10 bg-canvas/50 p-3 text-xs">
              <div className="flex justify-between text-ink-muted">
                <span>Subtotal</span>
                <span>₹{cart.subtotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-ink-muted">
                <span>Delivery fee</span>
                <span>{cart.delivery_fee === 0 ? 'FREE' : `₹${cart.delivery_fee.toFixed(2)}`}</span>
              </div>
              <div className="flex justify-between text-ink-muted">
                <span>GST (5%)</span>
                <span>₹{cart.tax_amount.toFixed(2)}</span>
              </div>
              <div className="flex justify-between border-t border-ink/10 pt-2 font-display text-sm font-bold text-ink">
                <span>Total payable</span>
                <span aria-live="polite">₹{cart.total.toFixed(2)}</span>
              </div>
              {cart.eta_breakdown && (
                <div className="flex items-center gap-1.5 pt-1 text-[11px] text-ink-muted">
                  <Clock className="h-3 w-3 text-brand" />
                  <span>
                    ETA <strong>{cart.eta_minutes} min</strong> ({cart.eta_breakdown.prep_minutes}m prep +{' '}
                    {cart.eta_breakdown.travel_minutes}m travel)
                  </span>
                </div>
              )}
            </div>

            {/* Active Confirmation Preview */}
            {preview && preview.cart_version === cart.version && (
              <div className="rounded-xl border border-brand/30 bg-brand-soft/60 p-3 text-xs">
                <p className="font-semibold text-brand-deep">Preview Ready — Explicit Confirmation Required</p>
                <p className="mt-1 text-[11px] text-ink-muted">
                  Single-use server confirmation expires at{' '}
                  {new Date(preview.expires_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.
                </p>
                {preview.requires_high_value_confirmation && (
                  <label className="mt-2.5 flex cursor-pointer items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-[11px] text-amber-900">
                    <input
                      type="checkbox"
                      checked={highValueAck}
                      onChange={(e) => setHighValueAck(e.target.checked)}
                      className="mt-0.5 accent-brand"
                    />
                    <span>
                      I explicitly confirm placing this high-value order totaling{' '}
                      <strong>₹{preview.total.toFixed(2)}</strong> (&gt; ₹2,000).
                    </span>
                  </label>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {!isEmpty && (
        <div className="border-t border-ink/10 p-4">
          {preview && preview.cart_version === cart.version ? (
            <Button
              className="w-full"
              disabled={busy || (preview.requires_high_value_confirmation && !highValueAck)}
              onClick={() => {
                onConfirmPlace(preview.confirmation_id, highValueAck);
                setHighValueAck(false);
              }}
            >
              Confirm &amp; Place Order • ₹{preview.total.toFixed(2)}
            </Button>
          ) : (
            <Button className="w-full" variant="secondary" disabled={busy} onClick={onPreview}>
              Preview Order &amp; Generate Confirmation
            </Button>
          )}
        </div>
      )}
    </aside>
  );
};

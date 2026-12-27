import React, { useEffect, useState } from 'react';
import { Copy, Plus, Users, X } from 'lucide-react';
import { api } from '../services/api';
import { Badge, Button } from './ui/primitives';

export const GroupOrderModal: React.FC<{
  restaurantId: string | null;
  restaurantName: string | null;
  initialShareCode?: string | null;
  onClose: () => void;
}> = ({ restaurantId, restaurantName, initialShareCode, onClose }) => {
  const [title, setTitle] = useState('Team Lunch');
  const [shareCode, setShareCode] = useState<string | null>(initialShareCode ?? null);
  const [joinCode, setJoinCode] = useState(initialShareCode ?? '');
  const [groupData, setGroupData] = useState<{
    share_code: string;
    title: string;
    subtotal: number;
    restaurant: { id: string; name: string; city: string };
    items: { id: string; participant: string; dish_name: string; quantity: number; line_total: number }[];
  } | null>(null);
  const [menuDishes, setMenuDishes] = useState<
    { id: string; name: string; price: number; veg_type: string; jain_friendly: boolean; allergens: string[] }[]
  >([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const shareUrl = shareCode ? `${window.location.origin}/?group=${shareCode}` : '';

  const loadGroup = async (code: string) => {
    const clean = code.trim().toUpperCase();
    const data = await api.getGroupOrder(clean);
    setShareCode(data.share_code);
    setGroupData(data);
    const menu = await api.getRestaurantMenu(data.restaurant.id, true);
    setMenuDishes(menu.dishes.slice(0, 8));
  };

  useEffect(() => {
    if (!initialShareCode) return;
    setBusy(true);
    setError(null);
    loadGroup(initialShareCode)
      .catch((err) => setError(err instanceof Error ? err.message : 'Group order not found'))
      .finally(() => setBusy(false));
  }, [initialShareCode]);

  const create = async () => {
    if (!restaurantId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.createGroupOrder(restaurantId, title);
      await loadGroup(res.share_code);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create group order');
    } finally {
      setBusy(false);
    }
  };

  const join = async () => {
    if (!joinCode.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await loadGroup(joinCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Group order not found');
    } finally {
      setBusy(false);
    }
  };

  const addDish = async (dishId: string) => {
    if (!groupData) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await api.addGroupOrderItem(groupData.share_code, dishId, 1);
      setGroupData(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Blocked by safety check');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Group Order"
        className="max-h-[88vh] w-full max-w-md overflow-y-auto rounded-3xl border border-ink/10 bg-white p-6 shadow-elevated"
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-brand" />
            <h3 className="font-display text-base font-bold text-ink">Group Order</h3>
          </div>
          <button type="button" onClick={onClose} aria-label="Close modal" className="rounded-lg p-1 hover:bg-canvas">
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && <p className="mb-3 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}

        {groupData ? (
          <div className="space-y-3.5">
            <p className="text-xs text-ink-muted">
              <strong>{groupData.title}</strong> • {groupData.restaurant.name} ({groupData.restaurant.city})
            </p>
            <div className="flex items-center justify-between rounded-xl border border-ink/15 bg-canvas px-3 py-2 text-xs">
              <span className="truncate font-mono text-ink">{shareUrl || groupData.share_code}</span>
              <button
                type="button"
                onClick={() => void navigator.clipboard.writeText(shareUrl || groupData.share_code)}
                className="ml-2 rounded-lg p-1 text-ink-muted hover:bg-white hover:text-ink"
                title="Copy share link"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
            </div>

            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                Group Cart Items
              </p>
              <ul className="max-h-36 space-y-1 overflow-y-auto text-xs">
                {groupData.items.length === 0 ? (
                  <li className="text-ink-subtle">No items yet — add a dish below.</li>
                ) : (
                  groupData.items.map((i) => (
                    <li key={i.id} className="flex justify-between rounded-lg bg-canvas/70 px-2.5 py-1.5">
                      <span>
                        <strong>{i.participant}:</strong> {i.quantity}x {i.dish_name}
                      </span>
                      <span className="font-semibold">₹{i.line_total}</span>
                    </li>
                  ))
                )}
              </ul>
              <div className="mt-2 flex justify-between border-t border-ink/10 pt-2 text-xs font-bold">
                <span>Group Subtotal</span>
                <span>₹{groupData.subtotal}</span>
              </div>
            </div>

            {menuDishes.length > 0 && (
              <div>
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                  Add Safe Dish for Your Profile
                </p>
                <ul className="max-h-44 space-y-1.5 overflow-y-auto">
                  {menuDishes.map((d) => (
                    <li
                      key={d.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-ink/10 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-ink">{d.name}</p>
                        <div className="mt-0.5 flex items-center gap-1.5">
                          <Badge variant={d.jain_friendly ? 'jain' : d.veg_type === 'veg' ? 'veg' : 'neutral'}>
                            {d.jain_friendly ? 'Jain' : d.veg_type}
                          </Badge>
                          <span className="text-[11px] text-ink-muted">₹{d.price}</span>
                        </div>
                      </div>
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => void addDish(d.id)}>
                        <Plus className="h-3 w-3" /> Add
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <Button className="w-full" onClick={onClose}>
              Done
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-ink">Start a new shared order</p>
              <p className="text-[11px] text-ink-muted">
                Restaurant: <strong>{restaurantName || 'Add a dish to your cart first'}</strong>
              </p>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Group title"
                className="w-full rounded-xl border border-ink/15 px-3 py-2 text-sm"
              />
              <Button className="w-full" disabled={busy || !restaurantId} onClick={() => void create()}>
                Create Shareable Link
              </Button>
            </div>
            <div className="space-y-2 border-t border-ink/10 pt-3">
              <p className="text-xs font-semibold text-ink">Or join with a share code</p>
              <div className="flex gap-2">
                <input
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                  placeholder="e.g. AB12CD34"
                  className="flex-1 rounded-xl border border-ink/15 px-3 py-2 text-sm uppercase"
                />
                <Button variant="outline" disabled={busy || !joinCode.trim()} onClick={() => void join()}>
                  Join
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

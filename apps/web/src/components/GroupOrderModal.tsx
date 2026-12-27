import React, { useState } from 'react';
import { Copy, Users, X } from 'lucide-react';
import { api } from '../services/api';
import { Button } from './ui/primitives';

export const GroupOrderModal: React.FC<{
  restaurantId: string | null;
  restaurantName: string | null;
  onClose: () => void;
}> = ({ restaurantId, restaurantName, onClose }) => {
  const [title, setTitle] = useState('Team Lunch');
  const [shareCode, setShareCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const create = async () => {
    if (!restaurantId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.createGroupOrder(restaurantId, title);
      setShareCode(res.share_code);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create group order');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Create Group Order"
        className="w-full max-w-sm rounded-3xl border border-ink/10 bg-white p-6 shadow-elevated"
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-brand" />
            <h3 className="font-display text-base font-bold text-ink">Group Order</h3>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 hover:bg-canvas">
            <X className="h-4 w-4" />
          </button>
        </div>

        {shareCode ? (
          <div className="space-y-3">
            <p className="text-xs text-ink-muted">
              Share this code with friends so they can add dishes with their own dietary &amp; allergen checks intact:
            </p>
            <div className="flex items-center justify-between rounded-xl border border-ink/15 bg-canvas px-4 py-3 font-mono text-lg font-bold tracking-widest text-ink">
              <span>{shareCode}</span>
              <button
                type="button"
                onClick={() => void navigator.clipboard.writeText(shareCode)}
                className="rounded-lg p-1.5 text-ink-muted hover:bg-white hover:text-ink"
                title="Copy share code"
              >
                <Copy className="h-4 w-4" />
              </button>
            </div>
            <Button className="w-full" onClick={onClose}>
              Done
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-ink-muted">
              Start a shared cart for <strong>{restaurantName || 'your selected restaurant'}</strong>.
            </p>
            {error && <p className="text-xs text-rose-600">{error}</p>}
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Group order title"
              className="w-full rounded-xl border border-ink/15 px-3 py-2 text-sm"
            />
            <Button className="w-full" disabled={busy || !restaurantId} onClick={() => void create()}>
              {busy ? 'Creating…' : 'Generate Share Code'}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
};

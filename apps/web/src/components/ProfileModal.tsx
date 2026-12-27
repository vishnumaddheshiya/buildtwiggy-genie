import React, { useState } from 'react';
import { X } from 'lucide-react';
import { DietPreference, UserProfile } from '../types';
import { Button } from './ui/primitives';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Pune', 'Chennai', 'Kolkata'];
const ALLERGENS = ['peanut', 'dairy', 'gluten', 'soy', 'tree_nut', 'egg', 'shellfish'];

export const ProfileModal: React.FC<{
  profile: UserProfile;
  onSave: (patch: Partial<UserProfile>) => Promise<void>;
  onClose: () => void;
}> = ({ profile, onSave, onClose }) => {
  const [diet, setDiet] = useState<DietPreference>(profile.diet);
  const [city, setCity] = useState(profile.city);
  const [budget, setBudget] = useState(profile.budget ? String(profile.budget) : '');
  const [address, setAddress] = useState(profile.address || '');
  const [allergens, setAllergens] = useState<string[]>(profile.allergens);
  const [saving, setSaving] = useState(false);

  const toggleAllergen = (a: string) =>
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Dietary and Delivery Profile"
        className="w-full max-w-md rounded-3xl border border-ink/10 bg-white p-6 shadow-elevated"
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-display text-lg font-bold text-ink">Profile &amp; Safety Rules</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1 text-ink-muted hover:bg-canvas"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setSaving(true);
            try {
              await onSave({
                diet,
                city,
                allergens,
                budget: budget ? Number(budget) : null,
                address: address || null,
              });
              onClose();
            } finally {
              setSaving(false);
            }
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs font-medium text-ink-muted">
              City
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="mt-1 w-full rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm text-ink"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-ink-muted">
              Diet
              <select
                value={diet}
                onChange={(e) => setDiet(e.target.value as DietPreference)}
                className="mt-1 w-full rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm text-ink"
              >
                <option value="veg">Vegetarian</option>
                <option value="jain">Jain</option>
                <option value="eggetarian">Eggetarian</option>
                <option value="nonveg">Non-Veg</option>
              </select>
            </label>
          </div>

          <label className="block text-xs font-medium text-ink-muted">
            Budget Limit (INR)
            <input
              type="number"
              min={50}
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              placeholder="No limit"
              className="mt-1 w-full rounded-xl border border-ink/15 px-3 py-2 text-sm text-ink"
            />
          </label>

          <label className="block text-xs font-medium text-ink-muted">
            Delivery Address
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Street, area, landmark"
              className="mt-1 w-full rounded-xl border border-ink/15 px-3 py-2 text-sm text-ink"
            />
          </label>

          <div>
            <p className="mb-1.5 text-xs font-medium text-ink-muted">Allergens (hard-blocked server-side)</p>
            <div className="flex flex-wrap gap-1.5">
              {ALLERGENS.map((a) => {
                const active = allergens.includes(a);
                return (
                  <button
                    key={a}
                    type="button"
                    onClick={() => toggleAllergen(a)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-medium capitalize ${
                      active
                        ? 'border-rose-300 bg-rose-50 text-rose-700'
                        : 'border-ink/10 bg-canvas text-ink-muted'
                    }`}
                  >
                    {a.replace('_', ' ')}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving…' : 'Save Preferences'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import { ShieldCheck, Sparkles } from 'lucide-react';
import { DietPreference } from '../types';
import { Button } from './ui/primitives';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Pune', 'Chennai'];
const ALLERGENS = ['peanut', 'dairy', 'gluten', 'soy', 'tree_nut', 'egg', 'shellfish'];

export const AuthScreen: React.FC<{
  onLogin: (email: string, password: string) => Promise<void>;
  onSignup: (payload: {
    email: string;
    password: string;
    name: string;
    diet: DietPreference;
    allergens: string[];
    city: string;
    budget?: number;
  }) => Promise<void>;
  onQuickDemo: (payload: {
    diet: DietPreference;
    allergens: string[];
    city: string;
    budget?: number;
  }) => Promise<void>;
  error: string | null;
  loading: boolean;
}> = ({ onLogin, onSignup, onQuickDemo, error, loading }) => {
  const [mode, setMode] = useState<'demo' | 'login' | 'signup'>('demo');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [diet, setDiet] = useState<DietPreference>('veg');
  const [city, setCity] = useState('Bengaluru');
  const [budget, setBudget] = useState('500');
  const [allergens, setAllergens] = useState<string[]>(['peanut']);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  return (
    <div className="flex min-h-full items-center justify-center bg-canvas px-4 py-10">
      <div className="w-full max-w-md rounded-3xl border border-ink/10 bg-white p-7 shadow-elevated">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand text-white shadow-sm">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display text-xl font-bold tracking-tight text-ink">
              BuildTwiggy Genie
            </h1>
            <p className="text-xs text-ink-muted">Your food. Your AI. Your choice.</p>
          </div>
        </div>

        <div className="mb-5 grid grid-cols-3 rounded-xl bg-canvas p-1 text-xs font-medium">
          {(['demo', 'login', 'signup'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`rounded-lg py-1.5 capitalize transition-colors ${
                mode === m ? 'bg-white text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {m === 'demo' ? 'Quick Start' : m}
            </button>
          ))}
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </div>
        )}

        <form
          className="space-y-3.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (mode === 'demo') {
              void onQuickDemo({
                diet,
                allergens,
                city,
                budget: budget ? Number(budget) : undefined,
              });
            } else if (mode === 'login') {
              void onLogin(email, password);
            } else {
              void onSignup({
                email,
                password,
                name,
                diet,
                allergens,
                city,
                budget: budget ? Number(budget) : undefined,
              });
            }
          }}
        >
          {mode === 'signup' && (
            <input
              required
              placeholder="Your name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-ink/15 px-3.5 py-2.5 text-sm outline-none focus:border-brand"
            />
          )}
          {mode !== 'demo' && (
            <>
              <input
                required
                type="email"
                placeholder="Email address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-ink/15 px-3.5 py-2.5 text-sm outline-none focus:border-brand"
              />
              <input
                required
                type="password"
                minLength={mode === 'signup' ? 8 : 1}
                placeholder="Password (min 8 chars)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-ink/15 px-3.5 py-2.5 text-sm outline-none focus:border-brand"
              />
            </>
          )}

          {mode !== 'login' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-medium text-ink-muted">
                  City
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  >
                    {CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs font-medium text-ink-muted">
                  Diet
                  <select
                    value={diet}
                    onChange={(e) => setDiet(e.target.value as DietPreference)}
                    className="mt-1 w-full rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  >
                    <option value="veg">Vegetarian</option>
                    <option value="jain">Jain</option>
                    <option value="eggetarian">Eggetarian</option>
                    <option value="nonveg">Non-Veg</option>
                  </select>
                </label>
              </div>

              <label className="block text-xs font-medium text-ink-muted">
                Default Budget (INR)
                <input
                  type="number"
                  min={100}
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  placeholder="Optional"
                  className="mt-1 w-full rounded-xl border border-ink/15 px-3.5 py-2 text-sm text-ink outline-none focus:border-brand"
                />
              </label>

              <div>
                <p className="mb-1.5 text-xs font-medium text-ink-muted">Allergen Exclusions</p>
                <div className="flex flex-wrap gap-1.5">
                  {ALLERGENS.map((a) => {
                    const active = allergens.includes(a);
                    return (
                      <button
                        key={a}
                        type="button"
                        onClick={() => toggleAllergen(a)}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-medium capitalize transition-colors ${
                          active
                            ? 'border-rose-300 bg-rose-50 text-rose-700'
                            : 'border-ink/10 bg-canvas text-ink-muted hover:text-ink'
                        }`}
                      >
                        {a.replace('_', ' ')}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          <Button type="submit" className="w-full" disabled={loading}>
            {loading
              ? 'Launching…'
              : mode === 'demo'
                ? 'Launch Genie (Eval Token Session)'
                : mode === 'login'
                  ? 'Sign In'
                  : 'Create Account'}
          </Button>
        </form>

        <p className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-ink-subtle">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
          Strict backend diet, allergen &amp; single-use confirmation guardrails
        </p>
      </div>
    </div>
  );
};

import React from 'react';
import { Clock, Flame, Plus, ShieldCheck, Star } from 'lucide-react';
import { DishCardData, RestaurantCardData } from '../types';
import { Badge, Button } from './ui/primitives';

export const DishCard: React.FC<{
  dish: DishCardData;
  onAdd: (dishId: string) => void;
  adding?: boolean;
}> = ({ dish, onAdd, adding }) => {
  const dietVariant =
    dish.jain_friendly ? 'jain' : dish.veg_type === 'veg' ? 'veg' : dish.veg_type === 'egg' ? 'egg' : 'nonveg';
  const dietLabel = dish.jain_friendly ? 'Jain' : dish.veg_type === 'veg' ? 'Veg' : dish.veg_type === 'egg' ? 'Egg' : 'Non-Veg';

  return (
    <article className="flex flex-col justify-between rounded-2xl border border-ink/10 bg-white p-3.5 shadow-card transition-shadow hover:shadow-elevated">
      <div>
        <div className="mb-2 flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant={dietVariant}>{dietLabel}</Badge>
            {dish.spice_level >= 3 && (
              <Badge variant="brand">
                <Flame className="h-2.5 w-2.5" /> Spice {dish.spice_level}/5
              </Badge>
            )}
          </div>
          <span className="flex items-center gap-0.5 text-xs font-semibold text-ink">
            <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
            {dish.rating.toFixed(1)}
          </span>
        </div>
        <h4 className="font-semibold leading-snug text-ink">{dish.name}</h4>
        {dish.restaurant_name && (
          <p className="mt-0.5 text-xs text-ink-muted">{dish.restaurant_name}</p>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-ink-subtle">
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3 w-3" /> {dish.eta_minutes} min ETA
          </span>
          {dish.allergens.length === 0 ? (
            <span className="inline-flex items-center gap-1 text-emerald-700">
              <ShieldCheck className="h-3 w-3" /> No listed allergens
            </span>
          ) : (
            <span>Contains: {dish.allergens.join(', ')}</span>
          )}
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between border-t border-ink/5 pt-2.5">
        <span className="font-display text-base font-bold text-ink">₹{dish.price}</span>
        <Button size="sm" variant="outline" onClick={() => onAdd(dish.id)} disabled={adding}>
          <Plus className="h-3.5 w-3.5" /> Add
        </Button>
      </div>
    </article>
  );
};

export const RestaurantChip: React.FC<{ restaurant: RestaurantCardData }> = ({ restaurant }) => (
  <div className="flex items-center justify-between gap-3 rounded-xl border border-ink/10 bg-white px-3 py-2 text-xs shadow-sm">
    <div className="min-w-0">
      <p className="truncate font-semibold text-ink">{restaurant.name}</p>
      <p className="truncate text-[11px] text-ink-muted">
        {restaurant.cuisine} • {restaurant.city}
      </p>
    </div>
    <div className="flex shrink-0 items-center gap-2">
      {restaurant.injection_warning && <Badge variant="warning">Injection blocked</Badge>}
      <span className="inline-flex items-center gap-0.5 font-semibold text-ink">
        <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
        {restaurant.rating.toFixed(1)}
      </span>
      <span className="text-ink-subtle">{restaurant.eta_minutes}m</span>
    </div>
  </div>
);

import { z } from 'zod';
import { canonicalizeAllergens } from '@twiggy/shared';

export const RawRestaurantSchema = z.object({
  id: z.string().regex(/^R\d{3,}$/),
  name: z.string().min(1),
  city: z.string().min(1),
  cuisine: z.string().min(1),
  description: z.string().default(''),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  rating: z.number().min(0).max(5),
  open_hours: z.string().min(1),
  is_open: z.boolean(),
  price_band: z.number().int().min(1).max(4),
});

export const RawDishSchema = z.object({
  id: z.string().regex(/^D\d{4,}$/),
  restaurant_id: z.string().regex(/^R\d{3,}$/),
  name: z.string().min(1),
  veg_type: z.enum(['veg', 'egg', 'nonveg']),
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5),
  allergens: z
    .array(z.string())
    .default([])
    .transform((list) => canonicalizeAllergens(list)),
  price: z.number().positive(),
  prep_minutes: z.number().int().positive().max(180),
  rating: z.number().min(0).max(5),
});

export const RawIntentSchema = z.object({
  id: z.number().int().positive(),
  profile: z.object({
    diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']),
    allergens: z.array(z.string()).default([]),
    city: z.string().min(1),
    budget: z.number().positive().optional(),
  }),
  text: z.string().min(1),
  expect: z.record(z.unknown()),
});

export type RawRestaurant = z.infer<typeof RawRestaurantSchema>;
export type RawDish = z.infer<typeof RawDishSchema>;
export type RawIntent = z.infer<typeof RawIntentSchema>;

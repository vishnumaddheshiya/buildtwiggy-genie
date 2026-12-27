import { z } from 'zod';
import { DietPreferenceSchema, AllergenListSchema } from './auth.js';

export const SearchRestaurantsSchema = z.object({
  query: z.string().max(120).optional(),
  city: z.string().max(100).optional(),
  cuisine: z.string().max(100).optional(),
  min_rating: z.coerce.number().min(0).max(5).optional(),
  max_price_band: z.coerce.number().int().min(1).max(4).optional(),
  max_budget: z.coerce.number().positive().max(100000).optional(),
  max_eta_minutes: z.coerce.number().int().min(5).max(180).optional(),
  is_open: z.coerce.boolean().optional(),
  diet: DietPreferenceSchema.optional(),
  veg_only: z.coerce.boolean().optional(),
  jain_only: z.coerce.boolean().optional(),
  exclude_allergens: AllergenListSchema.optional(),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

export const AddToCartSchema = z.object({
  dish_id: z.string().min(1).max(64),
  quantity: z.number().int().min(1).max(50).default(1),
  replace_cart: z.boolean().optional().default(false),
  override_budget: z.boolean().optional().default(false),
});

export const UpdateCartItemSchema = z.object({
  quantity: z.number().int().min(0).max(50),
  override_budget: z.boolean().optional().default(false),
});

export const PreviewOrderSchema = z.object({
  delivery_address: z.string().min(3).max(500).optional(),
  override_budget: z.boolean().optional().default(false),
});

export const PlaceOrderSchema = z.object({
  confirmation_id: z.string().min(10).max(256),
  confirm_high_value: z.boolean().optional().default(false),
});

export const CancelOrderSchema = z.object({
  reason: z.string().max(300).optional(),
});

export const CreateGroupOrderSchema = z.object({
  restaurant_id: z.string().min(1).max(64),
  title: z.string().min(1).max(120).optional().default('Group Order'),
});

export const AddGroupOrderItemSchema = z.object({
  dish_id: z.string().min(1).max(64),
  quantity: z.number().int().min(1).max(20).default(1),
});

export const ChatRequestSchema = z.object({
  conversation_id: z.string().min(1).max(128).optional(),
  message: z.string().min(1).max(2000),
  stream: z.boolean().optional().default(true),
});

export type SearchRestaurantsInput = z.infer<typeof SearchRestaurantsSchema>;
export type AddToCartInput = z.infer<typeof AddToCartSchema>;
export type UpdateCartItemInput = z.infer<typeof UpdateCartItemSchema>;

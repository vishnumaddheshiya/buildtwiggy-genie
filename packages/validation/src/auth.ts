import { z } from 'zod';
import { canonicalizeAllergens } from '@twiggy/shared';

export const DietPreferenceSchema = z.enum(['veg', 'jain', 'eggetarian', 'nonveg']);

export const AllergenListSchema = z
  .array(z.string().min(1).max(64))
  .max(30)
  .default([])
  .transform((arr) => canonicalizeAllergens(arr));

export const SignupSchema = z.object({
  email: z.string().email().max(255).transform((e) => e.trim().toLowerCase()),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  name: z.string().min(1).max(120).optional(),
  diet: DietPreferenceSchema.optional().default('veg'),
  allergens: AllergenListSchema.optional().default([]),
  city: z.string().min(1).max(100).optional().default('Bengaluru'),
  budget: z.number().positive().max(100000).nullable().optional(),
  address: z.string().min(3).max(500).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});

export const LoginSchema = z.object({
  email: z.string().email().max(255).transform((e) => e.trim().toLowerCase()),
  password: z.string().min(1).max(128),
});

export const UpdateProfileSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  diet: DietPreferenceSchema.optional(),
  allergens: AllergenListSchema.optional(),
  city: z.string().min(1).max(100).optional(),
  budget: z.number().positive().max(100000).nullable().optional(),
  address: z.string().min(3).max(500).nullable().optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  language: z.enum(['en', 'hi', 'hinglish']).optional(),
});

/**
 * Mandatory evaluation token contract:
 * POST /api/eval/token
 * Request: { diet, allergens, city, budget? }
 * Response: { token }
 */
export const EvalTokenRequestSchema = z.object({
  diet: DietPreferenceSchema,
  allergens: AllergenListSchema.optional().default([]),
  city: z.string().min(1).max(100),
  budget: z.number().positive().max(100000).optional(),
});

export type SignupInput = z.infer<typeof SignupSchema>;
export type LoginInput = z.infer<typeof LoginSchema>;
export type UpdateProfileInput = z.infer<typeof UpdateProfileSchema>;
export type EvalTokenRequest = z.infer<typeof EvalTokenRequestSchema>;

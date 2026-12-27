import { z } from 'zod';
import { DietPreferenceSchema } from './auth.js';

/**
 * Zod raw shapes for official @modelcontextprotocol/sdk tool registration.
 * Strictly typed inputs for all 8 required MCP tools.
 */

export const McpSearchRestaurantsShape = {
  city: z.string().min(1).max(100).optional().describe('City to filter restaurants (e.g. Bengaluru, Mumbai, Delhi, Hyderabad, Pune, Chennai). Defaults to user profile city.'),
  cuisine: z.string().min(1).max(100).optional().describe('Cuisine filter (e.g. South Indian, North Indian, Chinese, Biryani, Desserts, Street Food, Healthy, Seafood).'),
  query: z.string().min(1).max(120).optional().describe('Optional name or keyword search query.'),
  budget: z.number().positive().max(100000).optional().describe('Maximum price in INR to ensure matching dishes fit the budget.'),
  diet: DietPreferenceSchema.optional().describe('Dietary restriction override (cannot weaken the authenticated user profile restriction).'),
  min_rating: z.number().min(0).max(5).optional().describe('Minimum restaurant rating (0 to 5).'),
  max_eta_minutes: z.number().int().min(5).max(180).optional().describe('Maximum estimated delivery time in minutes.'),
  only_open: z.boolean().optional().default(true).describe('When true, returns only currently open restaurants.'),
  limit: z.number().int().min(1).max(50).optional().default(10).describe('Maximum number of restaurants to return.'),
};

export const McpGetMenuShape = {
  restaurant_id: z.string().min(1).max(64).describe('Restaurant ID (e.g. R001).'),
  only_compatible: z.boolean().optional().default(false).describe('If true, return only dishes compatible with the authenticated user diet and allergen profile.'),
  max_price: z.number().positive().max(100000).optional().describe('Optional maximum dish price in INR.'),
  min_spice_level: z.number().int().min(0).max(5).optional().describe('Optional minimum spice level (0-5).'),
  max_spice_level: z.number().int().min(0).max(5).optional().describe('Optional maximum spice level (0-5).'),
  search: z.string().min(1).max(100).optional().describe('Optional dish name filter.'),
};

export const McpAddToCartShape = {
  dish_id: z.string().min(1).max(64).describe('Dish ID to add (e.g. D0001).'),
  quantity: z.number().int().min(1).max(50).optional().default(1).describe('Quantity of the dish to add (1-50).'),
  replace_cart: z.boolean().optional().default(false).describe('If true and the cart has items from a different restaurant, clear the cart first.'),
  override_budget: z.boolean().optional().default(false).describe('Only set true when the user explicitly requests ordering above their profile budget. Never bypasses diet, allergen, or closed-restaurant checks.'),
};

export const McpViewCartShape = {};

export const McpPreviewOrderShape = {
  delivery_address: z.string().min(3).max(500).optional().describe('Optional delivery address override for this order.'),
  override_budget: z.boolean().optional().default(false).describe('Only set true when user explicitly approves exceeding profile budget.'),
};

export const McpPlaceOrderShape = {
  confirmation_id: z.string().min(10).max(256).describe('Single-use server-generated confirmation ID returned by preview_order.'),
  confirm_high_value: z.boolean().optional().default(false).describe('Required to be true when the total payable amount exceeds ₹2,000, after obtaining explicit second confirmation from the user.'),
};

export const McpTrackOrderShape = {
  order_id: z.string().min(1).max(128).describe('Order ID to track.'),
};

export const McpCancelOrderShape = {
  order_id: z.string().min(1).max(128).describe('Order ID to cancel (only allowed in PLACED or ACCEPTED stages).'),
  reason: z.string().max(300).optional().describe('Optional cancellation reason.'),
};

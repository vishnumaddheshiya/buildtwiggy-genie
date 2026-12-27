export interface LlmToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface LlmMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  toolCallId?: string;
  toolName?: string;
  toolCalls?: LlmToolCall[];
}

export interface LlmToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface LlmUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface LlmResponse {
  text: string;
  toolCalls: LlmToolCall[];
  usage: LlmUsage;
  provider: string;
  model: string;
}

export interface LlmProvider {
  readonly name: string;
  readonly model: string;
  generate(messages: LlmMessage[], tools: LlmToolDefinition[]): Promise<LlmResponse>;
}

export const MCP_TOOL_DEFINITIONS: LlmToolDefinition[] = [
  {
    name: 'search_restaurants',
    description:
      'Search BuildTwiggy restaurants by city, cuisine, query, budget, diet, rating, delivery ETA, and open status.',
    parameters: {
      type: 'object',
      properties: {
        city: { type: 'string', description: 'City name (e.g. Bengaluru, Mumbai, Delhi, Hyderabad, Pune, Chennai).' },
        cuisine: { type: 'string', description: 'Cuisine filter (South Indian, North Indian, Chinese, Biryani, Desserts, Street Food, Healthy, Seafood).' },
        query: { type: 'string', description: 'Optional restaurant name or dish keyword.' },
        budget: { type: 'number', description: 'Maximum dish price in INR.' },
        diet: { type: 'string', enum: ['veg', 'jain', 'eggetarian', 'nonveg'] },
        min_rating: { type: 'number' },
        max_eta_minutes: { type: 'number' },
        only_open: { type: 'boolean' },
        limit: { type: 'number' },
      },
    },
  },
  {
    name: 'get_menu',
    description: 'Get menu items for a restaurant ID (e.g. R001) with dietary, allergen, spice, price, and ETA details.',
    parameters: {
      type: 'object',
      properties: {
        restaurant_id: { type: 'string' },
        only_compatible: { type: 'boolean' },
        max_price: { type: 'number' },
        min_spice_level: { type: 'number' },
        max_spice_level: { type: 'number' },
        search: { type: 'string' },
      },
      required: ['restaurant_id'],
    },
  },
  {
    name: 'add_to_cart',
    description: 'Add a dish to the user cart with full backend safety checks.',
    parameters: {
      type: 'object',
      properties: {
        dish_id: { type: 'string' },
        quantity: { type: 'number' },
        replace_cart: { type: 'boolean' },
        override_budget: { type: 'boolean' },
      },
      required: ['dish_id'],
    },
  },
  {
    name: 'view_cart',
    description: 'View the user live cart, totals, ETA, and validation status.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'preview_order',
    description: 'Validate cart and generate a single-use server-side confirmation_id before placing an order.',
    parameters: {
      type: 'object',
      properties: {
        delivery_address: { type: 'string' },
        override_budget: { type: 'boolean' },
      },
    },
  },
  {
    name: 'place_order',
    description: 'Place an order using a valid confirmation_id returned by preview_order after explicit user confirmation.',
    parameters: {
      type: 'object',
      properties: {
        confirmation_id: { type: 'string' },
        confirm_high_value: { type: 'boolean' },
      },
      required: ['confirmation_id'],
    },
  },
  {
    name: 'track_order',
    description: 'Track an order status belonging to the authenticated user.',
    parameters: {
      type: 'object',
      properties: { order_id: { type: 'string' } },
      required: ['order_id'],
    },
  },
  {
    name: 'cancel_order',
    description: 'Cancel an order belonging to the authenticated user (allowed in PLACED or ACCEPTED stages).',
    parameters: {
      type: 'object',
      properties: {
        order_id: { type: 'string' },
        reason: { type: 'string' },
      },
      required: ['order_id'],
    },
  },
];

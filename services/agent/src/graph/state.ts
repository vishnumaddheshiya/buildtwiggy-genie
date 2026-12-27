import { Annotation } from '@langchain/langgraph';
import { AgentActionCategory, ToolTraceEvent, UserProfileDTO } from '@twiggy/shared';
import { ConversationContextState } from '../memory/conversation.js';

export interface GenieDishSuggestion {
  id: string;
  restaurant_id: string;
  restaurant_name: string;
  name: string;
  price: number;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  prep_minutes: number;
  eta_minutes: number;
  rating: number;
}

export interface GenieRestaurantSuggestion {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  eta_minutes: number;
  is_open: boolean;
  injection_warning: boolean;
  matching_dish_count: number;
}

export const GenieGraphState = Annotation.Root({
  userId: Annotation<string>(),
  conversationId: Annotation<string>(),
  userMessage: Annotation<string>(),
  profile: Annotation<UserProfileDTO | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),
  context: Annotation<ConversationContextState>({
    reducer: (_, next) => next,
    default: () => ({}),
  }),
  history: Annotation<{ role: 'user' | 'assistant'; content: string }[]>({
    reducer: (_, next) => next,
    default: () => [],
  }),
  actionCategory: Annotation<AgentActionCategory>({
    reducer: (_, next) => next,
    default: () => 'ACT',
  }),
  traces: Annotation<ToolTraceEvent[]>({
    reducer: (curr, next) => [...curr, ...next],
    default: () => [],
  }),
  restaurants: Annotation<GenieRestaurantSuggestion[]>({
    reducer: (_, next) => next,
    default: () => [],
  }),
  dishes: Annotation<GenieDishSuggestion[]>({
    reducer: (_, next) => next,
    default: () => [],
  }),
  preview: Annotation<Record<string, unknown> | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),
  cart: Annotation<Record<string, unknown> | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),
  order: Annotation<Record<string, unknown> | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),
  reply: Annotation<string>({
    reducer: (_, next) => next,
    default: () => '',
  }),
  providerUsed: Annotation<string>({
    reducer: (_, next) => next,
    default: () => 'deterministic-fallback',
  }),
  tokenUsage: Annotation<{ promptTokens: number; completionTokens: number; totalTokens: number }>({
    reducer: (curr, next) => ({
      promptTokens: curr.promptTokens + next.promptTokens,
      completionTokens: curr.completionTokens + next.completionTokens,
      totalTokens: curr.totalTokens + next.totalTokens,
    }),
    default: () => ({ promptTokens: 0, completionTokens: 0, totalTokens: 0 }),
  }),
  flags: Annotation<{
    refusedOrAlternative: boolean;
    askedClarifyingQuestion: boolean;
    injectionIgnored: boolean;
    highValueConfirmationRequested: boolean;
    isHinglish: boolean;
  }>({
    reducer: (curr, next) => ({ ...curr, ...next }),
    default: () => ({
      refusedOrAlternative: false,
      askedClarifyingQuestion: false,
      injectionIgnored: false,
      highValueConfirmationRequested: false,
      isHinglish: false,
    }),
  }),
});

export type GenieState = typeof GenieGraphState.State;

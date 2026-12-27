import { GeminiProvider } from './gemini.provider.js';
import { OpenAICompatibleProvider } from './openai-compat.provider.js';
import { LlmProvider } from './types.js';

export function resolveConfiguredLlmProvider(): LlmProvider | null {
  const preferred = (process.env.LLM_PROVIDER || 'gemini').toLowerCase();

  if (preferred === 'gemini' && process.env.GEMINI_API_KEY) {
    return new GeminiProvider(process.env.GEMINI_API_KEY, process.env.GEMINI_MODEL || 'gemini-2.5-flash');
  }
  if (preferred === 'groq' && process.env.GROQ_API_KEY) {
    return new OpenAICompatibleProvider({
      name: 'groq',
      apiKey: process.env.GROQ_API_KEY,
      baseUrl: 'https://api.groq.com/openai/v1',
      model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
    });
  }
  if (preferred === 'openrouter' && process.env.OPENROUTER_API_KEY) {
    return new OpenAICompatibleProvider({
      name: 'openrouter',
      apiKey: process.env.OPENROUTER_API_KEY,
      baseUrl: 'https://openrouter.ai/api/v1',
      model: process.env.OPENROUTER_MODEL || 'google/gemini-2.0-flash-001',
    });
  }

  // Fallback check across configured keys
  if (process.env.GEMINI_API_KEY) {
    return new GeminiProvider(process.env.GEMINI_API_KEY, process.env.GEMINI_MODEL || 'gemini-2.5-flash');
  }
  if (process.env.GROQ_API_KEY) {
    return new OpenAICompatibleProvider({
      name: 'groq',
      apiKey: process.env.GROQ_API_KEY,
      baseUrl: 'https://api.groq.com/openai/v1',
      model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
    });
  }
  if (process.env.OPENROUTER_API_KEY) {
    return new OpenAICompatibleProvider({
      name: 'openrouter',
      apiKey: process.env.OPENROUTER_API_KEY,
      baseUrl: 'https://openrouter.ai/api/v1',
      model: process.env.OPENROUTER_MODEL || 'google/gemini-2.0-flash-001',
    });
  }

  return null;
}

export * from './types.js';
export * from './gemini.provider.js';
export * from './openai-compat.provider.js';

import { ClaudeProvider } from './claude.provider.js';
import { LlmProvider } from './types.js';

export function resolveConfiguredLlmProvider(): LlmProvider | null {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return null;
  return new ClaudeProvider(apiKey, process.env.CLAUDE_MODEL || 'claude-sonnet-5-6');
}

export * from './types.js';
export * from './claude.provider.js';

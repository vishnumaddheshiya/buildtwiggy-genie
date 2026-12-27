import { LlmMessage, LlmProvider, LlmResponse, LlmToolCall, LlmToolDefinition } from './types.js';

/**
 * Primary LLM Provider: Anthropic Claude Messages API with native tool calling.
 */
export class ClaudeProvider implements LlmProvider {
  readonly name = 'claude';
  readonly model: string;

  constructor(
    private readonly apiKey: string,
    model = process.env.CLAUDE_MODEL || process.env.ANTHROPIC_MODEL || 'claude-3-5-sonnet-20241022'
  ) {
    this.model = model;
  }

  async generate(messages: LlmMessage[], tools: LlmToolDefinition[]): Promise<LlmResponse> {
    const systemPrompt = messages
      .filter((m) => m.role === 'system')
      .map((m) => m.content)
      .join('\n\n')
      .trim();

    const formatted: Record<string, unknown>[] = [];
    for (const m of messages) {
      if (m.role === 'system') continue;

      if (m.role === 'user') {
        formatted.push({ role: 'user', content: m.content });
      } else if (m.role === 'assistant') {
        const blocks: Record<string, unknown>[] = [];
        if (m.content) {
          blocks.push({ type: 'text', text: m.content });
        }
        if (m.toolCalls && m.toolCalls.length > 0) {
          for (const tc of m.toolCalls) {
            blocks.push({
              type: 'tool_use',
              id: tc.id,
              name: tc.name,
              input: tc.args ?? {},
            });
          }
        }
        formatted.push({
          role: 'assistant',
          content: blocks.length > 0 ? blocks : [{ type: 'text', text: '' }],
        });
      } else if (m.role === 'tool') {
        const toolResultBlock = {
          type: 'tool_result',
          tool_use_id: m.toolCallId,
          content: m.content,
        };
        const prev = formatted[formatted.length - 1];
        if (prev && prev.role === 'user' && Array.isArray(prev.content)) {
          (prev.content as Record<string, unknown>[]).push(toolResultBlock);
        } else {
          formatted.push({ role: 'user', content: [toolResultBlock] });
        }
      }
    }

    const body: Record<string, unknown> = {
      model: this.model,
      max_tokens: 1024,
      temperature: 0.2,
      messages: formatted,
    };
    if (systemPrompt) {
      body.system = systemPrompt;
    }
    if (tools.length > 0) {
      body.tools = tools.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: t.parameters,
      }));
    }

    const baseUrl = (process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/$/, '');
    const res = await fetch(`${baseUrl}/v1/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Claude API error (${res.status}): ${errText.slice(0, 300)}`);
    }

    const data = (await res.json()) as {
      content?: { type: string; text?: string; id?: string; name?: string; input?: Record<string, unknown> }[];
      usage?: { input_tokens?: number; output_tokens?: number };
    };

    const textParts: string[] = [];
    const toolCalls: LlmToolCall[] = [];

    for (const block of data.content ?? []) {
      if (block.type === 'text' && block.text) {
        textParts.push(block.text);
      } else if (block.type === 'tool_use' && block.name) {
        toolCalls.push({
          id: block.id || `cld_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          name: block.name,
          args: block.input ?? {},
        });
      }
    }

    const promptTokens = data.usage?.input_tokens ?? 0;
    const completionTokens = data.usage?.output_tokens ?? 0;

    return {
      text: textParts.join('\n').trim(),
      toolCalls,
      usage: {
        promptTokens,
        completionTokens,
        totalTokens: promptTokens + completionTokens,
      },
      provider: this.name,
      model: this.model,
    };
  }
}

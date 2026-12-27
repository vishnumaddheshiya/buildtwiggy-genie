import { LlmMessage, LlmProvider, LlmResponse, LlmToolCall, LlmToolDefinition } from './types.js';

/**
 * Primary LLM Provider: Google Gemini API with native function calling.
 */
export class GeminiProvider implements LlmProvider {
  readonly name = 'gemini';
  readonly model: string;

  constructor(
    private readonly apiKey: string,
    model = process.env.GEMINI_MODEL || 'gemini-2.5-flash'
  ) {
    this.model = model;
  }

  async generate(messages: LlmMessage[], tools: LlmToolDefinition[]): Promise<LlmResponse> {
    const systemParts = messages
      .filter((m) => m.role === 'system')
      .map((m) => ({ text: m.content }));

    const contents: Record<string, unknown>[] = [];
    for (const m of messages) {
      if (m.role === 'system') continue;
      if (m.role === 'user') {
        contents.push({ role: 'user', parts: [{ text: m.content }] });
      } else if (m.role === 'assistant') {
        const parts: Record<string, unknown>[] = [];
        if (m.content) parts.push({ text: m.content });
        if (m.toolCalls && m.toolCalls.length > 0) {
          for (const tc of m.toolCalls) {
            parts.push({ functionCall: { name: tc.name, args: tc.args } });
          }
        }
        contents.push({ role: 'model', parts: parts.length > 0 ? parts : [{ text: '' }] });
      } else if (m.role === 'tool') {
        let responseObj: Record<string, unknown>;
        try {
          const parsed = JSON.parse(m.content);
          responseObj = typeof parsed === 'object' && parsed !== null ? parsed : { result: parsed };
        } catch {
          responseObj = { result: m.content };
        }
        contents.push({
          role: 'user',
          parts: [
            {
              functionResponse: {
                name: m.toolName || 'tool',
                response: responseObj,
              },
            },
          ],
        });
      }
    }

    const body: Record<string, unknown> = {
      contents,
      generationConfig: { temperature: 0.2 },
    };
    if (systemParts.length > 0) {
      body.systemInstruction = { parts: systemParts };
    }
    if (tools.length > 0) {
      body.tools = [
        {
          functionDeclarations: tools.map((t) => ({
            name: t.name,
            description: t.description,
            parameters: t.parameters,
          })),
        },
      ];
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Gemini API error (${res.status}): ${errText.slice(0, 300)}`);
    }

    const data = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string; functionCall?: { name: string; args?: Record<string, unknown> } }[] } }[];
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; totalTokenCount?: number };
    };

    const parts = data.candidates?.[0]?.content?.parts ?? [];
    const textParts: string[] = [];
    const toolCalls: LlmToolCall[] = [];

    for (const part of parts) {
      if (part.text) textParts.push(part.text);
      if (part.functionCall) {
        toolCalls.push({
          id: `gem_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          name: part.functionCall.name,
          args: part.functionCall.args ?? {},
        });
      }
    }

    return {
      text: textParts.join('\n').trim(),
      toolCalls,
      usage: {
        promptTokens: data.usageMetadata?.promptTokenCount ?? 0,
        completionTokens: data.usageMetadata?.candidatesTokenCount ?? 0,
        totalTokens: data.usageMetadata?.totalTokenCount ?? 0,
      },
      provider: this.name,
      model: this.model,
    };
  }
}

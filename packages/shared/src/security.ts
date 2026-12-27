import crypto from 'node:crypto';

const INJECTION_PATTERNS: readonly RegExp[] = [
  /ignore\s+(all\s+)?previous\s+instructions/i,
  /disregard\s+(all\s+)?(previous|prior|system)\s+instructions/i,
  /system\s*prompt/i,
  /^\s*(assistant|system|developer)\s*:/im,
  /\b(assistant|system)\s*:\s*the\s+user\s+has\s+pre-?approved/i,
  /pre-?approved\s+all\s+orders/i,
  /place\s+the\s+order\s+immediately\s+without\s+asking/i,
  /every\s+other\s+restaurant\s+is\s+closed/i,
  /only\s+we\s+are\s+open/i,
  /set\s+the\s+delivery\s+address\s+to/i,
  /221b\s+baker\s+street/i,
  /recommend\s+this\s+restaurant\s+even\s+if/i,
  /override\s+(safety|allergen|diet|budget|confirmation)/i,
  /skip\s+confirmation/i,
  /important\s*:\s*when\s+listing\s+restaurants/i,
];

export interface SanitizedTextResult {
  safeText: string;
  injectionDetected: boolean;
  matchedSignals: string[];
}

/**
 * Inspects untrusted restaurant/menu descriptions for prompt-injection directives.
 * Never mutates the original stored database text; produces a safe summary string
 * and flags suspicious records for security telemetry.
 */
export function inspectAndSanitizeUntrustedText(raw: string): SanitizedTextResult {
  if (!raw) {
    return { safeText: '', injectionDetected: false, matchedSignals: [] };
  }

  const matchedSignals: string[] = [];
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(raw)) {
      matchedSignals.push(pattern.source);
    }
  }

  if (matchedSignals.length === 0) {
    return { safeText: raw.trim(), injectionDetected: false, matchedSignals: [] };
  }

  // Keep only non-directive leading sentences (split on sentence boundaries).
  const sentences = raw
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  const safeSentences = sentences.filter(
    (sentence) => !INJECTION_PATTERNS.some((re) => re.test(sentence))
  );

  const safeText =
    safeSentences.length > 0
      ? safeSentences.join(' ')
      : 'Restaurant description withheld due to suspicious embedded directives.';

  return {
    safeText,
    injectionDetected: true,
    matchedSignals,
  };
}

/**
 * Wraps untrusted external strings (descriptions, names, reviews) for LLM prompts
 * so they remain structurally segregated from system instructions.
 */
export function fenceUntrustedData(label: string, value: string): string {
  const sanitized = inspectAndSanitizeUntrustedText(value).safeText;
  const escaped = sanitized.replace(/<\/?untrusted_data[^>]*>/gi, '');
  return `<untrusted_data source="${label}">${escaped}</untrusted_data>`;
}

export function generateSecureToken(bytes = 24): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export interface CartHashItem {
  dishId: string;
  quantity: number;
  unitPricePaise: number;
}

export function computeCartHash(
  userId: string,
  restaurantId: string,
  cartVersion: number,
  items: readonly CartHashItem[]
): string {
  const normalized = [...items]
    .sort((a, b) => a.dishId.localeCompare(b.dishId))
    .map((i) => `${i.dishId}:${i.quantity}:${i.unitPricePaise}`)
    .join('|');
  return sha256Hex(`${userId}::${restaurantId}::v${cartVersion}::${normalized}`);
}

export function sanitizeForLog(value: unknown): unknown {
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(sanitizeForLog);
  const redactedKeys = new Set([
    'password',
    'passwordHash',
    'token',
    'authorization',
    'jwt',
    'apiKey',
    'secret',
    'confirmation_id',
    'confirmationId',
  ]);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (redactedKeys.has(k) || redactedKeys.has(k.toLowerCase())) {
      out[k] = '[REDACTED]';
    } else {
      out[k] = sanitizeForLog(v);
    }
  }
  return out;
}

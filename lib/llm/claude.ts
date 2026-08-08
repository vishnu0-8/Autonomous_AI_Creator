import 'server-only';

import { LlmChat } from 'emergentintegrations';

// Pinned Claude Sonnet 4.5 model id, routed through the Emergent Universal Key proxy.
export const CLAUDE_MODEL_ID = 'claude-sonnet-4-5-20250929';

/**
 * Creates a fresh LlmChat session configured for Claude Sonnet 4.5 via the
 * Emergent Universal Key. Each agent stage (evaluate/generate) should create
 * its own short-lived session rather than sharing one across candidates.
 */
export function createAgentChat(sessionId: string, systemPrompt: string): LlmChat {
  const apiKey = process.env.EMERGENT_LLM_KEY;
  if (!apiKey) {
    throw new Error('Missing EMERGENT_LLM_KEY environment variable');
  }

  return new LlmChat(apiKey, sessionId, systemPrompt)
    .withModel('anthropic', CLAUDE_MODEL_ID)
    .withParams({ temperature: 0.3, max_tokens: 1200 });
}

/**
 * Pulls the first *complete, balanced* {...} JSON object out of a model response,
 * scanning brace depth (and skipping over braces inside string literals) instead of
 * greedily matching from the first '{' to the LAST '}' in the whole text.
 *
 * The previous greedy `/\{[\s\S]*\}/` implementation broke whenever the model's
 * response contained more than one brace pair (e.g. a JSON example mentioned in its
 * own reasoning, or a duplicated/retried JSON block) - it would span across BOTH
 * objects, producing a string like `{"a":1}{"b":2}` that fails JSON.parse with
 * "Unexpected non-whitespace character after JSON ...". This version returns only
 * the first well-formed object, which is what every caller actually needs.
 */
export function extractJsonObject(text: string | null | undefined): string {
  if (!text) {
    throw new Error('Claude returned an empty response (no text content)');
  }

  const trimmed = text.trim();

  // Fast path: the whole response is already a single clean JSON object.
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      JSON.parse(trimmed);
      return trimmed;
    } catch {
      // fall through to brace-balanced scanning below
    }
  }

  const start = text.indexOf('{');
  if (start === -1) {
    throw new Error('Claude response did not contain a JSON object');
  }

  let depth = 0;
  let inString = false;
  let escapeNext = false;

  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];

    if (escapeNext) {
      escapeNext = false;
      continue;
    }
    if (ch === '\\') {
      escapeNext = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;

    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return text.slice(start, i + 1);
      }
    }
  }

  throw new Error('Claude response did not contain a balanced JSON object');
}

const RETRYABLE_DELAYS_MS = [1500, 3000, 6000, 10000];
function isConcurrencyRateLimitError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes('429') || message.toLowerCase().includes('concurrent_request_limit');
}

/**
 * Sends a chat message with retry + backoff specifically for the LLM proxy's
 * concurrency rate limit (HTTP 429 "concurrent_request_limit"). This is the root-cause
 * fix for topics silently disappearing from editorial judgment / content generation:
 * previously, every candidate fired its Claude call at the same time via
 * Promise.allSettled, the proxy rejected most of them with 429, and TopicEvaluator /
 * ContentGenerationEngine simply logged-and-dropped those candidates with no retry -
 * so most topics never received a real editorial verdict at all.
 */
export async function sendWithRetry(
  chat: LlmChat,
  userMessage: Parameters<LlmChat['sendMessage']>[0],
  maxAttempts = RETRYABLE_DELAYS_MS.length + 1
): Promise<string> {
  let lastError: unknown;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return await chat.sendMessage(userMessage);
    } catch (error) {
      lastError = error;
      if (!isConcurrencyRateLimitError(error) || attempt === maxAttempts - 1) {
        throw error;
      }
      const baseDelay = RETRYABLE_DELAYS_MS[attempt] ?? RETRYABLE_DELAYS_MS[RETRYABLE_DELAYS_MS.length - 1];
      const jitter = Math.floor(Math.random() * 500);
      console.warn(`[claude] 429 concurrent_request_limit, retrying in ${baseDelay + jitter}ms (attempt ${attempt + 1}/${maxAttempts})`);
      await new Promise((resolve) => setTimeout(resolve, baseDelay + jitter));
    }
  }

  throw lastError;
}

/**
 * Runs `fn` over `items` with at most `limit` calls in flight at once, returning
 * Promise.allSettled-shaped results. This is the other half of the concurrency-limit
 * fix: even with retry, firing 15 Claude calls at the exact same instant guarantees a
 * burst of 429s. Capping concurrency (default 3) means most calls succeed on the first
 * try, and retry only has to cover the occasional remaining collision.
 */
export async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let cursor = 0;

  async function worker() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      try {
        const value = await fn(items[index], index);
        results[index] = { status: 'fulfilled', value };
      } catch (reason) {
        results[index] = { status: 'rejected', reason };
      }
    }
  }

  const workerCount = Math.max(1, Math.min(limit, items.length));
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  return results;
}


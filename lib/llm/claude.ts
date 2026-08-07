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

/** Pulls the first {...} JSON object out of a model response, tolerating stray prose/markdown fences. */
export function extractJsonObject(text: string): string {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) {
    throw new Error('Claude response did not contain a JSON object');
  }
  return match[0];
}

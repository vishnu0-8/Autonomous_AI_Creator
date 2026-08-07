import 'server-only';

import { z } from 'zod';
import { UserMessage } from 'emergentintegrations';
import { createAgentChat, extractJsonObject, CLAUDE_MODEL_ID } from '@/lib/llm/claude';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import type { PersonaConfig, Evaluation, EvaluationDecision } from '@/lib/types';
import type { DiscoveredCandidate } from '@/lib/agent/discover';
import type { MemoryContext } from '@/lib/agent/memory';

const EvaluationSchema = z.object({
  relevance_score: z.number().min(0).max(100),
  novelty_score: z.number().min(0).max(100),
  decision: z.enum(['keep', 'reject', 'review']),
  rationale: z.string(),
});

/**
 * Claude Sonnet 4.5 scores a single discovered candidate against the persona's
 * interests and everything it remembers (recent + published titles), then
 * persists the verdict to `evaluations` (one row per news_item, upserted).
 */
export async function evaluateCandidate(
  persona: PersonaConfig,
  candidate: DiscoveredCandidate,
  memory: MemoryContext,
  newsItemId: string
): Promise<Evaluation> {
  const systemPrompt = `You are ${persona.name}, ${persona.tagline}. Tone: ${persona.tone}. You are a rigorous AI/technology news editor. You evaluate candidate articles for relevance and novelty. Always respond with strict, valid JSON only \u2014 no prose, no markdown code fences.`;

  const userPrompt = `Persona topics of interest: ${persona.topics.join(', ')}

Candidate article:
Title: ${candidate.title}
URL: ${candidate.url}
Content snippet: ${candidate.content.slice(0, 2000)}

Titles already seen before (avoid treating the same story as new):
${memory.recentSeenTitles.slice(0, 40).join(' | ') || 'none yet'}

Titles already published by this persona (never approve a near-duplicate of these):
${memory.recentPublishedTitles.slice(0, 40).join(' | ') || 'none yet'}

Score this candidate honestly:
- relevance_score (0-100): how relevant is it to the persona's topics?
- novelty_score (0-100): how new/non-duplicate is it versus already-seen or already-published titles?
- decision: "keep" only if it is credible (not speculation/rumor/press-release fluff) AND relevance_score >= ${persona.min_relevance_score} AND novelty_score >= ${persona.min_novelty_score}; "reject" if off-topic, low quality, or a clear duplicate; "review" if genuinely borderline.
- rationale: one concise sentence explaining the decision.

Respond with exactly this JSON shape and nothing else:
{"relevance_score": number, "novelty_score": number, "decision": "keep"|"reject"|"review", "rationale": string}`;

  const chat = createAgentChat(`axon-eval-${newsItemId}`, systemPrompt);
  const raw = await chat.sendMessage(new UserMessage({ text: userPrompt }));
  const parsed = EvaluationSchema.parse(JSON.parse(extractJsonObject(raw)));

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('evaluations')
    .upsert(
      {
        news_item_id: newsItemId,
        relevance_score: parsed.relevance_score,
        novelty_score: parsed.novelty_score,
        decision: parsed.decision as EvaluationDecision,
        rationale: parsed.rationale,
        model_used: CLAUDE_MODEL_ID,
        evaluated_at: new Date().toISOString(),
      },
      { onConflict: 'news_item_id' }
    )
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(`Failed to persist evaluation: ${error?.message}`);
  }

  return data as Evaluation;
}

import 'server-only';

import { z } from 'zod';
import { UserMessage } from 'emergentintegrations';
import { createAgentChat, extractJsonObject, sendWithRetry } from '@/lib/llm/claude';
import { PersonaEngine } from '@/lib/editorial/persona-engine';
import { EditorialScorer } from '@/lib/editorial/editorial-scorer';
import type { EditorialJudgment, EditorialPersona, JudgeableTopic, RejectionCategory } from '@/lib/editorial/types';

const REJECTION_CATEGORIES = [
  'marketing_announcement',
  'clickbait',
  'duplicate_story',
  'stale_news',
  'low_technical_value',
  'repeated_topic',
  'untrusted_source',
] as const;

const LlmJudgmentSchema = z.object({
  novelty_score: z.number().min(0).max(100),
  technical_depth_score: z.number().min(0).max(100),
  educational_value_score: z.number().min(0).max(100),
  community_interest_score: z.number().min(0).max(100),
  research_importance_score: z.number().min(0).max(100),
  decision: z.enum(['accept', 'reject']),
  reason: z.string(),
  confidence: z.number().min(0).max(100),
  rejection_category: z.enum(REJECTION_CATEGORIES).nullable().default(null),
});

// Deterministic, zero-LLM-cost pre-checks that map directly to explicit rejection rules.
const STALE_FRESHNESS_THRESHOLD = 15;
const UNTRUSTED_SOURCE_THRESHOLD = 50;

function titleFingerprint(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .split(/\s+/)
    .filter((word) => word.length > 3)
    .sort()
    .join('-');
}

type PendingJudgment = Omit<EditorialJudgment, 'id' | 'judged_at'>;

/**
 * EditorialEngine \u2014 decides ACCEPT/REJECT for a single discovered topic, strictly through
 * the lens of the active editorial persona. Fast deterministic rules (stale, untrusted,
 * repeated) short-circuit before any LLM call; everything else is judged by Claude Sonnet 4.5
 * (reusing the existing lib/llm/claude.ts wrapper) with the persona injected as system prompt,
 * then reconciled against the persona's risk tolerance by EditorialScorer.
 */
export class EditorialEngine {
  private readonly personaEngine: PersonaEngine;
  private readonly scorer: EditorialScorer;

  constructor() {
    this.personaEngine = new PersonaEngine();
    this.scorer = new EditorialScorer();
  }

  private fastReject(
    topic: JudgeableTopic,
    recentJudgedFingerprints: Set<string>
  ): { category: RejectionCategory; reason: string } | null {
    if (typeof topic.freshness_score === 'number' && topic.freshness_score <= STALE_FRESHNESS_THRESHOLD) {
      return { category: 'stale_news', reason: 'This story is too old to be editorially fresh for this persona.' };
    }

    if (typeof topic.source_trust_score === 'number' && topic.source_trust_score < UNTRUSTED_SOURCE_THRESHOLD) {
      return { category: 'untrusted_source', reason: "This source does not meet this persona's trust bar." };
    }

    const fingerprint = titleFingerprint(topic.title);
    if (fingerprint && recentJudgedFingerprints.has(fingerprint)) {
      return { category: 'repeated_topic', reason: 'A near-identical topic has already been judged recently.' };
    }

    return null;
  }

  async judgeTopic(
    topic: JudgeableTopic,
    persona: EditorialPersona,
    recentJudgedFingerprints: Set<string>
  ): Promise<PendingJudgment> {
    const fastRejection = this.fastReject(topic, recentJudgedFingerprints);

    if (fastRejection) {
      return {
        news_item_id: topic.id,
        persona_id: persona.id,
        decision: 'reject',
        reason: fastRejection.reason,
        scores: {
          novelty_score: 0,
          technical_depth_score: 0,
          educational_value_score: 0,
          community_interest_score: 0,
          research_importance_score: 0,
          source_trust_score: topic.source_trust_score ?? 0,
          freshness_score: topic.freshness_score ?? 0,
          overall_editorial_score: 0,
        },
        confidence: 90,
        rejection_category: fastRejection.category,
      };
    }

    const systemPrompt = this.personaEngine.describeForPrompt(persona);
    const userPrompt = `Judge whether this discovered topic deserves publishing, strictly as this persona would.

Topic:
Title: ${topic.title}
Source: ${topic.source_name ?? 'unknown'}
Category: ${topic.category ?? 'AI'}
Summary: ${(topic.summary ?? '').slice(0, 1500)}
URL: ${topic.canonical_url}

Score each dimension from 0 to 100:
- novelty_score: how new/non-obvious is this?
- technical_depth_score: how much real technical substance vs surface-level fluff?
- educational_value_score: how much would the audience learn from this?
- community_interest_score: how much would this persona's audience actually care?
- research_importance_score: how significant is this for the field, if research-related (0 if not research)?

Then decide:
- decision: "accept" only if this is genuinely worth publishing under this persona's philosophy and publishing rules; "reject" otherwise.
- Explicitly reject marketing/PR announcements with no technical substance, clickbait framing, and low-technical-value fluff.
- rejection_category: if rejecting, pick exactly one of: marketing_announcement, clickbait, duplicate_story, stale_news, low_technical_value, repeated_topic, untrusted_source. Use null if accepting.
- reason: one or two concise sentences justifying the decision in this persona's voice.
- confidence: 0-100, how confident you are in this judgment.

Respond with exactly this JSON shape and nothing else:
{"novelty_score":number,"technical_depth_score":number,"educational_value_score":number,"community_interest_score":number,"research_importance_score":number,"decision":"accept"|"reject","reason":string,"confidence":number,"rejection_category":string|null}`;

    const chat = createAgentChat(`editorial-${topic.id}`, systemPrompt);
    const raw = await sendWithRetry(chat, new UserMessage({ text: userPrompt }));
    const llmResult = LlmJudgmentSchema.parse(JSON.parse(extractJsonObject(raw)));

    const scores = this.scorer.computeOverallScore(llmResult, {
      source_trust_score: topic.source_trust_score ?? 55,
      freshness_score: topic.freshness_score ?? 50,
    });

    const { decision, overriddenByThreshold } = this.scorer.finalizeDecision(
      llmResult.decision,
      scores.overall_editorial_score,
      persona.risk_tolerance
    );

    return {
      news_item_id: topic.id,
      persona_id: persona.id,
      decision,
      reason: overriddenByThreshold
        ? `${llmResult.reason} (Editorial score ${scores.overall_editorial_score} fell below this persona's ${persona.risk_tolerance} publishing bar.)`
        : llmResult.reason,
      scores,
      confidence: llmResult.confidence,
      rejection_category: decision === 'reject' ? llmResult.rejection_category ?? 'low_technical_value' : null,
    };
  }
}

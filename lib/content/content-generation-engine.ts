import 'server-only';

import { z } from 'zod';
import { UserMessage } from 'emergentintegrations';
import { createAgentChat, extractJsonObject, CLAUDE_MODEL_ID, sendWithRetry, mapWithConcurrency } from '@/lib/llm/claude';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { PersonaEngine } from '@/lib/editorial/persona-engine';
import { MemoryService } from '@/lib/memory/memory-service';
import type { EditorialPersona } from '@/lib/editorial/types';
import type { AcceptedTopicInput, GeneratedPostRecord } from '@/lib/content/types';

interface AcceptedJudgmentRow {
  news_item_id: string;
  overall_editorial_score: number;
  reason: string;
  news_items:
    | { title: string; summary: string | null; canonical_url: string; category: string | null }
    | { title: string; summary: string | null; canonical_url: string; category: string | null }[]
    | null;
}

function firstRelated<T>(value: T | T[] | null): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

const GeneratedPostSchema = z.object({
  text: z.string().min(50),
  rationale: z.string(),
});

const MIN_CHARS = 280;
const MAX_CHARS = 600;

// Same concurrency cap rationale as TopicEvaluator - avoids a 429 burst against the LLM proxy.
const GENERATION_CONCURRENCY = 3;

/**
 * ContentGenerationEngine \u2014 turns editorially-accepted topics (editorial_judgments where
 * decision='accept') into publish-ready posts. Uses the existing Claude Sonnet 4.5 wrapper
 * (lib/llm/claude.ts) and the same editorial persona (PersonaEngine) for voice consistency,
 * grounded by MemoryService so every post avoids repetition, duplicate topics, and contradicts
 * nothing previously published.
 */
export class ContentGenerationEngine {
  private readonly personaEngine: PersonaEngine;
  private readonly memoryService: MemoryService;

  constructor() {
    this.personaEngine = new PersonaEngine();
    this.memoryService = new MemoryService();
  }

  async generateForAcceptedTopics(limit = 10): Promise<GeneratedPostRecord[]> {
    const persona = await this.personaEngine.ensurePersona();
    const topics = await this.fetchUngeneratedAcceptedTopics(limit);

    if (topics.length === 0) return [];

    const context = await this.memoryService.loadContext(persona.interests);
    const memoryPromptBlock = this.memoryService.buildPromptContext(context);

    const settled = await mapWithConcurrency(topics, GENERATION_CONCURRENCY, (topic) =>
      this.generateOne(topic, persona, memoryPromptBlock)
    );

    const results: GeneratedPostRecord[] = [];
    settled.forEach((result, idx) => {
      if (result.status === 'fulfilled') {
        results.push(result.value);
      } else {
        console.error(`[ContentGenerationEngine] Generation failed for ${topics[idx].news_item_id}`, result.reason);
      }
    });

    return results;
  }

  private async fetchUngeneratedAcceptedTopics(limit: number): Promise<AcceptedTopicInput[]> {
    const supabase = getSupabaseAdmin();

    const { data: acceptedJudgments, error } = await supabase
      .from('editorial_judgments')
      .select('news_item_id, overall_editorial_score, reason, news_items(title, summary, canonical_url, category)')
      .eq('decision', 'accept')
      .order('overall_editorial_score', { ascending: false })
      .limit(limit * 3);

    if (error) {
      throw new Error(`[ContentGenerationEngine] Failed to fetch accepted topics: ${error.message}`);
    }

    const rows = (acceptedJudgments ?? []) as unknown as AcceptedJudgmentRow[];
    const candidateIds = rows.map((row) => row.news_item_id);
    if (candidateIds.length === 0) return [];

    const { data: existingPosts } = await supabase
      .from('generated_posts')
      .select('news_item_id')
      .in('news_item_id', candidateIds);

    const alreadyGenerated = new Set(
      (existingPosts ?? []).map((row: { news_item_id: string | null }) => row.news_item_id)
    );

    return rows
      .filter((row) => !alreadyGenerated.has(row.news_item_id))
      .slice(0, limit)
      .map((row) => {
        const newsItem = firstRelated(row.news_items);
        return {
          news_item_id: row.news_item_id,
          title: newsItem?.title ?? 'Untitled topic',
          summary: newsItem?.summary ?? null,
          canonical_url: newsItem?.canonical_url ?? '',
          category: newsItem?.category ?? null,
          overall_editorial_score: row.overall_editorial_score,
          editorial_reason: row.reason,
        };
      });
  }

  private async generateOne(
    topic: AcceptedTopicInput,
    persona: EditorialPersona,
    memoryPromptBlock: string
  ): Promise<GeneratedPostRecord> {
    // Memory check BEFORE spending an LLM call \u2014 prevents duplicate publishing/similar posts.
    const similarity = await this.memoryService.checkSimilarity(topic.title, topic.summary ?? '');
    if (similarity.isSimilar) {
      return this.persistRejectedDuplicate(topic, similarity);
    }

    const systemPrompt = `${this.personaEngine.describeForPrompt(persona)}
You are now writing a social post, not judging one. Write in exactly one consistent voice \u2014 this persona's voice \u2014 every single time.`;

    const userPrompt = `${memoryPromptBlock}

Write ONE social post about this accepted topic:
Title: ${topic.title}
Category: ${topic.category ?? 'AI'}
Summary: ${(topic.summary ?? '').slice(0, 1500)}
Source: ${topic.canonical_url}
Why this was editorially accepted: ${topic.editorial_reason}

Requirements:
- 280 to 600 characters total, strictly.
- Strong technical insight, not a generic summary.
- Natural human tone, never robotic, never a listicle.
- Do NOT open with any phrase similar to your recent openings listed above.
- Do NOT repeat a theme, phrase, or opinion already covered in your recent published posts above.
- Vary sentence structure from your recent posts.
- rationale: one sentence on why you wrote it this way.

Respond with exactly this JSON shape and nothing else:
{"text": string, "rationale": string}`;

    const chat = createAgentChat(`content-${topic.news_item_id}`, systemPrompt);
    const raw = await sendWithRetry(chat, new UserMessage({ text: userPrompt }));
    const parsed = GeneratedPostSchema.parse(JSON.parse(extractJsonObject(raw)));

    const withinLength = parsed.text.length >= MIN_CHARS && parsed.text.length <= MAX_CHARS;

    return this.persistPost(topic, persona, parsed.text, parsed.rationale, withinLength, similarity.similarityScore);
  }

  private async persistPost(
    topic: AcceptedTopicInput,
    persona: EditorialPersona,
    text: string,
    rationale: string,
    withinLength: boolean,
    similarityScoreChecked: number
  ): Promise<GeneratedPostRecord> {
    const supabase = getSupabaseAdmin();

    const { data, error } = await supabase
      .from('generated_posts')
      .insert({
        news_item_id: topic.news_item_id,
        title: topic.title,
        body: text,
        status: withinLength ? 'published' : 'draft',
        model_used: CLAUDE_MODEL_ID,
        rationale,
        sources: [topic.canonical_url],
        editorial_score: topic.overall_editorial_score,
        memory_reference: {
          persona_id: persona.id,
          similarity_score_checked: similarityScoreChecked,
          category: topic.category,
        },
      })
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(`[ContentGenerationEngine] Failed to persist generated post: ${error?.message}`);
    }

    if (withinLength) {
      const { error: publishError } = await supabase.from('publish_history').insert({
        generated_post_id: data.id,
        platform: 'internal_dashboard',
        status: 'published',
        metadata: { source_url: topic.canonical_url, editorial_score: topic.overall_editorial_score },
      });
      if (publishError) {
        console.error('[ContentGenerationEngine] Failed to log publish_history', publishError);
      }
    }

    return this.mapRow(data);
  }

  private async persistRejectedDuplicate(
    topic: AcceptedTopicInput,
    similarity: { matchedTitle: string | null; similarityScore: number }
  ): Promise<GeneratedPostRecord> {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('generated_posts')
      .insert({
        news_item_id: topic.news_item_id,
        title: topic.title,
        body: '',
        status: 'rejected',
        model_used: CLAUDE_MODEL_ID,
        rationale: `Skipped: ${Math.round(similarity.similarityScore * 100)}% similar to already-published post "${similarity.matchedTitle}".`,
        sources: [topic.canonical_url],
        editorial_score: topic.overall_editorial_score,
        memory_reference: { similarity_score: similarity.similarityScore, matched_title: similarity.matchedTitle },
      })
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(`[ContentGenerationEngine] Failed to persist rejected-duplicate record: ${error?.message}`);
    }

    return this.mapRow(data);
  }

  private mapRow(row: {
    id: string;
    news_item_id: string | null;
    title: string;
    body: string;
    status: 'draft' | 'published' | 'rejected';
    model_used: string | null;
    rationale: string | null;
    sources: string[] | null;
    editorial_score: number | null;
    memory_reference: Record<string, unknown> | null;
    created_at: string;
    updated_at: string;
  }): GeneratedPostRecord {
    return {
      id: row.id,
      news_item_id: row.news_item_id,
      title: row.title,
      body: row.body,
      status: row.status,
      model_used: row.model_used,
      rationale: row.rationale,
      sources: row.sources ?? [],
      editorial_score: row.editorial_score,
      memory_reference: row.memory_reference,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }
}

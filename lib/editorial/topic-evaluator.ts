import 'server-only';

import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { mapWithConcurrency } from '@/lib/llm/claude';
import { PersonaEngine } from '@/lib/editorial/persona-engine';
import { EditorialEngine } from '@/lib/editorial/editorial-engine';
import type { EditorialJudgment, JudgeableTopic } from '@/lib/editorial/types';

// Cap simultaneous Claude calls: the Emergent proxy's concurrency limit is strict
// enough that firing all pending topics at once caused most to be dropped with 429s.
const JUDGMENT_CONCURRENCY = 3;

function titleFingerprint(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .split(/\s+/)
    .filter((word) => word.length > 3)
    .sort()
    .join('-');
}

export interface TopicEvaluatorResult {
  judged: number;
  accepted: number;
  rejected: number;
  judgments: EditorialJudgment[];
}

/**
 * TopicEvaluator \u2014 the entry point for the Editorial Judgment Engine. Reuses Topic
 * Discovery's output (news_items where status='discovered') as read-only input, runs
 * EditorialEngine across all pending topics concurrently, persists judgments to
 * editorial_judgments, and advances news_items.status to 'processed' so topics are
 * never re-judged. Never writes anything back into Topic Discovery's own logic.
 */
export class TopicEvaluator {
  private readonly personaEngine: PersonaEngine;
  private readonly editorialEngine: EditorialEngine;

  constructor() {
    this.personaEngine = new PersonaEngine();
    this.editorialEngine = new EditorialEngine();
  }

  async evaluatePendingTopics(limit = 15): Promise<TopicEvaluatorResult> {
    const supabase = getSupabaseAdmin();
    const persona = await this.personaEngine.ensurePersona();

    const { data: pendingTopics, error: fetchError } = await supabase
      .from('news_items')
      .select('id, canonical_url, title, summary, source_name, published_at, category, freshness_score, source_trust_score, overall_score')
      .eq('status', 'discovered')
      .order('overall_score', { ascending: false })
      .limit(limit);

    if (fetchError) {
      throw new Error(`[TopicEvaluator] Failed to fetch pending topics: ${fetchError.message}`);
    }

    const topics = (pendingTopics ?? []) as JudgeableTopic[];
    if (topics.length === 0) {
      return { judged: 0, accepted: 0, rejected: 0, judgments: [] };
    }

    const recentFingerprints = await this.loadRecentJudgedFingerprints(persona.id);

    const settled = await mapWithConcurrency(topics, JUDGMENT_CONCURRENCY, (topic) =>
      this.editorialEngine.judgeTopic(topic, persona, recentFingerprints)
    );

    const judgmentsToInsert: Array<Omit<EditorialJudgment, 'id' | 'judged_at'>> = [];
    settled.forEach((result, idx) => {
      if (result.status === 'fulfilled') {
        judgmentsToInsert.push(result.value);
      } else {
        console.error(`[TopicEvaluator] Judging failed for topic ${topics[idx].id}`, result.reason);
      }
    });

    const persisted = await this.persistJudgments(judgmentsToInsert);
    await this.markTopicsProcessed(judgmentsToInsert.map((j) => j.news_item_id));

    const accepted = persisted.filter((j) => j.decision === 'accept').length;

    return {
      judged: persisted.length,
      accepted,
      rejected: persisted.length - accepted,
      judgments: persisted,
    };
  }

  private async loadRecentJudgedFingerprints(personaId: string): Promise<Set<string>> {
    const supabase = getSupabaseAdmin();
    const fingerprints = new Set<string>();

    const { data: recentJudgedRows } = await supabase
      .from('editorial_judgments')
      .select('news_item_id')
      .eq('persona_id', personaId)
      .order('judged_at', { ascending: false })
      .limit(200);

    const ids = (recentJudgedRows ?? []).map((row: { news_item_id: string }) => row.news_item_id);
    if (ids.length === 0) return fingerprints;

    const { data: recentNewsRows } = await supabase.from('news_items').select('title').in('id', ids);
    (recentNewsRows ?? []).forEach((row: { title: string }) => {
      const fingerprint = titleFingerprint(row.title);
      if (fingerprint) fingerprints.add(fingerprint);
    });

    return fingerprints;
  }

  private async persistJudgments(judgments: Array<Omit<EditorialJudgment, 'id' | 'judged_at'>>): Promise<EditorialJudgment[]> {
    if (judgments.length === 0) return [];

    const supabase = getSupabaseAdmin();
    const rows = judgments.map((judgment) => ({
      news_item_id: judgment.news_item_id,
      persona_id: judgment.persona_id,
      decision: judgment.decision,
      reason: judgment.reason,
      novelty_score: judgment.scores.novelty_score,
      technical_depth_score: judgment.scores.technical_depth_score,
      educational_value_score: judgment.scores.educational_value_score,
      community_interest_score: judgment.scores.community_interest_score,
      research_importance_score: judgment.scores.research_importance_score,
      source_trust_score: judgment.scores.source_trust_score,
      freshness_score: judgment.scores.freshness_score,
      overall_editorial_score: judgment.scores.overall_editorial_score,
      confidence: judgment.confidence,
      rejection_category: judgment.rejection_category,
      judged_at: new Date().toISOString(),
    }));

    const { data, error } = await supabase
      .from('editorial_judgments')
      .upsert(rows, { onConflict: 'news_item_id,persona_id' })
      .select('*');

    if (error) {
      console.error('[TopicEvaluator] Failed to persist editorial judgments', error);
      throw new Error(`Failed to persist editorial judgments: ${error.message}`);
    }

    return (data ?? []).map(
      (row: {
        id: string;
        news_item_id: string;
        persona_id: string | null;
        decision: 'accept' | 'reject';
        reason: string;
        novelty_score: number;
        technical_depth_score: number;
        educational_value_score: number;
        community_interest_score: number;
        research_importance_score: number;
        source_trust_score: number;
        freshness_score: number;
        overall_editorial_score: number;
        confidence: number;
        rejection_category: EditorialJudgment['rejection_category'];
        judged_at: string;
      }) => ({
        id: row.id,
        news_item_id: row.news_item_id,
        persona_id: row.persona_id,
        decision: row.decision,
        reason: row.reason,
        scores: {
          novelty_score: row.novelty_score,
          technical_depth_score: row.technical_depth_score,
          educational_value_score: row.educational_value_score,
          community_interest_score: row.community_interest_score,
          research_importance_score: row.research_importance_score,
          source_trust_score: row.source_trust_score,
          freshness_score: row.freshness_score,
          overall_editorial_score: row.overall_editorial_score,
        },
        confidence: row.confidence,
        rejection_category: row.rejection_category,
        judged_at: row.judged_at,
      })
    );
  }

  private async markTopicsProcessed(newsItemIds: string[]): Promise<void> {
    if (newsItemIds.length === 0) return;
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from('news_items').update({ status: 'processed' }).in('id', newsItemIds);
    if (error) {
      console.error('[TopicEvaluator] Failed to mark topics processed', error);
    }
  }
}

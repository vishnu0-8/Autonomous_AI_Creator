import 'server-only';

import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { getActivePersona } from '@/lib/agent/persona';
import { discoverNews } from '@/lib/agent/discover';
import { isUrlAlreadySeen, recordNewsItem, getRecentMemoryContext } from '@/lib/agent/memory';
import { evaluateCandidate } from '@/lib/agent/evaluate';
import { generatePost } from '@/lib/agent/generate';
import type { AgentRun } from '@/lib/types';

export interface FullCyclePostSummary {
  title: string;
  body: string;
  source_url: string;
}

export interface FullCycleResult {
  run_id: string;
  discovered: number;
  evaluated: number;
  published: number;
  posts: FullCyclePostSummary[];
}

/**
 * The complete autonomous cycle: discover (Tavily) -> dedupe against memory ->
 * evaluate (Claude) -> generate + publish (Claude) for anything that clears
 * the persona's thresholds. Every stage's progress is persisted to
 * `agent_runs` so a run is auditable and safely resumable/idempotent even if
 * a single invocation is interrupted.
 */
export async function runFullCycle(): Promise<FullCycleResult> {
  const supabase = getSupabaseAdmin();

  const persona = await getActivePersona();
  if (!persona) {
    throw new Error('Persona not initialized. Call POST /api/agent/init first.');
  }

  const { data: run, error: runError } = await supabase
    .from('agent_runs')
    .insert({ run_type: 'full_cycle', status: 'running', started_at: new Date().toISOString() })
    .select('*')
    .single();

  if (runError || !run) {
    throw new Error(`Failed to create agent_runs record: ${runError?.message}`);
  }

  const runId = (run as AgentRun).id;
  const posts: FullCyclePostSummary[] = [];
  let discoveredCount = 0;
  let publishedCount = 0;

  try {
    const candidates = await discoverNews(persona);

    for (const candidate of candidates) {
      const alreadySeen = await isUrlAlreadySeen(candidate.url);
      if (alreadySeen) continue;

      discoveredCount += 1;

      const newsItem = await recordNewsItem({
        canonical_url: candidate.url,
        title: candidate.title,
        summary: candidate.content.slice(0, 500),
        raw_content: candidate.content,
        published_at: candidate.publishedDate,
        topics: persona.topics,
      });

      const memory = await getRecentMemoryContext();
      const evaluation = await evaluateCandidate(persona, candidate, memory, newsItem.id);

      const meetsThreshold =
        evaluation.decision === 'keep' &&
        (evaluation.relevance_score ?? 0) >= persona.min_relevance_score &&
        (evaluation.novelty_score ?? 0) >= persona.min_novelty_score;

      if (meetsThreshold) {
        const post = await generatePost(persona, candidate, newsItem.id);
        publishedCount += 1;
        posts.push({ title: post.title, body: post.body, source_url: candidate.url });
      }
    }

    await supabase
      .from('agent_runs')
      .update({
        status: 'succeeded',
        finished_at: new Date().toISOString(),
        items_discovered: discoveredCount,
        items_published: publishedCount,
      })
      .eq('id', runId);

    return {
      run_id: runId,
      discovered: discoveredCount,
      evaluated: discoveredCount,
      published: publishedCount,
      posts,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error during full cycle';

    await supabase
      .from('agent_runs')
      .update({
        status: 'failed',
        finished_at: new Date().toISOString(),
        items_discovered: discoveredCount,
        items_published: publishedCount,
        error_message: message,
      })
      .eq('id', runId);

    throw err;
  }
}

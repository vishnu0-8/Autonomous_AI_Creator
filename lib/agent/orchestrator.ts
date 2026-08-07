import 'server-only';

import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { getActivePersona } from '@/lib/agent/persona';
import { discoverNews, type DiscoveredCandidate } from '@/lib/agent/discover';
import { isUrlAlreadySeen, recordNewsItem, getRecentMemoryContext } from '@/lib/agent/memory';
import { evaluateCandidate } from '@/lib/agent/evaluate';
import { generatePost } from '@/lib/agent/generate';
import type { AgentRun, Evaluation } from '@/lib/types';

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

function meetsPublishThreshold(persona: { min_relevance_score: number; min_novelty_score: number }, evaluation: Evaluation): boolean {
  return (
    evaluation.decision === 'keep' &&
    (evaluation.relevance_score ?? 0) >= persona.min_relevance_score &&
    (evaluation.novelty_score ?? 0) >= persona.min_novelty_score
  );
}

/**
 * The complete autonomous cycle: discover (Tavily) -> dedupe against memory ->
 * evaluate (Claude, in parallel) -> generate + publish (Claude, in parallel)
 * for anything that clears the persona's thresholds. Every stage's progress
 * is persisted to `agent_runs` so a run is auditable and safely resumable.
 *
 * Evaluation and generation are parallelized across candidates (Promise.allSettled)
 * rather than run sequentially: with N candidates, wall-clock time is roughly
 * max(single Claude call) instead of N * (single Claude call), which keeps a
 * typical run well under common gateway timeouts. A single candidate's failure
 * never aborts the rest of the run.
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
  let discoveredCount = 0;
  let publishedCount = 0;

  try {
    const candidates = await discoverNews(persona);

    // Phase 1: dedupe + record (sequential, but cheap DB-only operations).
    const newCandidates: Array<{ candidate: DiscoveredCandidate; newsItemId: string }> = [];
    for (const candidate of candidates) {
      const alreadySeen = await isUrlAlreadySeen(candidate.url);
      if (alreadySeen) continue;

      const newsItem = await recordNewsItem({
        canonical_url: candidate.url,
        title: candidate.title,
        summary: candidate.content.slice(0, 500),
        raw_content: candidate.content,
        published_at: candidate.publishedDate,
        topics: persona.topics,
      });

      newCandidates.push({ candidate, newsItemId: newsItem.id });
    }

    discoveredCount = newCandidates.length;

    // Phase 2: evaluate all new candidates concurrently against one shared memory snapshot.
    const memory = discoveredCount > 0 ? await getRecentMemoryContext() : { recentSeenTitles: [], recentPublishedTitles: [] };

    const evaluationSettled = await Promise.allSettled(
      newCandidates.map(({ candidate, newsItemId }) => evaluateCandidate(persona, candidate, memory, newsItemId))
    );

    const toPublish: Array<{ candidate: DiscoveredCandidate; newsItemId: string }> = [];
    evaluationSettled.forEach((result, idx) => {
      if (result.status === 'rejected') {
        console.error(`Evaluation failed for ${newCandidates[idx].candidate.url}:`, result.reason);
        return;
      }
      if (meetsPublishThreshold(persona, result.value)) {
        toPublish.push(newCandidates[idx]);
      }
    });

    // Phase 3: generate + publish concurrently for everything that cleared the bar.
    const generationSettled = await Promise.allSettled(
      toPublish.map(({ candidate, newsItemId }) => generatePost(persona, candidate, newsItemId))
    );

    const posts: FullCyclePostSummary[] = [];
    generationSettled.forEach((result, idx) => {
      if (result.status === 'rejected') {
        console.error(`Generation failed for ${toPublish[idx].candidate.url}:`, result.reason);
        return;
      }
      posts.push({ title: result.value.title, body: result.value.body, source_url: toPublish[idx].candidate.url });
    });

    publishedCount = posts.length;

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

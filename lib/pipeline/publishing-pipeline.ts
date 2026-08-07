import 'server-only';

import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { TopicDiscoveryService } from '@/lib/discovery/topic-discovery-service';
import { TopicEvaluator } from '@/lib/editorial/topic-evaluator';
import { ContentGenerationEngine } from '@/lib/content/content-generation-engine';

export interface PublishingCycleResult {
  run_id: string;
  discovered: number;
  judged: number;
  accepted: number;
  rejected: number;
  published: number;
}

/**
 * The complete autonomous workflow: Topic Discovery -> Editorial Judgment (which internally
 * consults Memory Context) -> Content Generation -> Store -> available on the Feed API.
 * This is purely an orchestrator over EXISTING, already-implemented services \u2014 it contains
 * no discovery/evaluation/generation logic of its own, and never touches those modules' files.
 * Every run is logged to the existing `agent_runs` table (run_type='full_cycle', already a
 * valid value) so scheduled runs share the same audit trail as manual ones.
 */
export async function runPublishingCycle(): Promise<PublishingCycleResult> {
  const supabase = getSupabaseAdmin();

  const { data: run, error: runError } = await supabase
    .from('agent_runs')
    .insert({
      run_type: 'full_cycle',
      status: 'running',
      started_at: new Date().toISOString(),
      metadata: { trigger: 'scheduler' },
    })
    .select('*')
    .single();

  if (runError || !run) {
    throw new Error(`[PublishingPipeline] Failed to create agent_runs record: ${runError?.message}`);
  }

  try {
    const discovery = await new TopicDiscoveryService().discoverTopics();
    const judgment = await new TopicEvaluator().evaluatePendingTopics();
    const generated = await new ContentGenerationEngine().generateForAcceptedTopics();

    const published = generated.filter((post) => post.status === 'published').length;

    await supabase
      .from('agent_runs')
      .update({
        status: 'succeeded',
        finished_at: new Date().toISOString(),
        items_discovered: discovery.totalAfterDedup,
        items_published: published,
      })
      .eq('id', run.id);

    return {
      run_id: run.id,
      discovered: discovery.totalAfterDedup,
      judged: judgment.judged,
      accepted: judgment.accepted,
      rejected: judgment.rejected,
      published,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error during publishing cycle';

    await supabase
      .from('agent_runs')
      .update({ status: 'failed', finished_at: new Date().toISOString(), error_message: message })
      .eq('id', run.id);

    throw err;
  }
}

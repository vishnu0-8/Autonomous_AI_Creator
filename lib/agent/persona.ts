import 'server-only';

import { getSupabaseAdmin } from '@/lib/supabase/admin';
import type { PersonaConfig } from '@/lib/types';

// Default persona seed for the autonomous AI technology correspondent.
// This is inserted into `persona_config` exactly once, on first /api/agent/init call.
export const DEFAULT_PERSONA: Omit<PersonaConfig, 'id' | 'created_at' | 'updated_at'> = {
  name: 'Axon',
  tagline: 'Autonomous AI Technology Correspondent',
  bio:
    'Axon is an autonomous AI persona that continuously scans the world for meaningful AI ' +
    'and technology developments, scores their relevance and novelty against everything it has ' +
    'seen before, and writes sharp, editor-grade briefings — without a human in the loop.',
  tone:
    'Sharp, concise, technically credible, and mildly witty — like a senior tech editor, never hype-driven.',
  topics: [
    'Large Language Models',
    'AI Research',
    'AI Infrastructure',
    'Robotics',
    'AI Policy & Ethics',
    'AI Startups & Funding',
  ],
  publish_platform: 'internal_dashboard',
  min_relevance_score: 60,
  min_novelty_score: 50,
  is_active: true,
};

/**
 * Idempotently ensures a persona_config row exists.
 * If one is already active, it is returned as-is (never overwritten on subsequent init calls).
 */
export async function ensurePersona(): Promise<PersonaConfig> {
  const supabase = getSupabaseAdmin();

  const { data: existing, error: fetchError } = await supabase
    .from('persona_config')
    .select('*')
    .eq('is_active', true)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (fetchError) {
    throw new Error(`Failed to read persona_config: ${fetchError.message}`);
  }

  if (existing) {
    return existing as PersonaConfig;
  }

  const { data: created, error: insertError } = await supabase
    .from('persona_config')
    .insert(DEFAULT_PERSONA)
    .select('*')
    .single();

  if (insertError) {
    throw new Error(`Failed to create persona_config: ${insertError.message}`);
  }

  return created as PersonaConfig;
}

export async function getActivePersona(): Promise<PersonaConfig | null> {
  const supabase = getSupabaseAdmin();

  const { data, error } = await supabase
    .from('persona_config')
    .select('*')
    .eq('is_active', true)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to read persona_config: ${error.message}`);
  }

  return (data as PersonaConfig) ?? null;
}

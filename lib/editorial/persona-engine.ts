import 'server-only';

import { getSupabaseAdmin } from '@/lib/supabase/admin';
import type { EditorialPersona } from '@/lib/editorial/types';

// Default editorial persona seed. Distinct from the "Axon" content-generation persona
// (lib/agent/persona.ts / persona_config) \u2014 this persona governs ACCEPT/REJECT judgment,
// not content drafting.
const DEFAULT_EDITORIAL_PERSONA: Omit<EditorialPersona, 'id' | 'created_at' | 'updated_at'> = {
  name: 'The Signal',
  domain: 'Artificial Intelligence & Emerging Technology',
  writing_style: 'Analytical, precise, evidence-driven. Always explains why a story matters, not just what happened.',
  tone: 'Confident, measured, occasionally dry-witted. Never sensational.',
  audience: 'AI engineers, researchers, and technical decision-makers who want substance over hype.',
  editorial_philosophy:
    'Cover what changes how people build or think about AI \u2014 not what merely generates clicks. ' +
    'Prefer primary sources, real benchmarks, and shipped work over announcements and speculation.',
  interests: [
    'Large language models',
    'AI agents and autonomous systems',
    'Open source AI',
    'AI research breakthroughs',
    'AI infrastructure and compute',
    'AI safety and security',
  ],
  publishing_rules: [
    'Never accept unverified rumors or speculation.',
    'Never accept pure marketing/PR announcements with no technical substance.',
    'Never accept a topic that repeats one already judged recently.',
    'Always prefer primary sources (labs, papers, official repos) over secondary blogs.',
    'Flag anything security- or safety-related for extra scrutiny rather than dismissing it.',
  ],
  opinion_style: 'States a clear point of view on significance, but attributes claims to sources rather than asserting them as fact.',
  risk_tolerance: 'moderate',
  is_active: true,
};

/** Owns the editorial persona's identity and renders it into every judgment prompt. */
export class PersonaEngine {
  async ensurePersona(): Promise<EditorialPersona> {
    const existing = await this.getActivePersona();
    if (existing) return existing;

    const supabase = getSupabaseAdmin();
    const { data: created, error: insertError } = await supabase
      .from('editorial_personas')
      .insert(DEFAULT_EDITORIAL_PERSONA)
      .select('*')
      .single();

    if (insertError || !created) {
      throw new Error(`[PersonaEngine] Failed to create editorial_personas row: ${insertError?.message}`);
    }

    return created as EditorialPersona;
  }

  async getActivePersona(): Promise<EditorialPersona | null> {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('editorial_personas')
      .select('*')
      .eq('is_active', true)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (error) {
      throw new Error(`[PersonaEngine] Failed to read editorial_personas: ${error.message}`);
    }

    return (data as EditorialPersona) ?? null;
  }

  /** Renders the persona's full editorial identity as the system prompt for every judgment call. */
  describeForPrompt(persona: EditorialPersona): string {
    return `You are "${persona.name}", the editorial judgment voice for a ${persona.domain} publication. You alone decide what is worth publishing.
Writing style: ${persona.writing_style}
Tone: ${persona.tone}
Audience: ${persona.audience}
Editorial philosophy: ${persona.editorial_philosophy}
Core interests: ${persona.interests.join(', ')}
Opinion style: ${persona.opinion_style}
Risk tolerance: ${persona.risk_tolerance} (conservative = reject anything borderline; bold = give benefit of the doubt on borderline technical merit, but NEVER on trust or duplication).
Publishing rules you must strictly enforce:
${persona.publishing_rules.map((rule) => `- ${rule}`).join('\n')}
Always respond with strict, valid JSON only \u2014 no prose, no markdown code fences.`;
  }
}

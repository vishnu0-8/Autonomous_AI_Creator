import 'server-only';

import { UserMessage } from 'emergentintegrations';
import { createAgentChat, extractJsonObject, CLAUDE_MODEL_ID } from '@/lib/llm/claude';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import type { PersonaConfig, GeneratedPost } from '@/lib/types';
import type { DiscoveredCandidate } from '@/lib/agent/discover';

/**
 * Claude Sonnet 4.5 drafts a publish-ready briefing for a candidate that has
 * already passed evaluation (decision = 'keep'), then immediately publishes
 * it to the single supported platform for this MVP: the internal dashboard.
 */
export async function generatePost(
  persona: PersonaConfig,
  candidate: DiscoveredCandidate,
  newsItemId: string
): Promise<GeneratedPost> {
  const systemPrompt = `You are ${persona.name}, ${persona.tagline}. Bio: ${persona.bio} Tone: ${persona.tone} Write publish-ready briefings. Never hedge, never mention you are an AI, never add disclaimers.`;

  const userPrompt = `Write a short, punchy briefing (2-3 short paragraphs, under 160 words total) about this news item for an audience of AI/technology professionals. Include a compelling one-line title.

Source title: ${candidate.title}
Source URL: ${candidate.url}
Source content: ${candidate.content.slice(0, 2500)}

Respond with exactly this JSON shape and nothing else:
{"title": string, "body": string}`;

  const chat = createAgentChat(`axon-gen-${newsItemId}`, systemPrompt);
  const raw = await chat.sendMessage(new UserMessage({ text: userPrompt }));
  const parsed = JSON.parse(extractJsonObject(raw)) as { title: string; body: string };

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('generated_posts')
    .insert({
      news_item_id: newsItemId,
      title: parsed.title,
      body: parsed.body,
      status: 'published',
      model_used: CLAUDE_MODEL_ID,
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(`Failed to persist generated post: ${error?.message}`);
  }

  const post = data as GeneratedPost;

  const { error: publishError } = await supabase.from('publish_history').insert({
    generated_post_id: post.id,
    platform: persona.publish_platform,
    status: 'published',
    metadata: { source_url: candidate.url, source_title: candidate.title },
  });

  if (publishError) {
    throw new Error(`Failed to log publish_history: ${publishError.message}`);
  }

  return post;
}

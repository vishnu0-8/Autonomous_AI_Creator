// Content Generation Engine \u2014 shared types.

export interface AcceptedTopicInput {
  news_item_id: string;
  title: string;
  summary: string | null;
  canonical_url: string;
  category: string | null;
  overall_editorial_score: number;
  editorial_reason: string;
}

export type GeneratedPostStatus = 'draft' | 'published' | 'rejected';

/** Mirrors the (additively extended) generated_posts table. */
export interface GeneratedPostRecord {
  id: string;
  news_item_id: string | null;
  title: string;
  body: string; // the post "text"
  status: GeneratedPostStatus;
  model_used: string | null;
  rationale: string | null;
  sources: string[];
  editorial_score: number | null;
  memory_reference: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

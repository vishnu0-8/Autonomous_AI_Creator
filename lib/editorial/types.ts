// Editorial Judgment Engine + Persona Engine — shared types.
// Self-contained module. Reuses news_items (Topic Discovery) as read-only input
// and lib/llm/claude.ts (existing Claude Sonnet 4.5 wrapper) for judgment reasoning.

export type RiskTolerance = 'conservative' | 'moderate' | 'bold';

export interface EditorialPersona {
  id: string;
  name: string;
  domain: string;
  writing_style: string | null;
  tone: string | null;
  audience: string | null;
  editorial_philosophy: string | null;
  interests: string[];
  publishing_rules: string[];
  opinion_style: string | null;
  risk_tolerance: RiskTolerance;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type EditorialDecision = 'accept' | 'reject';

export type RejectionCategory =
  | 'marketing_announcement'
  | 'clickbait'
  | 'duplicate_story'
  | 'stale_news'
  | 'low_technical_value'
  | 'repeated_topic'
  | 'untrusted_source';

export interface EditorialScores {
  novelty_score: number;
  technical_depth_score: number;
  educational_value_score: number;
  community_interest_score: number;
  research_importance_score: number;
  source_trust_score: number;
  freshness_score: number;
  overall_editorial_score: number;
}

/** Raw structured output expected from the LLM judgment call, before threshold reconciliation. */
export interface LlmJudgmentOutput {
  novelty_score: number;
  technical_depth_score: number;
  educational_value_score: number;
  community_interest_score: number;
  research_importance_score: number;
  decision: EditorialDecision;
  reason: string;
  confidence: number;
  rejection_category: RejectionCategory | null | undefined;
}

export interface EditorialJudgment {
  id: string;
  news_item_id: string;
  persona_id: string | null;
  decision: EditorialDecision;
  reason: string;
  scores: EditorialScores;
  confidence: number;
  rejection_category: RejectionCategory | null;
  judged_at: string;
}

/** Minimal shape of a news_items row this engine needs \u2014 reads Topic Discovery's output, never writes to it except advancing `status`. */
export interface JudgeableTopic {
  id: string;
  canonical_url: string;
  title: string;
  summary: string | null;
  source_name: string | null;
  published_at: string | null;
  category: string | null;
  freshness_score: number | null;
  source_trust_score: number | null;
  overall_score: number | null;
}

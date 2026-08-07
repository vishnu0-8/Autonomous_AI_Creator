// Shared domain types for the Autonomous AI Creator ("Axon") persona system.
// These map 1:1 to the Supabase schema defined in supabase/migrations/0001_init_schema.sql

export interface PersonaConfig {
  id: string;
  name: string;
  tagline: string | null;
  bio: string | null;
  tone: string | null;
  topics: string[];
  publish_platform: string;
  min_relevance_score: number;
  min_novelty_score: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface NewsItem {
  id: string;
  canonical_url: string;
  title: string;
  source_name: string | null;
  author: string | null;
  published_at: string | null;
  summary: string | null;
  raw_content: string | null;
  topics: string[];
  discovered_at: string;
  created_at: string;
  updated_at: string;
}

export type EvaluationDecision = 'unreviewed' | 'keep' | 'reject' | 'review';

export interface Evaluation {
  id: string;
  news_item_id: string;
  relevance_score: number | null;
  novelty_score: number | null;
  decision: EvaluationDecision;
  rationale: string | null;
  model_used: string | null;
  evaluated_at: string;
}

export type PostStatus = 'draft' | 'published' | 'rejected';

export interface GeneratedPost {
  id: string;
  news_item_id: string | null;
  title: string;
  body: string;
  status: PostStatus;
  model_used: string | null;
  created_at: string;
  updated_at: string;
}

export interface PublishRecord {
  id: string;
  generated_post_id: string;
  platform: string;
  status: 'published' | 'failed';
  published_at: string;
  metadata: Record<string, unknown>;
}

export type AgentRunType = 'init' | 'discover' | 'evaluate' | 'generate' | 'full_cycle';
export type AgentRunStatus = 'running' | 'succeeded' | 'failed';

export interface AgentRun {
  id: string;
  run_type: AgentRunType;
  status: AgentRunStatus;
  started_at: string;
  finished_at: string | null;
  items_discovered: number;
  items_published: number;
  error_message: string | null;
  metadata: Record<string, unknown>;
}

export interface SystemChecks {
  supabase: 'connected' | 'error';
  tavily: 'configured' | 'missing';
  llm: 'configured' | 'missing';
}

export interface AgentStatusResponse {
  initialized: boolean;
  persona: PersonaConfig | null;
  last_run: AgentRun | null;
  stats: {
    news_discovered: number;
    posts_published: number;
  };
  checks: SystemChecks;
}

export interface AgentInitResponse {
  status: 'initialized';
  persona: PersonaConfig;
  run_id: string;
  checks: SystemChecks;
}

export interface AgentRunResponse {
  status: 'completed';
  run_id: string;
  discovered: number;
  evaluated: number;
  published: number;
  posts: Array<{ title: string; body: string; source_url: string }>;
}

export interface PostsListResponse {
  posts: GeneratedPost[];
}

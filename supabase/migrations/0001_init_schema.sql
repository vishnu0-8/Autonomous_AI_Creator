-- Autonomous AI Creator ("Axon") — initial schema
-- Run this once in Supabase Dashboard -> SQL Editor -> New Query -> Run

create extension if not exists pgcrypto;

-- Persona configuration (single active row for the MVP)
create table if not exists public.persona_config (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  tagline text,
  bio text,
  tone text,
  topics text[] not null default '{}',
  publish_platform text not null default 'internal_dashboard',
  min_relevance_score numeric(5,2) not null default 60,
  min_novelty_score numeric(5,2) not null default 50,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Raw discovered news (long-term memory of everything seen)
create table if not exists public.news_items (
  id uuid primary key default gen_random_uuid(),
  canonical_url text not null unique,
  title text not null,
  source_name text,
  author text,
  published_at timestamptz,
  summary text,
  raw_content text,
  topics text[] not null default '{}',
  discovered_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Claude's relevance/novelty scoring of each news item
create table if not exists public.evaluations (
  id uuid primary key default gen_random_uuid(),
  news_item_id uuid not null references public.news_items(id) on delete cascade,
  relevance_score numeric(5,2),
  novelty_score numeric(5,2),
  decision text not null default 'unreviewed' check (decision in ('unreviewed', 'keep', 'reject', 'review')),
  rationale text,
  model_used text,
  evaluated_at timestamptz not null default now(),
  unique (news_item_id)
);

-- Drafted / published content
create table if not exists public.generated_posts (
  id uuid primary key default gen_random_uuid(),
  news_item_id uuid references public.news_items(id) on delete set null,
  title text not null,
  body text not null,
  status text not null default 'draft' check (status in ('draft', 'published', 'rejected')),
  model_used text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Publish attempts/outcomes (internal dashboard for now, extensible to more platforms later)
create table if not exists public.publish_history (
  id uuid primary key default gen_random_uuid(),
  generated_post_id uuid not null references public.generated_posts(id) on delete cascade,
  platform text not null default 'internal_dashboard',
  status text not null check (status in ('published', 'failed')),
  published_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb
);

-- Every autonomous agent execution (init, discover, evaluate, generate, full_cycle)
create table if not exists public.agent_runs (
  id uuid primary key default gen_random_uuid(),
  run_type text not null check (run_type in ('init', 'discover', 'evaluate', 'generate', 'full_cycle')),
  status text not null default 'running' check (status in ('running', 'succeeded', 'failed')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  items_discovered integer not null default 0,
  items_published integer not null default 0,
  error_message text,
  metadata jsonb not null default '{}'::jsonb
);

create index if not exists news_items_published_at_idx on public.news_items (published_at desc);
create index if not exists evaluations_news_item_idx on public.evaluations (news_item_id);
create index if not exists generated_posts_status_idx on public.generated_posts (status, created_at desc);
create index if not exists publish_history_post_idx on public.publish_history (generated_post_id);
create index if not exists agent_runs_started_idx on public.agent_runs (started_at desc);

-- RLS is enabled for defense-in-depth. All access in this MVP goes through the
-- server-only service_role client in lib/supabase/admin.ts, which bypasses RLS by design.
alter table public.persona_config enable row level security;
alter table public.news_items enable row level security;
alter table public.evaluations enable row level security;
alter table public.generated_posts enable row level security;
alter table public.publish_history enable row level security;
alter table public.agent_runs enable row level security;

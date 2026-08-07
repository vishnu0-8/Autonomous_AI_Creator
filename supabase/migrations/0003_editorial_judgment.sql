-- Editorial Judgment Engine + Persona Engine — new tables only.
-- Run once in Supabase Dashboard -> SQL Editor -> New Query -> Run.
-- Purely additive: does NOT alter news_items, evaluations, persona_config, generated_posts,
-- publish_history, or agent_runs in any way. Those tables/pipelines are untouched and unaffected.

create table if not exists public.editorial_personas (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  domain text not null,
  writing_style text,
  tone text,
  audience text,
  editorial_philosophy text,
  interests text[] not null default '{}',
  publishing_rules text[] not null default '{}',
  opinion_style text,
  risk_tolerance text not null default 'moderate' check (risk_tolerance in ('conservative', 'moderate', 'bold')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.editorial_judgments (
  id uuid primary key default gen_random_uuid(),
  news_item_id uuid not null references public.news_items(id) on delete cascade,
  persona_id uuid references public.editorial_personas(id) on delete set null,
  decision text not null check (decision in ('accept', 'reject')),
  reason text not null,
  novelty_score numeric(5,2),
  technical_depth_score numeric(5,2),
  educational_value_score numeric(5,2),
  community_interest_score numeric(5,2),
  research_importance_score numeric(5,2),
  source_trust_score numeric(5,2),
  freshness_score numeric(5,2),
  overall_editorial_score numeric(5,2),
  confidence numeric(5,2),
  rejection_category text check (rejection_category in (
    'marketing_announcement', 'clickbait', 'duplicate_story', 'stale_news',
    'low_technical_value', 'repeated_topic', 'untrusted_source'
  )),
  judged_at timestamptz not null default now(),
  unique (news_item_id, persona_id)
);

create index if not exists editorial_judgments_news_item_idx on public.editorial_judgments (news_item_id);
create index if not exists editorial_judgments_decision_idx on public.editorial_judgments (decision, judged_at desc);
create index if not exists editorial_judgments_persona_idx on public.editorial_judgments (persona_id);

alter table public.editorial_personas enable row level security;
alter table public.editorial_judgments enable row level security;

-- Autonomous Publishing Pipeline — Scheduler state (ONE new table).
-- Justified: no existing table models persisted scheduler config/lock state — this is not
-- a duplicate of anything. agent_runs.run_type='full_cycle' (already an allowed value) is
-- reused as-is for scheduled pipeline runs, so agent_runs itself needs NO change.
-- Does not alter news_items, evaluations, persona_config, editorial_personas,
-- editorial_judgments, generated_posts, or publish_history in any way.
-- Run once in Supabase Dashboard -> SQL Editor -> New Query -> Run.

create table if not exists public.scheduler_state (
  id uuid primary key default gen_random_uuid(),
  is_enabled boolean not null default true,
  interval_minutes integer not null default 240,
  last_run_id uuid references public.agent_runs(id) on delete set null,
  last_run_at timestamptz,
  next_run_at timestamptz not null default now(),
  is_running boolean not null default false,
  lock_acquired_at timestamptz,
  consecutive_failures integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.scheduler_state enable row level security;

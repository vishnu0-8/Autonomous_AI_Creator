-- Content Generation Engine — additive columns on the EXISTING generated_posts table.
-- Per the reuse-first database rule: no new table created. Extends the table the old
-- content pipeline (lib/agent/generate.ts) already writes to; that code is untouched and
-- unaffected since it never references these new columns.
-- Run once in Supabase Dashboard -> SQL Editor -> New Query -> Run.

alter table public.generated_posts
  add column if not exists rationale text,
  add column if not exists sources jsonb not null default '[]'::jsonb,
  add column if not exists editorial_score numeric(5,2),
  add column if not exists memory_reference jsonb not null default '{}'::jsonb;

create index if not exists generated_posts_editorial_score_idx on public.generated_posts (editorial_score desc);

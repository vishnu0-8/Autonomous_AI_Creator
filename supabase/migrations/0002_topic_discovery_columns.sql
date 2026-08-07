-- Autonomous Topic Discovery Engine — additive columns on the existing news_items table.
-- Run this once in Supabase Dashboard -> SQL Editor -> New Query -> Run.
-- Purely additive: does not touch any existing table, column, row, or constraint,
-- and does not affect the existing publishing pipeline (POST /api/agent/run etc).

alter table public.news_items
  add column if not exists category text,
  add column if not exists freshness_score numeric(5,2),
  add column if not exists trend_score numeric(5,2),
  add column if not exists relevance_score numeric(5,2),
  add column if not exists source_trust_score numeric(5,2),
  add column if not exists overall_score numeric(5,2),
  add column if not exists status text not null default 'discovered';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'news_items_status_check'
  ) then
    alter table public.news_items
      add constraint news_items_status_check
      check (status in ('discovered', 'duplicate', 'rejected', 'processed'));
  end if;
end $$;

create index if not exists news_items_category_idx on public.news_items (category);
create index if not exists news_items_overall_score_idx on public.news_items (overall_score desc);

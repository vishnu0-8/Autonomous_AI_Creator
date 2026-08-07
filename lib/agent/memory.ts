import 'server-only';

import { getSupabaseAdmin } from '@/lib/supabase/admin';
import type { NewsItem } from '@/lib/types';

/** Long-term episodic memory: has this exact URL ever been discovered before? */
export async function isUrlAlreadySeen(canonicalUrl: string): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('news_items')
    .select('id')
    .eq('canonical_url', canonicalUrl)
    .maybeSingle();

  if (error) {
    throw new Error(`Memory lookup failed: ${error.message}`);
  }

  return Boolean(data);
}

export interface NewsItemInput {
  canonical_url: string;
  title: string;
  source_name?: string | null;
  author?: string | null;
  published_at?: string | null;
  summary?: string | null;
  raw_content?: string | null;
  topics?: string[];
}

/** Idempotently records a discovered article \u2014 the permanent record of everything Axon has ever seen. */
export async function recordNewsItem(item: NewsItemInput): Promise<NewsItem> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('news_items')
    .upsert(
      {
        canonical_url: item.canonical_url,
        title: item.title,
        source_name: item.source_name ?? null,
        author: item.author ?? null,
        published_at: item.published_at ?? null,
        summary: item.summary ?? null,
        raw_content: item.raw_content ?? null,
        topics: item.topics ?? [],
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'canonical_url' }
    )
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(`Failed to record news item: ${error?.message}`);
  }

  return data as NewsItem;
}

export interface MemoryContext {
  recentSeenTitles: string[];
  recentPublishedTitles: string[];
}

/** Recall strategy: recent titles are injected into evaluation prompts so Claude never repeats itself. */
export async function getRecentMemoryContext(limit = 30): Promise<MemoryContext> {
  const supabase = getSupabaseAdmin();

  const { data: recentNews } = await supabase
    .from('news_items')
    .select('title')
    .order('discovered_at', { ascending: false })
    .limit(limit);

  const { data: recentPosts } = await supabase
    .from('generated_posts')
    .select('title')
    .eq('status', 'published')
    .order('created_at', { ascending: false })
    .limit(limit);

  return {
    recentSeenTitles: (recentNews ?? []).map((row: { title: string }) => row.title),
    recentPublishedTitles: (recentPosts ?? []).map((row: { title: string }) => row.title),
  };
}

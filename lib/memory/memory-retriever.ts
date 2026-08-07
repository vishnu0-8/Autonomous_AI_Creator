import 'server-only';

import { getSupabaseAdmin } from '@/lib/supabase/admin';
import type { RecentPublishedPost, RecentRejectedTopic, RecurringTheme } from '@/lib/memory/types';

interface RejectedJudgmentRow {
  news_item_id: string;
  reason: string;
  rejection_category: string | null;
  judged_at: string;
  news_items: { title: string } | { title: string }[] | null;
}

interface AcceptedJudgmentCategoryRow {
  news_items: { category: string | null } | { category: string | null }[] | null;
}

function firstRelated<T>(value: T | T[] | null): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

/**
 * Read-only access to everything the agent remembers \u2014 previously published topics,
 * previously rejected topics, writing history, editorial decisions, and recurring themes.
 * Reuses generated_posts + editorial_judgments (joined to news_items) exclusively; adds no storage.
 */
export class MemoryRetriever {
  async getRecentPublishedPosts(limit = 20): Promise<RecentPublishedPost[]> {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('generated_posts')
      .select('id, title, body, news_item_id, created_at')
      .eq('status', 'published')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) throw new Error(`[MemoryRetriever] Failed to load published posts: ${error.message}`);
    return (data ?? []) as RecentPublishedPost[];
  }

  async getRecentRejectedTopics(limit = 30): Promise<RecentRejectedTopic[]> {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('editorial_judgments')
      .select('news_item_id, reason, rejection_category, judged_at, news_items(title)')
      .eq('decision', 'reject')
      .order('judged_at', { ascending: false })
      .limit(limit);

    if (error) throw new Error(`[MemoryRetriever] Failed to load rejected topics: ${error.message}`);

    return ((data ?? []) as unknown as RejectedJudgmentRow[]).map((row) => ({
      news_item_id: row.news_item_id,
      title: firstRelated(row.news_items)?.title ?? 'Unknown topic',
      rejection_category: row.rejection_category,
      reason: row.reason,
      judged_at: row.judged_at,
    }));
  }

  /** Recurring themes = categories of topics accepted repeatedly \u2014 derived on the fly, no new storage. */
  async getRecurringThemes(limit = 50): Promise<RecurringTheme[]> {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('editorial_judgments')
      .select('news_items(category)')
      .eq('decision', 'accept')
      .order('judged_at', { ascending: false })
      .limit(limit);

    if (error) throw new Error(`[MemoryRetriever] Failed to load recurring themes: ${error.message}`);

    const counts = new Map<string, number>();
    ((data ?? []) as unknown as AcceptedJudgmentCategoryRow[]).forEach((row) => {
      const category = firstRelated(row.news_items)?.category ?? 'AI';
      counts.set(category, (counts.get(category) ?? 0) + 1);
    });

    return Array.from(counts.entries())
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count);
  }

  /** First few words of each recent post, used to keep new openings varied (writing-style memory). */
  async getRecentOpeningPhrases(limit = 15): Promise<string[]> {
    const posts = await this.getRecentPublishedPosts(limit);
    return posts.map((post) => post.body.trim().split(/\s+/).slice(0, 8).join(' '));
  }
}

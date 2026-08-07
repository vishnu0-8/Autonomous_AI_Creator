import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase/admin';

interface RelatedNewsItem {
  title?: string;
  category?: string | null;
}

function firstRelated<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

// Read-only aggregation endpoint that powers the dashboard. Purely additive: queries existing
// tables directly (same pattern as the Feed API) and does not modify or call into any engine
// (Discovery/Editorial/Memory/Content/Scheduler) or existing route file.
export async function GET() {
  try {
    const supabase = getSupabaseAdmin();

    const [
      personaRes,
      schedulerRes,
      newsItemsRes,
      recentTopicsRes,
      judgmentsRes,
      recentDecisionsRes,
      acceptedCategoriesRes,
      contentStatusRes,
      timelineRes,
      latestPostsRes,
    ] = await Promise.all([
      supabase.from('editorial_personas').select('*').eq('is_active', true).order('created_at', { ascending: true }).limit(1).maybeSingle(),
      supabase.from('scheduler_state').select('*').order('created_at', { ascending: true }).limit(1).maybeSingle(),
      supabase.from('news_items').select('category, status'),
      supabase
        .from('news_items')
        .select('title, source_name, category, overall_score, discovered_at, status')
        .order('discovered_at', { ascending: false })
        .limit(8),
      supabase.from('editorial_judgments').select('decision'),
      supabase
        .from('editorial_judgments')
        .select('decision, reason, rejection_category, overall_editorial_score, confidence, judged_at, news_items(title, category)')
        .order('judged_at', { ascending: false })
        .limit(8),
      supabase.from('editorial_judgments').select('news_items(category)').eq('decision', 'accept').limit(200),
      supabase.from('generated_posts').select('status'),
      supabase
        .from('agent_runs')
        .select('id, run_type, status, started_at, finished_at, items_discovered, items_published, error_message, metadata')
        .order('started_at', { ascending: false })
        .limit(15),
      supabase
        .from('generated_posts')
        .select('id, body, rationale, sources, editorial_score, created_at')
        .eq('status', 'published')
        .order('created_at', { ascending: false })
        .limit(6),
    ]);

    const newsItems = newsItemsRes.data ?? [];
    const discoveryByCategory = new Map<string, number>();
    let pending = 0;
    let processed = 0;
    newsItems.forEach((row: { category: string | null; status: string }) => {
      const category = row.category ?? 'Uncategorized';
      discoveryByCategory.set(category, (discoveryByCategory.get(category) ?? 0) + 1);
      if (row.status === 'discovered') pending += 1;
      if (row.status === 'processed') processed += 1;
    });

    const judgments = judgmentsRes.data ?? [];
    const accepted = judgments.filter((j: { decision: string }) => j.decision === 'accept').length;
    const rejected = judgments.filter((j: { decision: string }) => j.decision === 'reject').length;

    const recurringThemes = new Map<string, number>();
    (acceptedCategoriesRes.data ?? []).forEach((row: { news_items: RelatedNewsItem | RelatedNewsItem[] | null }) => {
      const category = firstRelated(row.news_items)?.category ?? 'AI';
      recurringThemes.set(category, (recurringThemes.get(category) ?? 0) + 1);
    });

    const contentRows = contentStatusRes.data ?? [];
    const contentCounts = { published: 0, draft: 0, rejected: 0 };
    contentRows.forEach((row: { status: 'draft' | 'published' | 'rejected' }) => {
      contentCounts[row.status] += 1;
    });

    return NextResponse.json({
      systemHealth: {
        supabase: 'connected',
        tavily: process.env.TAVILY_API_KEY ? 'configured' : 'missing',
        llm: process.env.EMERGENT_LLM_KEY ? 'configured' : 'missing',
      },
      persona: personaRes.data ?? null,
      scheduler: schedulerRes.data ?? null,
      discovery: {
        total: newsItems.length,
        pending,
        processed,
        byCategory: Array.from(discoveryByCategory.entries()).map(([category, count]) => ({ category, count })),
        recentTopics: recentTopicsRes.data ?? [],
      },
      editorial: {
        totalJudged: judgments.length,
        accepted,
        rejected,
        recentDecisions: (recentDecisionsRes.data ?? []).map((row: any) => ({
          title: firstRelated<RelatedNewsItem>(row.news_items)?.title ?? 'Unknown topic',
          category: firstRelated<RelatedNewsItem>(row.news_items)?.category ?? null,
          decision: row.decision,
          reason: row.reason,
          rejectionCategory: row.rejection_category,
          overallScore: row.overall_editorial_score,
          confidence: row.confidence,
          judgedAt: row.judged_at,
        })),
      },
      memory: {
        publishedCount: contentCounts.published,
        rejectedRememberedCount: rejected,
        recurringThemes: Array.from(recurringThemes.entries()).map(([category, count]) => ({ category, count })),
      },
      content: contentCounts,
      timeline: timelineRes.data ?? [],
      latestPosts: (latestPostsRes.data ?? []).map((row: any) => ({
        id: row.id,
        createdAt: row.created_at,
        text: row.body,
        rationale: row.rationale,
        sources: row.sources ?? [],
        editorialScore: row.editorial_score,
      })),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to load dashboard overview';
    console.error('[GET /api/dashboard/overview] failed:', error);
    return NextResponse.json({ error: 'Failed to load dashboard overview', details: message }, { status: 500 });
  }
}

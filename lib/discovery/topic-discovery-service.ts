import 'server-only';

import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { TavilyService } from '@/lib/discovery/tavily-service';
import { RSSService, DEFAULT_RSS_FEEDS } from '@/lib/discovery/rss-service';
import { TopicNormalizer } from '@/lib/discovery/normalizer';
import { DuplicateDetector } from '@/lib/discovery/duplicate-detector';
import { categorizeTopic } from '@/lib/discovery/categorizer';
import { computeScores } from '@/lib/discovery/scoring';
import type { DiscoveredTopic, RawDiscoveredItem, TopicDiscoveryResult } from '@/lib/discovery/types';

// Query set deliberately spans all 9 required categories for broad coverage.
const DEFAULT_TAVILY_QUERIES = [
  'latest AI, LLM, and machine learning news',
  'AI agents, autonomous systems and robotics news',
  'open source AI models and developer tools news',
  'AI security, safety and research breakthroughs',
  'AI infrastructure, chips and compute news',
];

// If Tavily returns fewer raw items than this, RSS fallback sources are automatically engaged too.
const MIN_RESULTS_BEFORE_FALLBACK = 6;

export interface TopicDiscoveryOptions {
  queries?: string[];
  maxResultsPerQuery?: number;
  /** Skip Tavily entirely and go straight to RSS \u2014 useful for testing the fallback path. */
  forceRss?: boolean;
}

/**
 * TopicDiscoveryService \u2014 the single entry point for autonomous AI/technology
 * topic discovery. Orchestrates: Tavily (primary) -> automatic RSS fallback ->
 * normalize -> deduplicate -> categorize -> score -> persist to `news_items`.
 *
 * Intentionally decoupled from lib/agent/* (persona/memory/publish pipeline):
 * this module only discovers and scores topics, it never evaluates, generates,
 * or publishes content.
 */
export class TopicDiscoveryService {
  private readonly tavilyService: TavilyService | null;
  private readonly rssService: RSSService;
  private readonly normalizer: TopicNormalizer;
  private readonly duplicateDetector: DuplicateDetector;

  constructor() {
    try {
      this.tavilyService = new TavilyService();
    } catch (error) {
      console.warn('[TopicDiscoveryService] Tavily unavailable at construction time, will rely on RSS fallback only', error);
      this.tavilyService = null;
    }
    this.rssService = new RSSService();
    this.normalizer = new TopicNormalizer();
    this.duplicateDetector = new DuplicateDetector();
  }

  async discoverTopics(options: TopicDiscoveryOptions = {}): Promise<TopicDiscoveryResult> {
    const queries = options.queries ?? DEFAULT_TAVILY_QUERIES;
    const maxResultsPerQuery = options.maxResultsPerQuery ?? 6;

    let rawItems: RawDiscoveredItem[] = [];
    let tavilyUsed = false;
    let rssUsed = false;

    if (this.tavilyService && !options.forceRss) {
      try {
        rawItems = await this.tavilyService.searchMultiple(queries, maxResultsPerQuery);
        tavilyUsed = rawItems.length > 0;
        console.info(`[TopicDiscoveryService] Tavily returned ${rawItems.length} raw item(s)`);
      } catch (error) {
        console.error('[TopicDiscoveryService] Tavily failed entirely, falling back to RSS', error);
      }
    }

    if (options.forceRss || rawItems.length < MIN_RESULTS_BEFORE_FALLBACK) {
      console.info('[TopicDiscoveryService] Engaging automatic RSS fallback sources');
      const rssItems = await this.rssService.fetchAll(DEFAULT_RSS_FEEDS);
      rssUsed = rssItems.length > 0;
      console.info(`[TopicDiscoveryService] RSS fallback returned ${rssItems.length} raw item(s)`);
      rawItems = [...rawItems, ...rssItems];
    }

    const totalRawItems = rawItems.length;

    const normalized = this.normalizer.normalizeAll(rawItems);
    const deduped = this.duplicateDetector.dedupe(normalized);

    const topics: DiscoveredTopic[] = deduped.map((item, index) => ({
      ...item,
      category: categorizeTopic(item.title, item.summary),
      scores: computeScores(item, index),
      status: 'discovered' as const,
    }));

    await this.persistTopics(topics);

    return {
      topics,
      tavilyUsed,
      rssUsed,
      totalRawItems,
      totalAfterDedup: deduped.length,
    };
  }

  /** Idempotent upsert by canonical_url. Deliberately omits `status` from the payload so an
   *  already-processed item (e.g. later published by the existing pipeline) is never reset
   *  back to 'discovered' on a repeat discovery run. */
  private async persistTopics(topics: DiscoveredTopic[]): Promise<void> {
    if (topics.length === 0) return;

    const supabase = getSupabaseAdmin();
    const rows = topics.map((topic) => ({
      canonical_url: topic.url,
      title: topic.title,
      source_name: topic.source,
      published_at: topic.publishedAt,
      summary: topic.summary,
      category: topic.category,
      freshness_score: topic.scores.freshness_score,
      trend_score: topic.scores.trend_score,
      relevance_score: topic.scores.relevance_score,
      source_trust_score: topic.scores.source_trust_score,
      overall_score: topic.scores.overall_score,
      updated_at: new Date().toISOString(),
    }));

    const { error } = await supabase.from('news_items').upsert(rows, { onConflict: 'canonical_url' });

    if (error) {
      console.error('[TopicDiscoveryService] Failed to persist discovered topics', error);
      throw new Error(`Failed to persist discovered topics: ${error.message}`);
    }
  }
}

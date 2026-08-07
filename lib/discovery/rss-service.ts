import 'server-only';

import Parser from 'rss-parser';
import type { RawDiscoveredItem } from '@/lib/discovery/types';

export interface RssFeedConfig {
  name: string;
  url: string;
}

/** Automatic-fallback sources, used only when Tavily is unavailable or underperforms. */
export const DEFAULT_RSS_FEEDS: RssFeedConfig[] = [
  { name: 'OpenAI Blog', url: 'https://openai.com/blog/rss.xml' },
  { name: 'Anthropic News', url: 'https://www.anthropic.com/news/rss.xml' },
  { name: 'Google AI Blog', url: 'https://blog.google/technology/ai/rss/' },
  { name: 'Hacker News', url: 'https://hnrss.org/newest?q=AI+OR+LLM+OR+robotics&count=20' },
  { name: 'TechCrunch', url: 'https://techcrunch.com/category/artificial-intelligence/feed/' },
  { name: 'GitHub Trending', url: 'https://mshibanami.github.io/GitHubTrendingRSS/daily/all.xml' },
];

/**
 * Automatic fallback discovery source. Each feed is fetched independently with
 * retry + timeout; a broken/renamed feed URL never breaks the other feeds or
 * the overall discovery run \u2014 it is logged and skipped (graceful degradation).
 */
export class RSSService {
  private readonly parser: Parser;

  constructor(timeoutMs = 8000) {
    this.parser = new Parser({ timeout: timeoutMs });
  }

  async fetchFeed(feed: RssFeedConfig, attempt = 1): Promise<RawDiscoveredItem[]> {
    try {
      const parsed = await this.parser.parseURL(feed.url);

      return (parsed.items ?? [])
        .slice(0, 15)
        .map((item) => ({
          title: item.title?.trim() ?? 'Untitled',
          url: item.link ?? '',
          summary: (item.contentSnippet ?? item.summary ?? item.content ?? '').slice(0, 500),
          source: feed.name,
          sourceType: 'rss' as const,
          publishedAt: item.isoDate ?? item.pubDate ?? null,
        }))
        .filter((item) => Boolean(item.url) && item.title !== 'Untitled');
    } catch (error) {
      if (attempt < 2) {
        console.warn(`[RSSService] ${feed.name} failed on attempt ${attempt}, retrying`, error);
        await new Promise((resolve) => setTimeout(resolve, 500));
        return this.fetchFeed(feed, attempt + 1);
      }
      console.error(`[RSSService] ${feed.name} failed permanently, skipping this source`, error);
      return [];
    }
  }

  /** Fetches all configured feeds concurrently; failures are isolated per-feed. */
  async fetchAll(feeds: RssFeedConfig[] = DEFAULT_RSS_FEEDS): Promise<RawDiscoveredItem[]> {
    const settled = await Promise.allSettled(feeds.map((feed) => this.fetchFeed(feed)));
    const items: RawDiscoveredItem[] = [];
    settled.forEach((result) => {
      if (result.status === 'fulfilled') items.push(...result.value);
    });
    return items;
  }
}

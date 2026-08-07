import 'server-only';

import { tavily } from '@tavily/core';
import type { RawDiscoveredItem } from '@/lib/discovery/types';

/**
 * Primary discovery source. Wraps @tavily/core with retry/backoff on transient
 * failures. Throws only after exhausting retries, so callers (TopicDiscoveryService)
 * can catch and engage the RSS fallback.
 */
export class TavilyService {
  private readonly apiKey: string;

  constructor(apiKey?: string) {
    const key = apiKey ?? process.env.TAVILY_API_KEY;
    if (!key) {
      throw new Error('Missing TAVILY_API_KEY environment variable');
    }
    this.apiKey = key;
  }

  async search(query: string, maxResults = 8, attempt = 1): Promise<RawDiscoveredItem[]> {
    const client = tavily({ apiKey: this.apiKey });

    try {
      const response = await client.search(query, {
        topic: 'news',
        timeRange: 'week',
        searchDepth: 'basic',
        maxResults,
        includeAnswer: false,
      });

      return response.results.map((result) => ({
        title: result.title,
        url: result.url,
        summary: (result.content ?? '').slice(0, 500),
        source: 'Tavily',
        sourceType: 'tavily' as const,
        publishedAt: result.publishedDate ?? null,
        rawScore: result.score,
      }));
    } catch (error) {
      if (attempt < 3) {
        const backoffMs = attempt * 750;
        console.warn(`[TavilyService] search("${query}") failed on attempt ${attempt}, retrying in ${backoffMs}ms`, error);
        await new Promise((resolve) => setTimeout(resolve, backoffMs));
        return this.search(query, maxResults, attempt + 1);
      }
      console.error(`[TavilyService] search("${query}") failed permanently after ${attempt} attempts`, error);
      throw error;
    }
  }

  /** Runs several queries concurrently; a single query's permanent failure never blocks the others. */
  async searchMultiple(queries: string[], maxResultsPerQuery = 6): Promise<RawDiscoveredItem[]> {
    const settled = await Promise.allSettled(queries.map((query) => this.search(query, maxResultsPerQuery)));

    const items: RawDiscoveredItem[] = [];
    settled.forEach((result, idx) => {
      if (result.status === 'fulfilled') {
        items.push(...result.value);
      } else {
        console.error(`[TavilyService] query "${queries[idx]}" failed permanently`, result.reason);
      }
    });

    return items;
  }
}

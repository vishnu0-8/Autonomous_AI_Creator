import 'server-only';

import { tavily } from '@tavily/core';
import type { PersonaConfig } from '@/lib/types';

export interface DiscoveredCandidate {
  title: string;
  url: string;
  content: string;
  publishedDate: string | null;
  score: number;
}

/**
 * Uses Tavily's news-focused search to autonomously discover fresh candidates
 * across the persona's topics of interest. This is the agent's only window
 * onto the live web \u2014 no other search mechanism is used at runtime.
 */
export async function discoverNews(persona: PersonaConfig, maxResults = 8): Promise<DiscoveredCandidate[]> {
  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey) {
    throw new Error('Missing TAVILY_API_KEY environment variable');
  }

  const client = tavily({ apiKey });
  const query = `Latest breaking news and developments in ${persona.topics.join(', ')}`;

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
    content: result.content,
    publishedDate: result.publishedDate ?? null,
    score: result.score,
  }));
}

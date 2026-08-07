import 'server-only';

import type { DiscoveryScores, RawDiscoveredItem } from '@/lib/discovery/types';

const SOURCE_TRUST_TABLE: Record<string, number> = {
  'openai blog': 95,
  'anthropic news': 95,
  'google ai blog': 93,
  tavily: 65,
  'hacker news': 75,
  techcrunch: 80,
  'github trending': 78,
};

const DOMAIN_TRUST_TABLE: Record<string, number> = {
  'openai.com': 95,
  'anthropic.com': 95,
  'deepmind.google': 93,
  'blog.google': 90,
  'arxiv.org': 92,
  'techcrunch.com': 80,
  'theverge.com': 82,
  'wired.com': 82,
  'venturebeat.com': 78,
  'arstechnica.com': 82,
  'news.ycombinator.com': 75,
  'github.com': 78,
  'nytimes.com': 85,
  'reuters.com': 88,
  'bloomberg.com': 86,
};

const AI_TERMS = ['ai', 'artificial intelligence', 'machine learning', 'llm', 'model', 'neural', 'gpt', 'agent', 'robot', 'deep learning', 'algorithm'];

function freshnessScore(publishedAt: string | null): number {
  if (!publishedAt) return 50;
  const publishedMs = new Date(publishedAt).getTime();
  if (Number.isNaN(publishedMs)) return 50;

  const ageHours = (Date.now() - publishedMs) / (1000 * 60 * 60);
  if (ageHours <= 6) return 100;
  if (ageHours <= 24) return 90;
  if (ageHours <= 72) return 70;
  if (ageHours <= 168) return 50;
  if (ageHours <= 720) return 25;
  return 10;
}

function trendScore(item: RawDiscoveredItem, indexInBatch: number): number {
  if (typeof item.rawScore === 'number') {
    return Math.round(Math.min(1, Math.max(0, item.rawScore)) * 100);
  }
  return Math.max(20, 90 - indexInBatch * 4);
}

function relevanceScore(title: string, summary: string): number {
  const text = `${title} ${summary}`.toLowerCase();
  const hits = AI_TERMS.reduce((count, term) => (text.includes(term) ? count + 1 : count), 0);
  return Math.min(100, 30 + hits * 10);
}

function sourceTrustScore(source: string, url: string): number {
  const bySource = SOURCE_TRUST_TABLE[source.toLowerCase()];
  if (bySource) return bySource;

  try {
    const hostname = new URL(url).hostname.replace(/^www\./, '');
    if (DOMAIN_TRUST_TABLE[hostname]) return DOMAIN_TRUST_TABLE[hostname];
  } catch {
    // invalid URL - fall through to default
  }

  return 55;
}

/** Deterministic 0-100 scoring across four dimensions, plus a weighted overall score. */
export function computeScores(item: RawDiscoveredItem, indexInBatch = 0): DiscoveryScores {
  const freshness_score = freshnessScore(item.publishedAt);
  const trend_score = trendScore(item, indexInBatch);
  const relevance_score = relevanceScore(item.title, item.summary);
  const source_trust_score = sourceTrustScore(item.source, item.url);

  const overall_score = Math.round(
    freshness_score * 0.25 + trend_score * 0.2 + relevance_score * 0.35 + source_trust_score * 0.2
  );

  return { freshness_score, trend_score, relevance_score, source_trust_score, overall_score };
}

// Autonomous Topic Discovery Engine — shared types.
// Self-contained module: does not depend on lib/agent/* (persona/memory/publishing pipeline).

export type TopicCategory =
  | 'AI'
  | 'LLMs'
  | 'Agents'
  | 'Robotics'
  | 'Open Source'
  | 'AI Security'
  | 'Research'
  | 'Developer Tools'
  | 'Infrastructure';

export type DiscoverySourceType = 'tavily' | 'rss';

/** A single item as returned by a raw provider (Tavily or an RSS feed), before normalization. */
export interface RawDiscoveredItem {
  title: string;
  url: string;
  summary: string;
  source: string;
  sourceType: DiscoverySourceType;
  publishedAt: string | null;
  /** Provider-native relevance/ranking signal, if any (e.g. Tavily's 0-1 result score). */
  rawScore?: number;
}

export interface DiscoveryScores {
  freshness_score: number;
  trend_score: number;
  relevance_score: number;
  source_trust_score: number;
  overall_score: number;
}

export interface DiscoveredTopic extends RawDiscoveredItem {
  category: TopicCategory;
  scores: DiscoveryScores;
  status: 'discovered';
}

export interface TopicDiscoveryResult {
  topics: DiscoveredTopic[];
  tavilyUsed: boolean;
  rssUsed: boolean;
  totalRawItems: number;
  totalAfterDedup: number;
}

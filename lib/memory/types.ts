// Memory Engine \u2014 shared types.
// Deliberately reuses existing tables only (generated_posts, editorial_judgments,
// editorial_personas via news_items join) \u2014 no new tables/columns for memory itself.

export interface RecentPublishedPost {
  id: string;
  title: string;
  body: string;
  news_item_id: string | null;
  created_at: string;
}

export interface RecentRejectedTopic {
  news_item_id: string;
  title: string;
  rejection_category: string | null;
  reason: string;
  judged_at: string;
}

export interface RecurringTheme {
  category: string;
  count: number;
}

export interface MemoryContext {
  recentPublishedPosts: RecentPublishedPost[];
  recentRejectedTopics: RecentRejectedTopic[];
  recentOpeningPhrases: string[];
  recurringThemes: RecurringTheme[];
  personaInterests: string[];
}

export interface SimilarityResult {
  isSimilar: boolean;
  matchedPostId: string | null;
  matchedTitle: string | null;
  similarityScore: number;
}

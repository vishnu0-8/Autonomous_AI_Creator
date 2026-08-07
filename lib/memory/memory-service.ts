import 'server-only';

import { MemoryRetriever } from '@/lib/memory/memory-retriever';
import { SimilarityChecker } from '@/lib/memory/similarity-checker';
import { ContextBuilder } from '@/lib/memory/context-builder';
import type { MemoryContext, RecentPublishedPost, SimilarityResult } from '@/lib/memory/types';

/**
 * MemoryService \u2014 the single facade other engines should depend on. Wraps MemoryRetriever
 * (reads), SimilarityChecker (duplicate/repetition detection), and ContextBuilder (prompt
 * composition) so ContentGenerationEngine never talks to Supabase directly for memory concerns.
 */
export class MemoryService {
  private readonly retriever: MemoryRetriever;
  private readonly similarityChecker: SimilarityChecker;
  private readonly contextBuilder: ContextBuilder;
  private cachedPublishedPosts: RecentPublishedPost[] | null = null;

  constructor() {
    this.retriever = new MemoryRetriever();
    this.similarityChecker = new SimilarityChecker();
    this.contextBuilder = new ContextBuilder();
  }

  private async getPublishedPostsCached(): Promise<RecentPublishedPost[]> {
    if (!this.cachedPublishedPosts) {
      this.cachedPublishedPosts = await this.retriever.getRecentPublishedPosts(30);
    }
    return this.cachedPublishedPosts;
  }

  async loadContext(personaInterests: string[]): Promise<MemoryContext> {
    const [recentPublishedPosts, recentRejectedTopics, recurringThemes, recentOpeningPhrases] = await Promise.all([
      this.getPublishedPostsCached(),
      this.retriever.getRecentRejectedTopics(30),
      this.retriever.getRecurringThemes(50),
      this.retriever.getRecentOpeningPhrases(15),
    ]);

    return { recentPublishedPosts, recentRejectedTopics, recurringThemes, recentOpeningPhrases, personaInterests };
  }

  buildPromptContext(context: MemoryContext): string {
    return this.contextBuilder.build(context);
  }

  async checkSimilarity(candidateTitle: string, candidateSummary: string): Promise<SimilarityResult> {
    const published = await this.getPublishedPostsCached();
    return this.similarityChecker.checkAgainstPublished(candidateTitle, candidateSummary, published);
  }
}

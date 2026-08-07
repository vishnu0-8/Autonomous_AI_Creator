import 'server-only';

import type { RecentPublishedPost, SimilarityResult } from '@/lib/memory/types';

const SIMILARITY_THRESHOLD = 0.45;

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .split(/\s+/)
      .filter((word) => word.length > 3)
  );
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const word of a) {
    if (b.has(word)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/** Detects duplicate/near-duplicate content against everything already published \u2014 prevents duplicate publishing, similar posts, and content repetition. */
export class SimilarityChecker {
  checkAgainstPublished(
    candidateTitle: string,
    candidateSummary: string,
    publishedPosts: RecentPublishedPost[]
  ): SimilarityResult {
    const candidateTokens = tokenize(`${candidateTitle} ${candidateSummary}`);

    let best: SimilarityResult = { isSimilar: false, matchedPostId: null, matchedTitle: null, similarityScore: 0 };

    for (const post of publishedPosts) {
      const postTokens = tokenize(`${post.title} ${post.body}`);
      const score = jaccardSimilarity(candidateTokens, postTokens);
      if (score > best.similarityScore) {
        best = { isSimilar: score >= SIMILARITY_THRESHOLD, matchedPostId: post.id, matchedTitle: post.title, similarityScore: score };
      }
    }

    return best;
  }
}

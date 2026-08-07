import 'server-only';

import type { MemoryContext } from '@/lib/memory/types';

/** Composes the full memory context into one prompt block injected before every content-generation call. */
export class ContextBuilder {
  build(context: MemoryContext): string {
    const themesLine =
      context.recurringThemes.slice(0, 5).map((t) => `${t.category} (${t.count})`).join(', ') || 'none yet';
    const rejectedLine = context.recentRejectedTopics.slice(0, 10).map((t) => t.title).join(' | ') || 'none yet';
    const openingsBlock =
      context.recentOpeningPhrases.slice(0, 10).map((p) => `- "${p}..."`).join('\n') || '- none yet';
    const publishedTitlesLine =
      context.recentPublishedPosts.slice(0, 10).map((p) => p.title).join(' | ') || 'none yet';

    return `MEMORY CONTEXT (use this to stay consistent and avoid repetition):
Recurring themes you've covered often: ${themesLine}
Recently rejected topics (never revisit these as if they were new): ${rejectedLine}
Recently published post titles (never repeat these topics or their core opinion): ${publishedTitlesLine}
Recent post openings \u2014 you MUST start this new post differently from every single one of these:
${openingsBlock}
Long-term interests: ${context.personaInterests.join(', ')}`;
  }
}

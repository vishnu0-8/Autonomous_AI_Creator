import { NextResponse } from 'next/server';
import { ContentGenerationEngine } from '@/lib/content/content-generation-engine';

// Isolated verification endpoint for the Content Generation Engine module.
// Deliberately separate from app/api/[[...path]]/route.ts, app/api/discovery/run/route.ts,
// and app/api/editorial/run/route.ts.
export async function POST() {
  try {
    const engine = new ContentGenerationEngine();
    const posts = await engine.generateForAcceptedTopics();

    return NextResponse.json({
      status: 'completed',
      generated: posts.length,
      posts: posts.map((post) => ({
        id: post.id,
        text: post.body,
        rationale: post.rationale,
        sources: post.sources,
        createdAt: post.created_at,
        editorialScore: post.editorial_score,
        memoryReference: post.memory_reference,
        status: post.status,
      })),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Content generation failed';
    console.error('[POST /api/content/generate] failed:', error);
    return NextResponse.json({ error: 'Content generation failed', details: message }, { status: 500 });
  }
}

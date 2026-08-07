import { NextResponse } from 'next/server';
import { TopicDiscoveryService } from '@/lib/discovery/topic-discovery-service';

// Isolated verification endpoint for the Topic Discovery Engine module.
// Deliberately separate from app/api/[[...path]]/route.ts so the existing
// catch-all API (agent/init, agent/status, agent/run, posts) is untouched.
export async function POST() {
  try {
    const service = new TopicDiscoveryService();
    const result = await service.discoverTopics();

    return NextResponse.json({
      status: 'completed',
      totalRawItems: result.totalRawItems,
      totalAfterDedup: result.totalAfterDedup,
      tavilyUsed: result.tavilyUsed,
      rssUsed: result.rssUsed,
      topics: result.topics,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Topic discovery failed';
    console.error('[POST /api/discovery/run] failed:', error);
    return NextResponse.json({ error: 'Topic discovery failed', details: message }, { status: 500 });
  }
}

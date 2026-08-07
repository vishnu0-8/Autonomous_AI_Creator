import { NextResponse } from 'next/server';
import { TopicEvaluator } from '@/lib/editorial/topic-evaluator';

// Isolated verification endpoint for the Editorial Judgment Engine module.
// Deliberately separate from app/api/[[...path]]/route.ts and app/api/discovery/run/route.ts.
export async function POST() {
  try {
    const evaluator = new TopicEvaluator();
    const result = await evaluator.evaluatePendingTopics();
    return NextResponse.json({ status: 'completed', ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Editorial judgment failed';
    console.error('[POST /api/editorial/run] failed:', error);
    return NextResponse.json({ error: 'Editorial judgment failed', details: message }, { status: 500 });
  }
}

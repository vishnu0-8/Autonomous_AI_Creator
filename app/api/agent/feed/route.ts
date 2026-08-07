import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase/admin';

// GET /api/agent/feed \u2014 the public autonomous-publishing feed.
// Isolated route file; does not modify app/api/[[...path]]/route.ts or any other existing API.
export async function GET(request: NextRequest) {
  try {
    const limitParam = request.nextUrl.searchParams.get('limit');
    const limit = Math.min(Math.max(Number(limitParam) || 50, 1), 200);

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('generated_posts')
      .select('id, body, rationale, sources, editorial_score, memory_reference, created_at')
      .eq('status', 'published')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      return NextResponse.json({ error: 'Failed to load feed', details: error.message }, { status: 500 });
    }

    const posts = (data ?? []).map((row) => ({
      id: row.id,
      createdAt: row.created_at,
      text: row.body,
      rationale: row.rationale,
      sources: row.sources ?? [],
      editorialScore: row.editorial_score,
      memoryReference: row.memory_reference,
    }));

    return NextResponse.json({ posts });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to load feed';
    console.error('[GET /api/agent/feed] failed:', error);
    return NextResponse.json({ error: 'Failed to load feed', details: message }, { status: 500 });
  }
}

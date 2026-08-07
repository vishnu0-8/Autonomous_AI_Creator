import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { ensurePersona, getActivePersona } from '@/lib/agent/persona';
import type { AgentRun, SystemChecks } from '@/lib/types';

function handleCORS(response: NextResponse) {
  response.headers.set('Access-Control-Allow-Origin', process.env.CORS_ORIGINS || '*');
  response.headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  response.headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  response.headers.set('Access-Control-Allow-Credentials', 'true');
  return response;
}

export async function OPTIONS() {
  return handleCORS(new NextResponse(null, { status: 200 }));
}

function getSystemChecks(): SystemChecks {
  return {
    supabase: 'connected',
    tavily: process.env.TAVILY_API_KEY ? 'configured' : 'missing',
    llm: process.env.EMERGENT_LLM_KEY ? 'configured' : 'missing',
  };
}

// POST /api/agent/init
// Idempotently initializes the autonomous persona: ensures a persona_config row exists,
// logs an agent_runs record, and reports the health of every required integration.
async function handleAgentInit() {
  const supabase = getSupabaseAdmin();
  const startedAt = new Date().toISOString();

  const { data: run, error: runInsertError } = await supabase
    .from('agent_runs')
    .insert({ run_type: 'init', status: 'running', started_at: startedAt })
    .select('*')
    .single();

  if (runInsertError || !run) {
    return handleCORS(
      NextResponse.json(
        { error: 'Failed to create agent_runs record', details: runInsertError?.message },
        { status: 500 }
      )
    );
  }

  try {
    const persona = await ensurePersona();

    await supabase
      .from('agent_runs')
      .update({ status: 'succeeded', finished_at: new Date().toISOString() })
      .eq('id', (run as AgentRun).id);

    return handleCORS(
      NextResponse.json({
        status: 'initialized',
        persona,
        run_id: (run as AgentRun).id,
        checks: getSystemChecks(),
      })
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error during initialization';

    await supabase
      .from('agent_runs')
      .update({
        status: 'failed',
        finished_at: new Date().toISOString(),
        error_message: message,
      })
      .eq('id', (run as AgentRun).id);

    return handleCORS(
      NextResponse.json({ error: 'Agent initialization failed', details: message }, { status: 500 })
    );
  }
}

// GET /api/agent/status
// Read-only snapshot of the current persona, last run, and live counters. Used by the dashboard.
async function handleAgentStatus() {
  const supabase = getSupabaseAdmin();

  const persona = await getActivePersona();

  const { data: lastRun } = await supabase
    .from('agent_runs')
    .select('*')
    .order('started_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  const { count: newsCount } = await supabase
    .from('news_items')
    .select('*', { count: 'exact', head: true });

  const { count: postsCount } = await supabase
    .from('generated_posts')
    .select('*', { count: 'exact', head: true })
    .eq('status', 'published');

  return handleCORS(
    NextResponse.json({
      initialized: Boolean(persona),
      persona,
      last_run: lastRun ?? null,
      stats: {
        news_discovered: newsCount ?? 0,
        posts_published: postsCount ?? 0,
      },
      checks: getSystemChecks(),
    })
  );
}

async function handleRoute(request: NextRequest, { params }: { params: Promise<{ path?: string[] }> }) {
  const { path = [] } = await params;
  const route = `/${path.join('/')}`;
  const method = request.method;

  try {
    if (route === '/' && method === 'GET') {
      return handleCORS(NextResponse.json({ message: 'Autonomous AI Creator API', status: 'ok' }));
    }

    if (route === '/agent/init' && method === 'POST') {
      return await handleAgentInit();
    }

    if (route === '/agent/status' && method === 'GET') {
      return await handleAgentStatus();
    }

    return handleCORS(NextResponse.json({ error: `Route ${route} not found` }, { status: 404 }));
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Internal server error';
    console.error('API Error:', error);
    return handleCORS(NextResponse.json({ error: 'Internal server error', details: message }, { status: 500 }));
  }
}

export const GET = handleRoute;
export const POST = handleRoute;
export const PUT = handleRoute;
export const DELETE = handleRoute;
export const PATCH = handleRoute;

'use client';

import { useEffect, useState, useCallback } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { StatusPill } from '@/components/dashboard/status-pill';
import { Database, Search, Sparkles, Rss, Zap, Loader2, Activity, Clock, PlayCircle } from 'lucide-react';
import type { AgentStatusResponse, AgentInitResponse, AgentRunResponse, GeneratedPost } from '@/lib/types';

export default function AgentDashboard() {
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [initializing, setInitializing] = useState(false);
  const [running, setRunning] = useState(false);
  const [data, setData] = useState<AgentStatusResponse | null>(null);
  const [posts, setPosts] = useState<GeneratedPost[]>([]);

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/agent/status');
      const json = (await res.json()) as AgentStatusResponse;
      setData(json);
    } catch (e) {
      console.error('Failed to load agent status', e);
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  const loadPosts = useCallback(async () => {
    try {
      const res = await fetch('/api/posts?limit=20');
      const json = (await res.json()) as { posts?: GeneratedPost[] };
      setPosts(json.posts ?? []);
    } catch (e) {
      console.error('Failed to load posts', e);
    }
  }, []);

  useEffect(() => {
    loadStatus();
    loadPosts();
  }, [loadStatus, loadPosts]);

  async function handleInit() {
    setInitializing(true);
    try {
      const res = await fetch('/api/agent/init', { method: 'POST' });
      const json = (await res.json()) as AgentInitResponse & { error?: string; details?: string };

      if (!res.ok) {
        toast.error(json.error || 'Initialization failed', { description: json.details });
        return;
      }

      toast.success(`${json.persona.name} is now online`, {
        description: 'Persona initialized successfully.',
      });
      await loadStatus();
    } catch (e) {
      toast.error('Initialization failed', { description: e instanceof Error ? e.message : String(e) });
    } finally {
      setInitializing(false);
    }
  }

  async function handleRun() {
    setRunning(true);
    try {
      const res = await fetch('/api/agent/run', { method: 'POST' });
      const json = (await res.json()) as AgentRunResponse & { error?: string; details?: string };

      if (!res.ok) {
        toast.error(json.error || 'Agent run failed', { description: json.details });
        return;
      }

      if (json.published > 0) {
        toast.success(`Published ${json.published} new briefing${json.published === 1 ? '' : 's'}`, {
          description: `Discovered ${json.discovered} new item(s) this cycle.`,
        });
      } else {
        toast.info('Run complete \u2014 nothing new to publish', {
          description: `Discovered ${json.discovered} new item(s), none cleared the publish threshold.`,
        });
      }

      await Promise.all([loadStatus(), loadPosts()]);
    } catch (e) {
      toast.error('Agent run failed', { description: e instanceof Error ? e.message : String(e) });
    } finally {
      setRunning(false);
    }
  }

  const checks = data?.checks;
  const persona = data?.persona;

  return (
    <main className="relative min-h-screen overflow-hidden bg-background text-foreground">
      <div className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute left-1/2 top-[-10%] h-[500px] w-[800px] -translate-x-1/2 rounded-full bg-gradient-to-r from-indigo-600/20 via-purple-600/20 to-fuchsia-600/20 blur-3xl" />
      </div>

      <div className="container relative z-10 py-10">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-fuchsia-500 text-sm font-bold text-white">
              A
            </div>
            <span className="text-sm font-semibold tracking-tight">Axon</span>
            <Badge variant="secondary" className="ml-2 text-xs">
              Autonomous AI Creator
            </Badge>
          </div>
          <Badge variant="outline" className="gap-1.5 text-xs">
            <Activity className="h-3 w-3" /> {data?.initialized ? 'Persona Active' : 'Not Initialized'}
          </Badge>
        </header>

        <section className="mx-auto mt-16 max-w-2xl text-center">
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
            <span className="bg-gradient-to-r from-indigo-400 via-purple-400 to-fuchsia-400 bg-clip-text text-transparent">
              Autonomous AI Technology Correspondent
            </span>
          </h1>
          <p className="mt-4 text-muted-foreground">
            Axon independently discovers AI news, evaluates its significance, remembers everything it
            has ever published, and writes editor-grade briefings — with no human in the loop.
          </p>

          {!loadingStatus && !data?.initialized && (
            <Button size="lg" className="mt-8 gap-2" onClick={handleInit} disabled={initializing}>
              {initializing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
              {initializing ? 'Initializing\u2026' : 'Initialize Agent'}
            </Button>
          )}
        </section>

        <section className="mx-auto mt-14 grid max-w-3xl grid-cols-1 gap-4 sm:grid-cols-3">
          <Card className="border-border/60 bg-card/50 backdrop-blur">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="flex items-center gap-2 text-sm font-medium">
                <Database className="h-4 w-4" /> Supabase
              </CardTitle>
            </CardHeader>
            <CardContent>
              <StatusPill ok={checks?.supabase === 'connected'} okLabel="Connected" missingLabel="Not connected" />
              <p className="mt-2 text-xs text-muted-foreground">Persistent memory &amp; post history</p>
            </CardContent>
          </Card>
          <Card className="border-border/60 bg-card/50 backdrop-blur">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="flex items-center gap-2 text-sm font-medium">
                <Search className="h-4 w-4" /> Tavily
              </CardTitle>
            </CardHeader>
            <CardContent>
              <StatusPill ok={checks?.tavily === 'configured'} okLabel="Configured" missingLabel="Missing key" />
              <p className="mt-2 text-xs text-muted-foreground">Real-time AI news discovery</p>
            </CardContent>
          </Card>
          <Card className="border-border/60 bg-card/50 backdrop-blur">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="flex items-center gap-2 text-sm font-medium">
                <Sparkles className="h-4 w-4" /> Claude Sonnet 4.5
              </CardTitle>
            </CardHeader>
            <CardContent>
              <StatusPill ok={checks?.llm === 'configured'} okLabel="Configured" missingLabel="Missing key" />
              <p className="mt-2 text-xs text-muted-foreground">Evaluation &amp; content generation</p>
            </CardContent>
          </Card>
        </section>

        {persona && (
          <section className="mx-auto mt-10 max-w-3xl">
            <Card className="border-border/60 bg-card/50 backdrop-blur">
              <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
                <div>
                  <CardTitle className="text-lg">
                    {persona.name} <span className="font-normal text-muted-foreground">· {persona.tagline}</span>
                  </CardTitle>
                  <CardDescription className="mt-1.5">{persona.bio}</CardDescription>
                </div>
                <Button size="sm" variant="secondary" className="shrink-0 gap-2" onClick={handleRun} disabled={running}>
                  {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <PlayCircle className="h-4 w-4" />}
                  {running ? 'Running…' : 'Run Agent Now'}
                </Button>
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap gap-2">
                  {persona.topics.map((topic) => (
                    <Badge key={topic} variant="secondary" className="text-xs">
                      {topic}
                    </Badge>
                  ))}
                </div>
                <Separator className="my-4" />
                <div className="grid grid-cols-3 gap-4 text-center">
                  <div>
                    <div className="text-2xl font-semibold">{data?.stats.news_discovered ?? 0}</div>
                    <div className="text-xs text-muted-foreground">News Discovered</div>
                  </div>
                  <div>
                    <div className="text-2xl font-semibold">{data?.stats.posts_published ?? 0}</div>
                    <div className="text-xs text-muted-foreground">Briefings Published</div>
                  </div>
                  <div>
                    <div className="flex items-center justify-center gap-1 text-sm font-semibold">
                      <Clock className="h-4 w-4 text-muted-foreground" />
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {data?.last_run ? new Date(data.last_run.started_at).toLocaleString() : 'Never run'}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </section>
        )}

        <section className="mx-auto mt-10 max-w-3xl">
          <div className="mb-3 flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <Rss className="h-4 w-4" /> Published Briefings {posts.length > 0 && `(${posts.length})`}
          </div>
          {posts.length > 0 ? (
            <div className="space-y-3">
              {posts.map((post) => (
                <Card key={post.id} className="border-border/60 bg-card/50 backdrop-blur">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">{post.title}</CardTitle>
                    <CardDescription className="text-xs">
                      {new Date(post.created_at).toLocaleString()}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <p className="whitespace-pre-wrap text-sm text-muted-foreground">{post.body}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <Card className="border-dashed border-border/60 bg-card/30">
              <CardContent className="flex flex-col items-center justify-center gap-2 py-12 text-center">
                <Rss className="h-8 w-8 text-muted-foreground/50" />
                <p className="text-sm text-muted-foreground">
                  {persona
                    ? 'No briefings published yet. Click "Run Agent Now" to start a discovery cycle.'
                    : 'Initialize the agent to get started.'}
                </p>
              </CardContent>
            </Card>
          )}
        </section>
      </div>
    </main>
  );
}

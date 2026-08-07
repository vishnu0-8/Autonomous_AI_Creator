'use client';

import { useEffect, useState, useCallback } from 'react';
import type { FC, ReactNode } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { StatusPill } from '@/components/dashboard/status-pill';
import {
  Zap,
  Loader2,
  Activity,
  PlayCircle,
  Rss,
  Search,
  Gavel,
  Brain,
  RefreshCw,
} from 'lucide-react';
import type { AgentInitResponse, AgentRunResponse, AgentStatusResponse } from '@/lib/types';
import type { DashboardOverview } from '@/components/dashboard/dashboard-types';
import { timeAgo, timeUntil } from '@/components/dashboard/dashboard-types';
import {
  AnimatedCard,
  CardSkeleton,
  DiscoveryTab,
  EditorialTab,
  ErrorState,
  FeedTab,
  MemoryTab,
  PersonaHero,
  StatCard,
  SystemHealthPills,
  TimelineTab,
} from '@/components/dashboard/overview-panels';

// The shadcn/ui Tabs primitives (components/ui/tabs.jsx) are plain JS forwardRef
// components with no explicit prop types, so TypeScript infers their props as
// `IntrinsicAttributes & RefAttributes<...>` with no `children`. Re-typing them
// here (consumer-side only) fixes the build without touching that shared file.
const TypedTabs = Tabs as FC<{ defaultValue?: string; className?: string; children?: ReactNode }>;
const TypedTabsList = TabsList as FC<{ className?: string; children?: ReactNode }>;
const TypedTabsTrigger = TabsTrigger as FC<{ value: string; className?: string; children?: ReactNode }>;
const TypedTabsContent = TabsContent as FC<{ value: string; className?: string; children?: ReactNode }>;
const TypedButton = Button as FC<{
  size?: string;
  variant?: string;
  className?: string;
  onClick?: () => void;
  disabled?: boolean;
  children?: ReactNode;
}>;
const TypedCard = Card as FC<{ className?: string; children?: ReactNode }>;
const TypedCardContent = CardContent as FC<{ className?: string; children?: ReactNode }>;

const REFRESH_INTERVAL_MS = 30_000;

export default function AgentDashboard() {
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [initializing, setInitializing] = useState(false);
  const [running, setRunning] = useState(false);

  const [agentStatus, setAgentStatus] = useState<AgentStatusResponse | null>(null);
  const [overview, setOverview] = useState<DashboardOverview | null>(null);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);

  const loadAgentStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/agent/status');
      const json = (await res.json()) as AgentStatusResponse;
      setAgentStatus(json);
    } catch (e) {
      console.error('Failed to load agent status', e);
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  const loadOverview = useCallback(async () => {
    try {
      const res = await fetch('/api/dashboard/overview');
      const json = await res.json();
      if (!res.ok) {
        setOverviewError(json.error || 'Failed to load dashboard data');
        return;
      }
      setOverview(json as DashboardOverview);
      setOverviewError(null);
    } catch (e) {
      setOverviewError(e instanceof Error ? e.message : 'Failed to load dashboard data');
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  useEffect(() => {
    loadAgentStatus();
    loadOverview();

    const interval = setInterval(() => {
      loadAgentStatus();
      loadOverview();
    }, REFRESH_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [loadAgentStatus, loadOverview]);

  async function handleInit() {
    setInitializing(true);
    try {
      const res = await fetch('/api/agent/init', { method: 'POST' });
      const json = (await res.json()) as AgentInitResponse & { error?: string; details?: string };

      if (!res.ok) {
        toast.error(json.error || 'Initialization failed', { description: json.details });
        return;
      }

      toast.success(`${json.persona.name} is now online`, { description: 'Persona initialized successfully.' });
      await loadAgentStatus();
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

      await Promise.all([loadAgentStatus(), loadOverview()]);
    } catch (e) {
      toast.error('Agent run failed', { description: e instanceof Error ? e.message : String(e) });
    } finally {
      setRunning(false);
    }
  }

  const scheduler = overview?.scheduler;

  return (
    <main className="relative min-h-screen overflow-hidden bg-background text-foreground">
      <div className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute left-1/2 top-[-10%] h-[500px] w-[900px] -translate-x-1/2 rounded-full bg-gradient-to-r from-indigo-600/20 via-purple-600/20 to-fuchsia-600/20 blur-3xl" />
      </div>

      <div className="container relative z-10 py-10">
        {/* Top bar */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-fuchsia-500 text-sm font-bold text-white">
              A
            </div>
            <span className="text-sm font-semibold tracking-tight">Axon</span>
            <Badge variant="secondary" className="ml-2 text-xs">
              Autonomous AI Creator
            </Badge>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SystemHealthPills health={overview?.systemHealth} />
            <Badge variant="outline" className="gap-1.5 text-xs">
              <Activity className="h-3 w-3" /> {agentStatus?.initialized ? 'Agent Active' : 'Not Initialized'}
            </Badge>
          </div>
        </header>

        {/* Persona hero */}
        <section className="mx-auto mt-14 max-w-3xl">
          {loadingOverview ? <CardSkeleton rows={1} /> : <PersonaHero persona={overview?.persona ?? null} />}

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {!loadingStatus && !agentStatus?.initialized && (
              <TypedButton size="lg" className="gap-2" onClick={handleInit} disabled={initializing}>
                {initializing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
                {initializing ? 'Initializing\u2026' : 'Initialize Agent'}
              </TypedButton>
            )}
            <TypedButton size="lg" variant="secondary" className="gap-2" onClick={handleRun} disabled={running}>
              {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <PlayCircle className="h-4 w-4" />}
              {running ? 'Running\u2026' : 'Run Agent Now'}
            </TypedButton>
            <TypedButton size="sm" variant="ghost" className="gap-2 text-muted-foreground" onClick={loadOverview}>
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </TypedButton>
          </div>
        </section>

        {/* Scheduler + top-level stats */}
        <section className="mx-auto mt-10 max-w-4xl">
          {overviewError ? (
            <ErrorState message={overviewError} />
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <TypedCard className="border-border/60 bg-card/50 backdrop-blur">
                <TypedCardContent className="p-4">
                  <div className="mb-1 flex items-center gap-2 text-xs text-muted-foreground">
                    <Activity className="h-3.5 w-3.5" /> Scheduler
                  </div>
                  {scheduler ? (
                    <>
                      <StatusPill ok={scheduler.is_enabled} okLabel={scheduler.is_running ? 'Running now' : 'Enabled'} missingLabel="Disabled" />
                      <p className="mt-1.5 text-[11px] text-muted-foreground">
                        every {scheduler.interval_minutes}min \u00b7 next {timeUntil(scheduler.next_run_at)}
                      </p>
                    </>
                  ) : (
                    <p className="text-xs text-muted-foreground">Starting up\u2026</p>
                  )}
                </TypedCardContent>
              </TypedCard>
              <StatCard icon={Search} label="Topics pending" value={overview?.discovery.pending ?? 0} />
              <StatCard
                icon={Gavel}
                label="Accepted / Rejected"
                value={`${overview?.editorial.accepted ?? 0} / ${overview?.editorial.rejected ?? 0}`}
              />
              <StatCard icon={Rss} label="Published briefings" value={overview?.content.published ?? 0} />
            </div>
          )}
        </section>

        {/* Detail tabs */}
        <section className="mx-auto mt-10 max-w-4xl">
          <TypedTabs defaultValue="feed">
            <TypedTabsList className="grid w-full grid-cols-5">
              <TypedTabsTrigger value="feed" className="gap-1.5 text-xs">
                <Rss className="h-3.5 w-3.5" /> Feed
              </TypedTabsTrigger>
              <TypedTabsTrigger value="discovery" className="gap-1.5 text-xs">
                <Search className="h-3.5 w-3.5" /> Discovery
              </TypedTabsTrigger>
              <TypedTabsTrigger value="editorial" className="gap-1.5 text-xs">
                <Gavel className="h-3.5 w-3.5" /> Editorial
              </TypedTabsTrigger>
              <TypedTabsTrigger value="memory" className="gap-1.5 text-xs">
                <Brain className="h-3.5 w-3.5" /> Memory
              </TypedTabsTrigger>
              <TypedTabsTrigger value="activity" className="gap-1.5 text-xs">
                <Activity className="h-3.5 w-3.5" /> Activity
              </TypedTabsTrigger>
            </TypedTabsList>

            <div className="mt-4">
              {loadingOverview ? (
                <CardSkeleton rows={4} />
              ) : overviewError ? (
                <ErrorState message={overviewError} />
              ) : (
                overview && (
                  <>
                    <TypedTabsContent value="feed">
                      <FeedTab posts={overview.latestPosts} />
                    </TypedTabsContent>
                    <TypedTabsContent value="discovery">
                      <DiscoveryTab discovery={overview.discovery} />
                    </TypedTabsContent>
                    <TypedTabsContent value="editorial">
                      <EditorialTab editorial={overview.editorial} />
                    </TypedTabsContent>
                    <TypedTabsContent value="memory">
                      <MemoryTab memory={overview.memory} />
                    </TypedTabsContent>
                    <TypedTabsContent value="activity">
                      <TimelineTab timeline={overview.timeline} />
                    </TypedTabsContent>
                  </>
                )
              )}
            </div>
          </TypedTabs>
        </section>

        <footer className="mx-auto mt-12 max-w-4xl pb-6 text-center text-xs text-muted-foreground/60">
          Autonomous cycle: Discovery \u2192 Editorial Judgment \u2192 Memory Context \u2192 Content Generation \u2192 Publish. Auto-refreshes every 30s.
        </footer>
      </div>
    </main>
  );
}

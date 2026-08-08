'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusPill } from '@/components/dashboard/status-pill';
import {
  Rss,
  Search,
  Gavel,
  Brain,
  Activity,
  ExternalLink,
  CheckCircle2,
  XCircle,
  Clock,
  Sparkles,
  AlertTriangle,
  Inbox,
} from 'lucide-react';
import type {
  DashboardOverview,
  DiscoveryTopic,
  EditorialDecision,
  FeedPost,
  ThemeCount,
  TimelineRun,
} from '@/components/dashboard/dashboard-types';
import { timeAgo, timeUntil } from '@/components/dashboard/dashboard-types';

const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0 },
};

export function AnimatedCard({ children, delay = 0, className }: { children: React.ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div variants={fadeUp} initial="hidden" animate="show" transition={{ duration: 0.35, delay }} className={className}>
      {children}
    </motion.div>
  );
}

export function EmptyState({ icon: Icon = Inbox, message }: { icon?: React.ElementType; message: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
      <Icon className="h-8 w-8 text-muted-foreground/40" />
      <p className="text-sm text-muted-foreground">{message}</p>
    </div>
  );
}

export function ErrorState({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
      <AlertTriangle className="h-8 w-8 text-destructive/60" />
      <p className="text-sm text-destructive">{message}</p>
    </div>
  );
}

export function CardSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-16 w-full rounded-lg" />
      ))}
    </div>
  );
}

export function StatCard({
  icon: Icon,
  label,
  value,
  sublabel,
}: {
  icon: React.ElementType;
  label: string;
  value: React.ReactNode;
  sublabel?: string;
}) {
  return (
    <Card className="border-border/60 bg-card/50 backdrop-blur transition-colors hover:border-border">
      <CardContent className="flex items-center gap-3 p-4">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Icon className="h-4 w-4" />
        </div>
        <div>
          <div className="text-xl font-semibold leading-tight">{value}</div>
          <div className="text-xs text-muted-foreground">{label}</div>
          {sublabel && <div className="text-[11px] text-muted-foreground/70">{sublabel}</div>}
        </div>
      </CardContent>
    </Card>
  );
}

export function SystemHealthPills({ health }: { health: DashboardOverview['systemHealth'] | undefined }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <StatusPill ok={health?.supabase === 'connected'} okLabel="Supabase" missingLabel="Supabase" />
      <StatusPill ok={health?.tavily === 'configured'} okLabel="Tavily" missingLabel="Tavily" />
      <StatusPill ok={health?.llm === 'configured'} okLabel="Claude" missingLabel="Claude" />
    </div>
  );
}

export function PersonaHero({ persona }: { persona: DashboardOverview['persona'] }) {
  if (!persona) {
    return <EmptyState icon={Sparkles} message="No editorial persona yet \u2014 it will be created automatically on the first scheduled run." />;
  }

  return (
    <div className="text-center">
      <Badge variant="outline" className="mb-3 gap-1.5">
        <Sparkles className="h-3 w-3" /> {persona.domain}
      </Badge>
      <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
        <span className="bg-gradient-to-r from-indigo-400 via-purple-400 to-fuchsia-400 bg-clip-text text-transparent">
          {persona.name}
        </span>
      </h1>
      <p className="mx-auto mt-3 max-w-2xl text-sm text-muted-foreground">{persona.editorial_philosophy}</p>
      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        <Badge variant="secondary" className="text-xs capitalize">
          risk: {persona.risk_tolerance}
        </Badge>
        {persona.interests.slice(0, 6).map((interest) => (
          <Badge key={interest} variant="outline" className="text-xs">
            {interest}
          </Badge>
        ))}
      </div>
    </div>
  );
}

export function FeedTab({ posts }: { posts: FeedPost[] }) {
  if (posts.length === 0) {
    return <EmptyState icon={Rss} message="No briefings published yet. The scheduler publishes automatically once a topic clears editorial review." />;
  }

  return (
    <div className="space-y-3">
      {posts.map((post, i) => (
        <AnimatedCard key={post.id} delay={i * 0.04}>
          <Card className="border-border/60 bg-card/50 backdrop-blur">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardDescription className="text-xs">{new Date(post.createdAt).toLocaleString()}</CardDescription>
              {post.editorialScore !== null && (
                <Badge variant="secondary" className="text-xs">
                  score {post.editorialScore}
                </Badge>
              )}
            </CardHeader>
            <CardContent>
              <p className="whitespace-pre-wrap text-sm leading-relaxed">{post.text}</p>
              {post.rationale && <p className="mt-2 text-xs italic text-muted-foreground">{post.rationale}</p>}
              {post.sources.length > 0 && (
                <a
                  href={post.sources[0]}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-flex items-center gap-1 text-xs text-primary hover:underline"
                >
                  Source <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </CardContent>
          </Card>
        </AnimatedCard>
      ))}
    </div>
  );
}

export function DiscoveryTab({ discovery }: { discovery: DashboardOverview['discovery'] }) {
  const [activeCategory, setActiveCategory] = useState<string | null>(null);

  const visibleTopics = activeCategory
    ? discovery.recentTopics.filter((topic) => topic.category === activeCategory)
    : discovery.recentTopics;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <StatCard icon={Search} label="Total discovered" value={discovery.total} />
        <StatCard icon={Clock} label="Pending review" value={discovery.pending} />
        <StatCard icon={CheckCircle2} label="Processed" value={discovery.processed} />
      </div>
      {discovery.byCategory.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {discovery.byCategory.map((c: ThemeCount) => (
            <button
              key={c.category}
              type="button"
              onClick={() => setActiveCategory((current) => (current === c.category ? null : c.category))}
              className="focus:outline-none"
            >
              <Badge
                variant={activeCategory === c.category ? 'default' : 'outline'}
                className="cursor-pointer text-xs transition-colors hover:border-primary/60"
              >
                {c.category} \u00b7 {c.count}
              </Badge>
            </button>
          ))}
          {activeCategory && (
            <button
              type="button"
              onClick={() => setActiveCategory(null)}
              className="text-xs text-muted-foreground underline-offset-2 hover:underline"
            >
              Clear filter
            </button>
          )}
        </div>
      )}
      <Separator />
      {visibleTopics.length === 0 ? (
        <EmptyState
          icon={Search}
          message={activeCategory ? `No topics in "${activeCategory}" right now.` : 'No topics discovered yet.'}
        />
      ) : (
        <div className="space-y-2">
          {visibleTopics.map((topic: DiscoveryTopic, i: number) => (
            <AnimatedCard key={`${topic.title}-${i}`} delay={i * 0.03}>
              <div className="flex items-center justify-between gap-3 rounded-lg border border-border/50 bg-card/30 p-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{topic.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {topic.source_name ?? 'unknown source'} \u00b7 {timeAgo(topic.discovered_at)}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {topic.category && (
                    <Badge variant="secondary" className="text-xs">
                      {topic.category}
                    </Badge>
                  )}
                  <Badge variant="outline" className="text-xs">
                    {topic.status}
                  </Badge>
                </div>
              </div>
            </AnimatedCard>
          ))}
        </div>
      )}
    </div>
  );
}

export function EditorialTab({ editorial }: { editorial: DashboardOverview['editorial'] }) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <StatCard icon={Gavel} label="Total judged" value={editorial.totalJudged} />
        <StatCard icon={CheckCircle2} label="Accepted" value={editorial.accepted} />
        <StatCard icon={XCircle} label="Rejected" value={editorial.rejected} />
      </div>
      <Separator />
      {editorial.recentDecisions.length === 0 ? (
        <EmptyState icon={Gavel} message="No editorial decisions yet." />
      ) : (
        <div className="space-y-2">
          {editorial.recentDecisions.map((decision: EditorialDecision, i: number) => (
            <AnimatedCard key={`${decision.title}-${i}`} delay={i * 0.03}>
              <div className="rounded-lg border border-border/50 bg-card/30 p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-sm font-medium">{decision.title}</p>
                  <Badge variant={decision.decision === 'accept' ? 'default' : 'destructive'} className="shrink-0 text-xs capitalize">
                    {decision.decision}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{decision.reason}</p>
                <div className="mt-1.5 flex items-center gap-2 text-[11px] text-muted-foreground/70">
                  {decision.overallScore !== null && <span>score {decision.overallScore}</span>}
                  {decision.confidence !== null && <span>\u00b7 confidence {decision.confidence}%</span>}
                  <span>\u00b7 {timeAgo(decision.judgedAt)}</span>
                </div>
              </div>
            </AnimatedCard>
          ))}
        </div>
      )}
    </div>
  );
}

export function MemoryTab({ memory }: { memory: DashboardOverview['memory'] }) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <StatCard icon={Rss} label="Published (remembered)" value={memory.publishedCount} />
        <StatCard icon={Brain} label="Rejected (remembered)" value={memory.rejectedRememberedCount} />
      </div>
      <Separator />
      <p className="text-xs font-medium text-muted-foreground">Recurring themes among accepted topics</p>
      {memory.recurringThemes.length === 0 ? (
        <EmptyState icon={Brain} message="No recurring themes yet \u2014 accepted topics will build this up over time." />
      ) : (
        <div className="space-y-2">
          {memory.recurringThemes.map((theme: ThemeCount) => {
            const max = Math.max(...memory.recurringThemes.map((t) => t.count), 1);
            return (
              <div key={theme.category} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span>{theme.category}</span>
                  <span className="text-muted-foreground">{theme.count}</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${(theme.count / max) * 100}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

const RUN_STATUS_VARIANT: Record<string, 'default' | 'destructive' | 'secondary'> = {
  succeeded: 'default',
  failed: 'destructive',
  running: 'secondary',
};

export function TimelineTab({ timeline }: { timeline: TimelineRun[] }) {
  if (timeline.length === 0) {
    return <EmptyState icon={Activity} message="No agent activity logged yet." />;
  }

  return (
    <div className="space-y-2">
      {timeline.map((run, i) => (
        <AnimatedCard key={run.id} delay={i * 0.03}>
          <div className="flex items-center justify-between gap-3 rounded-lg border border-border/50 bg-card/30 p-3">
            <div className="flex items-center gap-2">
              <Activity className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="text-sm font-medium capitalize">{run.run_type.replace('_', ' ')}</span>
              <Badge variant={RUN_STATUS_VARIANT[run.status] ?? 'outline'} className="text-xs capitalize">
                {run.status}
              </Badge>
            </div>
            <div className="text-right text-xs text-muted-foreground">
              <div>{timeAgo(run.started_at)}</div>
              <div className="text-[11px] text-muted-foreground/70">
                discovered {run.items_discovered} \u00b7 published {run.items_published}
              </div>
            </div>
          </div>
          {run.error_message && (
            <p className="mt-1 pl-2 text-xs text-destructive/80">\u26A0 {run.error_message}</p>
          )}
        </AnimatedCard>
      ))}
    </div>
  );
}

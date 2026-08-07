export interface SystemHealth {
  supabase: string;
  tavily: string;
  llm: string;
}

export interface EditorialPersonaDTO {
  id: string;
  name: string;
  domain: string;
  writing_style: string | null;
  tone: string | null;
  audience: string | null;
  editorial_philosophy: string | null;
  interests: string[];
  publishing_rules: string[];
  opinion_style: string | null;
  risk_tolerance: 'conservative' | 'moderate' | 'bold';
}

export interface SchedulerStateDTO {
  is_enabled: boolean;
  interval_minutes: number;
  is_running: boolean;
  next_run_at: string;
  last_run_at: string | null;
  consecutive_failures: number;
}

export interface DiscoveryTopic {
  title: string;
  source_name: string | null;
  category: string | null;
  overall_score: number | null;
  discovered_at: string;
  status: string;
}

export interface EditorialDecision {
  title: string;
  category: string | null;
  decision: 'accept' | 'reject';
  reason: string;
  rejectionCategory: string | null;
  overallScore: number | null;
  confidence: number | null;
  judgedAt: string;
}

export interface ThemeCount {
  category: string;
  count: number;
}

export interface TimelineRun {
  id: string;
  run_type: string;
  status: string;
  started_at: string;
  finished_at: string | null;
  items_discovered: number;
  items_published: number;
  error_message: string | null;
}

export interface FeedPost {
  id: string;
  createdAt: string;
  text: string;
  rationale: string | null;
  sources: string[];
  editorialScore: number | null;
}

export interface DashboardOverview {
  systemHealth: SystemHealth;
  persona: EditorialPersonaDTO | null;
  scheduler: SchedulerStateDTO | null;
  discovery: { total: number; pending: number; processed: number; byCategory: ThemeCount[]; recentTopics: DiscoveryTopic[] };
  editorial: { totalJudged: number; accepted: number; rejected: number; recentDecisions: EditorialDecision[] };
  memory: { publishedCount: number; rejectedRememberedCount: number; recurringThemes: ThemeCount[] };
  content: { published: number; draft: number; rejected: number };
  timeline: TimelineRun[];
  latestPosts: FeedPost[];
}

export interface AgentStatusDTO {
  initialized: boolean;
  last_run: { started_at: string; status: string } | null;
}

export function timeAgo(iso: string | null): string {
  if (!iso) return 'never';
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

export function timeUntil(iso: string | null): string {
  if (!iso) return 'unscheduled';
  const diffMs = new Date(iso).getTime() - Date.now();
  if (diffMs <= 0) return 'due now';
  const mins = Math.round(diffMs / 60000);
  if (mins < 60) return `in ${mins}m`;
  const hours = Math.round(mins / 60);
  return `in ${hours}h`;
}

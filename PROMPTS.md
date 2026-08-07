# PROMPTS.md — AI-Assisted Development Log

This project was built end-to-end through iterative, natural-language instructions to an AI coding agent. This log documents each phase in the order it was actually built, the intent behind each instruction, and exactly which features/files resulted — so the AI-assisted process is fully auditable against the implemented system.

---

## Phase 1 — Project scaffold & foundation

**Intent:** Scaffold a production-ready Next.js 15 + TypeScript + Tailwind + shadcn/ui + Supabase app named "Autonomous AI Creator" targeting an autonomous AI tech persona that discovers, evaluates, remembers, and publishes news over time. Explicitly: architecture-first, no placeholders, no mocks, incremental implementation only.

**Clarifications resolved before building:** database choice (Supabase vs. the template's default MongoDB), language (JS vs. full TypeScript), LLM provider (Claude Sonnet 4.5 via the Emergent Universal Key), discovery mechanism (Tavily, since Claude's native web-search tool isn't exposed through the Emergent proxy), and the initial publishing target (internal dashboard feed).

**Implemented:**
- Full TypeScript conversion (`tsconfig.json`, typed domain models in `lib/types.ts`)
- Server-only Supabase admin client (`lib/supabase/admin.ts`)
- `ARCHITECTURE.md` covering architecture, schema, API contract, agent/memory/scheduler/deployment architecture
- `POST /api/agent/init` and `GET /api/agent/status` — idempotent persona bootstrap + live status
- Initial dashboard shell (Apple × Linear × Vercel dark UI)
- `supabase/migrations/0001_init_schema.sql` — `persona_config`, `news_items`, `evaluations`, `generated_posts`, `publish_history`, `agent_runs`

---

## Phase 2 — Autonomous publishing pipeline (legacy "Axon" persona)

**Intent:** Wire the scaffold into an actual working discover → evaluate → generate → publish loop, reusing Tavily + Claude Sonnet 4.5.

**Implemented:**
- `lib/llm/claude.ts` — Claude Sonnet 4.5 wrapper via `emergentintegrations`
- `lib/agent/discover.ts`, `evaluate.ts`, `generate.ts`, `memory.ts`, `orchestrator.ts`
- `POST /api/agent/run`, `GET /api/posts`
- **Bug found & fixed:** sequential per-candidate evaluation risked exceeding the platform's gateway timeout on a full batch; refactored to concurrent evaluation/generation via `Promise.allSettled`, verified with a re-test.

---

## Phase 3 — Autonomous Topic Discovery Engine

**Intent:** A standalone, reusable discovery module — multi-source (Tavily primary + automatic RSS fallback), with normalization, deduplication, categorization into 9 categories, and five-dimension scoring. Explicitly out of scope: publishing, memory, scheduler, dashboard changes.

**Implemented (`lib/discovery/*`, fully decoupled from the legacy pipeline):**
- `TavilyService`, `RSSService` (OpenAI Blog, Anthropic News, Google AI Blog, Hacker News, TechCrunch, GitHub Trending — each fetched independently with retry + graceful per-feed failure)
- `TopicNormalizer`, `DuplicateDetector`, `categorizer.ts`, `scoring.ts` (Freshness / Trend / Relevance / Source Trust / Overall)
- `TopicDiscoveryService` — orchestrates discover → fallback → normalize → dedupe → categorize → score → persist
- `POST /api/discovery/run` (new, isolated)
- `supabase/migrations/0002_topic_discovery_columns.sql` — additive columns on the existing `news_items` table (`category`, four score columns, `overall_score`, `status`) instead of a new table

---

## Phase 4 — Editorial Judgment Engine + Persona Engine

**Intent:** A second persona-driven engine that decides ACCEPT/REJECT for each discovered topic, with an explicit, rich editorial persona (name, domain, writing style, tone, audience, philosophy, interests, publishing rules, opinion style, risk tolerance) that must influence every decision. Explicit rejection categories: marketing announcements, clickbait, duplicates, stale news, low technical value, repeated topics, untrusted sources.

**Implemented (`lib/editorial/*`):**
- `PersonaEngine` — owns the "The Signal" editorial persona and renders it into every prompt
- `EditorialScorer` — deterministic weighted scoring + risk-tolerance-driven acceptance threshold
- `EditorialEngine` — zero-cost deterministic fast-rejects (stale/untrusted/repeated) before spending an LLM call, then Claude Sonnet 4.5 judgment for Novelty/Technical Depth/Educational Value/Community Interest/Research Importance
- `TopicEvaluator` — pulls pending topics, judges concurrently, persists, advances `news_items.status`
- `POST /api/editorial/run`
- `supabase/migrations/0003_editorial_judgment.sql` — **new tables** `editorial_personas`, `editorial_judgments` (deliberately not reusing `evaluations`/`persona_config`, which belong to the still-protected legacy pipeline)

---

## Phase 5 — Memory Engine + Content Generation Engine

**Intent:** Persistent memory (published topics, rejected topics, writing history, editorial decisions, recurring themes) that actively prevents duplicate publishing, similar posts, and repetition — plus an AI content generator producing 280–600 character posts in a consistent persona voice, reusing the existing Claude integration. A new, stricter database rule was introduced here: inspect the schema first, reuse existing tables, only add columns if absolutely necessary, never duplicate tables.

**Implemented (`lib/memory/*`, `lib/content/*`) — zero new tables:**
- `MemoryRetriever`, `SimilarityChecker` (Jaccard similarity), `ContextBuilder`, `MemoryService` (facade) — 100% reads over existing tables, no new storage
- `ContentGenerationEngine` — pulls accepted-but-ungenerated topics, checks similarity before spending an LLM call, generates with memory context injected, persists
- `POST /api/content/generate`
- `supabase/migrations/0004_content_generation_columns.sql` — additive columns (`rationale`, `sources`, `editorial_score`, `memory_reference`) on the **existing** `generated_posts` table

---

## Phase 6 — Autonomous Publishing Pipeline (Scheduler + Feed API)

**Intent:** Tie every engine into one continuously-running autonomous loop — discover → judge → remember → generate → store → publish → wait → repeat — that keeps running with no further prompts after boot. A persisted, configurable, restart-safe, duplicate-execution-proof scheduler, plus a public feed endpoint.

**Implemented:**
- `lib/pipeline/publishing-pipeline.ts` — pure orchestrator over the three existing engines, zero new business logic
- `lib/scheduler/scheduler-service.ts` — persisted interval, DB-backed lock with stale-lock recovery, exponential retry backoff
- `instrumentation.ts` — Next.js's official server-boot hook; starts the scheduler with no route modified
- `GET /api/agent/feed`
- `supabase/migrations/0005_scheduler_state.sql` — **one new table** (`scheduler_state`); reused `agent_runs.run_type='full_cycle'` (already valid) instead of altering that table
- **Bug found & fixed (critical):** adding the scheduler's dependency chain (`rss-parser`/`@tavily/core`) into `instrumentation.ts` broke webpack's server bundling of Node built-ins (`http`/`stream`/`timers`), taking down every route. Fixed via `serverExternalPackages` + explicit webpack `externals` in `next.config.js` — a build-config fix, no engine logic touched.
- **Bug found & fixed:** scheduler startup could throw if Supabase's schema cache hadn't yet picked up the brand-new `scheduler_state` table; hardened with bounded retry-with-backoff so it self-heals instead of crashing server boot.

---

## Phase 7 — Production dashboard + documentation (this phase)

**Intent:** Hackathon-submission polish — connect every backend endpoint into one dashboard (agent status, persona, scheduler status, latest posts, discovery queue, editorial decisions, memory summary, publishing timeline, system health, live activity log), Apple × Linear × Vercel styling with loading/empty/error states and animation, plus `README.md`, `PROMPTS.md`, and Vercel deployment prep — without touching any engine, scheduler, or existing API.

**Implemented:**
- `GET /api/dashboard/overview` (new, read-only aggregation over existing tables — no engine code touched)
- `components/dashboard/dashboard-types.ts`, `overview-panels.tsx` — System Health pills, Persona hero, Scheduler/Discovery/Editorial/Content stat cards, and five tabs (Feed, Discovery, Editorial, Memory, Activity) with loading skeletons, empty states, and framer-motion entrance animation
- `components/dashboard/agent-dashboard.tsx` rewritten to keep the existing Initialize/Run buttons fully wired while adding the full read-only view, with a 30s auto-refresh
- `README.md`, this file, and an updated `.env.example`/`.env` (`SCHEDULER_INTERVAL_MINUTES`)

---

## Engineering principles applied throughout

- **Incremental scope discipline**: every phase implemented only what was asked, reusing prior services rather than rewriting them.
- **Additive-only schema evolution**: every migration is `create table if not exists` / `add column if not exists` — nothing destructive, nothing renamed.
- **Isolated route files**: every new capability got its own `route.ts` rather than editing the original catch-all handler, so nothing already working could regress.
- **Self-verification without over-testing**: each phase was smoke-tested directly (curl / direct Supabase REST checks / log inspection) before moving on, and real bugs found this way were fixed and re-verified.

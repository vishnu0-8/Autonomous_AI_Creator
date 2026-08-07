# Axon — Autonomous AI Creator: Architecture

> Status: **Foundation scaffold**. Core infra (TypeScript, Supabase, env config) and the
> `POST /api/agent/init` + `GET /api/agent/status` endpoints are implemented and functional.
> The discovery -> evaluation -> generation -> publish pipeline is designed below and will be
> implemented incrementally in subsequent modules (see "Implementation Roadmap").

## 1. High-Level Architecture

```
                         +-------------------------------+
                         |     Next.js 15 App Router     |
                         |   (Vercel serverless runtime)  |
                         +----------------+----------------+
                                          |
                +-------------------------+-------------------------+
                |                         |                         |
       +--------v--------+      +---------v---------+     +---------v---------+
       |  Dashboard UI    |      |  API Route Handler |     |  Scheduler (Cron)  |
       |  app/page.tsx     |      | app/api/[[...path]] |     |  Vercel Cron Jobs   |
       |  (shadcn/ui)      |      |     /route.ts       |     |  -> POST /agent/run |
       +--------+---------+      +---------+---------+     +---------+---------+
                |                          |                          |
                +--------------+-----------+--------------------------+
                               |
                     +---------v----------+
                     |   Agent Modules      |
                     |  lib/agent/*.ts       |
                     |  - persona.ts          |
                     |  - discover.ts (Tavily) |
                     |  - evaluate.ts (Claude) |
                     |  - generate.ts (Claude) |
                     |  - orchestrator.ts      |
                     +---------+-----------+
                               |
            +------------------+------------------+
            |                  |                  |
  +---------v-------+ +--------v--------+ +--------v--------+
  |    Supabase      | |     Tavily      | |  Claude Sonnet   |
  | (Postgres memory)| | (news search)   | |  4.5 via Emergent |
  +------------------+ +-----------------+ +------------------+
```

**Design principles**
- Every third-party credential (Supabase service role, Tavily, Emergent LLM key) is used **only**
  inside server-side modules (`lib/**`) or Route Handlers — never shipped to the client.
- The dashboard is a thin, read/trigger-only client: it calls `/api/agent/*` and renders real data.
- The agent pipeline is a set of pure, composable server functions (`lib/agent/*.ts`) so each stage
  (discover / evaluate / generate / publish) can be tested, replaced, or scheduled independently.
- All writes are idempotent (unique constraints on `canonical_url`, single active persona row).

## 2. Folder Structure

```
/app
├── app/
│   ├── layout.tsx                 # Root layout, metadata, providers
│   ├── page.tsx                   # Dashboard entry (server component)
│   ├── providers.tsx              # React Query + theme + toaster
│   ├── globals.css
│   └── api/
│       └── [[...path]]/route.ts   # Single catch-all API router (required by platform ingress)
├── components/
│   ├── ui/                        # shadcn/ui primitives (unchanged)
│   └── dashboard/                 # Feature components (agent-dashboard.tsx, status-pill.tsx, ...)
├── lib/
│   ├── types.ts                   # Shared domain types (mirrors DB schema)
│   ├── utils.ts                   # cn() helper etc.
│   ├── supabase/
│   │   └── admin.ts               # Server-only Supabase client (service_role)
│   ├── agent/
│   │   ├── persona.ts             # Persona seed + ensure/get helpers  [DONE]
│   │   ├── discover.ts            # Tavily search wrapper              [NEXT]
│   │   ├── evaluate.ts            # Claude relevance/novelty scoring   [NEXT]
│   │   ├── generate.ts            # Claude content drafting            [NEXT]
│   │   ├── memory.ts              # Dedup / recall helpers             [NEXT]
│   │   └── orchestrator.ts        # Full discover->publish cycle       [NEXT]
│   └── llm/
│       └── claude.ts              # Emergent LlmChat wrapper           [NEXT]
├── supabase/
│   └── migrations/0001_init_schema.sql   # Run once in Supabase SQL Editor
├── .env / .env.example
├── tsconfig.json
└── ARCHITECTURE.md                # this file
```

## 3. Database Schema (Supabase / Postgres)

See `supabase/migrations/0001_init_schema.sql` for the executable DDL. Summary:

| Table              | Purpose                                                             |
|--------------------|----------------------------------------------------------------------|
| `persona_config`   | Single active persona row (name, tone, topics, thresholds)          |
| `news_items`       | Every discovered article (unique on `canonical_url`) — long-term memory |
| `evaluations`      | Claude's relevance/novelty score + decision per news item           |
| `generated_posts`  | Drafted/published briefings, linked back to their source news item  |
| `publish_history`  | Publish attempts/outcomes per platform (internal dashboard for MVP) |
| `agent_runs`       | Execution log for every autonomous run (init/discover/.../full_cycle) |

All tables have RLS enabled; access is exclusively via the server-only `service_role` client, which
bypasses RLS by design — RLS here is defense-in-depth against any future public client usage.

## 4. Environment Variables

| Variable                     | Used by            | Source                                          |
|-------------------------------|---------------------|--------------------------------------------------|
| `SUPABASE_URL`                | `lib/supabase/admin.ts` | Supabase Dashboard -> Project Settings -> API |
| `SUPABASE_SERVICE_ROLE_KEY`   | `lib/supabase/admin.ts` | Supabase Dashboard -> Project Settings -> API Keys |
| `TAVILY_API_KEY`              | `lib/agent/discover.ts` (next) | app.tavily.com |
| `EMERGENT_LLM_KEY`            | `lib/llm/claude.ts` (next) | Emergent Universal Key |
| `CRON_SECRET`                 | `/api/agent/run` (next) | generated locally, set in Vercel envs |
| `CORS_ORIGINS`, `NEXT_PUBLIC_BASE_URL`, `MONGO_URL`, `DB_NAME` | platform template | pre-configured, unused by Axon's core logic |

See `.env.example` for the full annotated list.

## 5. API Contract

| Method | Path                 | Status  | Description |
|--------|-----------------------|---------|--------------|
| GET    | `/api/`               | DONE    | Liveness check |
| POST   | `/api/agent/init`     | **DONE**    | Idempotently creates the persona (if absent) and logs an `agent_runs` row. Returns persona + integration health checks. |
| GET    | `/api/agent/status`   | **DONE**    | Read-only dashboard snapshot: persona, last run, live counters, integration health. |
| POST   | `/api/agent/run`      | **DONE**    | Executes one full discover -> evaluate -> generate -> publish cycle. |
| GET    | `/api/news`           | NEXT    | Paginated list of discovered news items. |
| GET    | `/api/posts`          | **DONE**    | Paginated list of published briefings (feeds the dashboard feed). |

### `POST /api/agent/init` — implemented now
**Response 200**
```json
{
  "status": "initialized",
  "persona": { "id": "...", "name": "Axon", "topics": ["..."], ... },
  "run_id": "...",
  "checks": { "supabase": "connected", "tavily": "configured", "llm": "configured" }
}
```

### `GET /api/agent/status` — implemented now
**Response 200**
```json
{
  "initialized": true,
  "persona": { ... } ,
  "last_run": { "run_type": "init", "status": "succeeded", ... },
  "stats": { "news_discovered": 0, "posts_published": 0 },
  "checks": { "supabase": "connected", "tavily": "configured", "llm": "configured" }
}
```

## 6. Agent Architecture (next increments)

The autonomous loop is modeled as four independently testable stages, orchestrated by
`lib/agent/orchestrator.ts` and triggered by `POST /api/agent/run`:

1. **Discover** (`lib/agent/discover.ts`) — Tavily `topic: "news"` search for the persona's topics;
   returns candidate `{ title, url, content }` items.
2. **Evaluate** (`lib/agent/evaluate.ts`) — Claude Sonnet 4.5 (via Emergent) scores each candidate
   against recent memory (`relevance_score`, `novelty_score`, `decision`), persisted to `evaluations`.
3. **Generate** (`lib/agent/generate.ts`) — for items with `decision = 'keep'`, Claude drafts a
   publish-ready briefing, persisted to `generated_posts` (`status = 'draft'`).
4. **Publish** — drafts meeting the persona's thresholds are flipped to `status = 'published'`
   and logged in `publish_history` (platform = `internal_dashboard` for this MVP).

Every stage writes structured progress to `agent_runs` so a run can be resumed/audited even if a
serverless invocation times out mid-cycle.

## 7. Memory Architecture

- **Episodic memory**: `news_items` — every article ever seen, deduplicated by unique `canonical_url`.
- **Evaluative memory**: `evaluations` — why each item was kept/rejected, so the agent never
  re-evaluates the same URL twice.
- **Publication memory**: `generated_posts` + `publish_history` — the full archive of what Axon has
  actually said publicly, used as context so Claude avoids repeating topics.
- **Recall strategy (current)**: pass the N most recent titles/summaries into the evaluation prompt.
- **Recall strategy (future upgrade)**: add a `pgvector` column + embeddings for semantic
  near-duplicate detection beyond exact-title matching (reserved via `embedding_text`-style columns).

## 8. Scheduler Architecture

- **Platform**: Vercel Cron Jobs (via `vercel.json`), calling `POST /api/agent/run` on a fixed
  interval (e.g. every 2\u20134 hours), authenticated with an `x-cron-secret` header matching `CRON_SECRET`.
- **Why not a long-lived process**: Vercel functions are stateless/serverless; all state lives in
  Supabase (`agent_runs`), so each invocation is independent, idempotent, and safely retryable.
- **Manual trigger**: the dashboard's "Initialize Agent" button (and, later, a "Run Now" button)
  calls the same endpoints a cron job would, for on-demand testing.
- This is documented now; `vercel.json` will be added once `/api/agent/run` exists (next increment)
  so it never references a route that doesn't exist yet.

## 9. Deployment Architecture

- **Target**: Vercel (Next.js 15 App Router, zero-config).
- **Database**: Supabase Postgres (managed, external to Vercel).
- **Secrets**: set in Vercel Project Settings -> Environment Variables (Production + Preview),
  mirroring `.env.example`. Never committed to git.
- **Build**: `next build` (standard); no server processes to manage — the agent runs as a
  serverless function triggered by Cron or the dashboard.
- **Observability**: `agent_runs` table doubles as a lightweight audit log/dashboard for every
  execution, visible in Supabase directly or (later) in-app.

## 10. Implementation Roadmap

- [x] TypeScript scaffold, Supabase client, env config, `ARCHITECTURE.md`
- [x] `POST /api/agent/init`, `GET /api/agent/status`, dashboard shell
- [x] `lib/agent/discover.ts` (Tavily) + `lib/llm/claude.ts` (Emergent/Claude wrapper)
- [x] `lib/agent/evaluate.ts` + `lib/agent/generate.ts`
- [x] `POST /api/agent/run` (full cycle) + `GET /api/posts` (feed data)
- [x] Dashboard feed rendering real published briefings + "Run Agent Now" button
- [x] `vercel.json` Cron config for hands-off autonomous operation (every 6h; add `CRON_SECRET` header verification before production launch)

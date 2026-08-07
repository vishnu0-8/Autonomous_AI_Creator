# Axon — Autonomous AI Creator

An autonomous AI technology persona that independently **discovers** AI/tech news, **judges** it editorially, **remembers** everything it has ever seen or published, **writes** publish-ready briefings, and **publishes** them on a recurring schedule — with no human in the loop after boot.

Built with **Next.js 15 (App Router) + TypeScript + Tailwind + shadcn/ui + Supabase**, using **Tavily** for real-time web search and **Claude Sonnet 4.5** (via the Emergent Universal Key) for editorial judgment and content generation.

> For the full system design (schema, agent architecture, memory architecture, scheduler architecture), see [`ARCHITECTURE.md`](./ARCHITECTURE.md). For a chronological log of how this was built, see [`PROMPTS.md`](./PROMPTS.md).

## What it does

```
Scheduler → Topic Discovery → Editorial Judgment → Memory Context → Content Generation → Store → Publish to Feed → Wait → Repeat
```

1. **Discovers** AI/tech topics via Tavily search (primary) with automatic RSS fallback (OpenAI Blog, Anthropic News, Google AI Blog, Hacker News, TechCrunch, GitHub Trending).
2. **Normalizes, deduplicates, categorizes** every topic into one of 9 categories and scores it (Freshness / Trend / Relevance / Source Trust / Overall).
3. **Judges** each topic through a persistent editorial persona ("The Signal") using Claude Sonnet 4.5 — scoring Novelty / Technical Depth / Educational Value / Community Interest / Research Importance, and rejecting marketing fluff, clickbait, duplicates, stale news, and untrusted sources.
4. **Remembers** every published topic, every rejection, and every recurring theme — and uses that memory to keep every new post consistent in voice and free of repetition.
5. **Generates** a 280–600 character, persona-consistent post for every accepted topic, with a stated rationale, its sources, and its editorial score.
6. **Publishes** automatically to an internal feed, on a persisted, configurable, crash-safe schedule.

## Tech stack

| Layer | Choice |
|---|---|
| Framework | Next.js 15 (App Router), TypeScript |
| UI | Tailwind CSS, shadcn/ui, lucide-react, framer-motion |
| Database | Supabase (Postgres) |
| Web search | Tavily (+ RSS fallback via `rss-parser`) |
| LLM | Claude Sonnet 4.5 via the Emergent Universal Key (`emergentintegrations`) |
| Scheduler | Next.js `instrumentation.ts` + a DB-backed lock/lease in `scheduler_state` |
| Deployment target | Vercel |

## Folder structure

```
/app
├── app/
│   ├── layout.tsx, page.tsx, providers.tsx, globals.css
│   └── api/
│       ├── [[...path]]/route.ts     # legacy catch-all: /api/agent/init, /agent/status, /agent/run, /posts
│       ├── discovery/run/route.ts    # trigger Topic Discovery Engine
│       ├── editorial/run/route.ts    # trigger Editorial Judgment Engine
│       ├── content/generate/route.ts # trigger Content Generation Engine
│       ├── agent/feed/route.ts       # GET public autonomous-publishing feed
│       └── dashboard/overview/route.ts # read-only aggregation endpoint for the dashboard UI
├── components/
│   ├── ui/                          # shadcn/ui primitives
│   └── dashboard/                   # dashboard shell + panels + shared types
├── lib/
│   ├── supabase/admin.ts            # server-only Supabase client (service_role)
│   ├── llm/claude.ts                # Claude Sonnet 4.5 wrapper (Emergent Universal Key)
│   ├── agent/                       # legacy Axon pipeline (persona, discover, evaluate, generate, orchestrator)
│   ├── discovery/                   # Topic Discovery Engine (Tavily/RSS, normalize, dedupe, categorize, score)
│   ├── editorial/                   # Editorial Judgment Engine + Persona Engine ("The Signal")
│   ├── memory/                      # Memory Engine (retriever, similarity checker, context builder)
│   ├── content/                     # Content Generation Engine
│   ├── pipeline/                    # orchestrates Discovery -> Editorial -> Content as one cycle
│   └── scheduler/                   # persisted, lock-safe autonomous scheduler
├── supabase/migrations/             # numbered, additive-only SQL migrations
├── instrumentation.ts               # starts the scheduler once on server boot
├── vercel.json                      # Vercel Cron config (production fallback trigger)
└── ARCHITECTURE.md / PROMPTS.md / README.md
```

## Installation (local development)

```bash
yarn install
cp .env.example .env   # then fill in the real values below
yarn dev
```

The app runs on `http://localhost:3000`. On first boot, `instrumentation.ts` automatically starts the background scheduler — no manual step required. You can also click **Initialize Agent** / **Run Agent Now** on the dashboard to trigger things manually.

### One-time database setup

Run every file in `supabase/migrations/` **in order** (`0001` → `0005`) once in your Supabase project's **SQL Editor**. Each migration is additive-only and safe to re-run (`if not exists` throughout).

## Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `SUPABASE_URL` | yes | Supabase project URL (no `/rest/v1` suffix) |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | Server-only Supabase key — never exposed to the client |
| `TAVILY_API_KEY` | yes | Real-time news search (primary discovery source) |
| `EMERGENT_LLM_KEY` | yes | Claude Sonnet 4.5 access via the Emergent Universal Key |
| `SCHEDULER_INTERVAL_MINUTES` | no (default `240`) | How often the autonomous cycle runs |
| `CRON_SECRET` | no | Reserved for authenticating an external cron caller in production |
| `CORS_ORIGINS` | no (default `*`) | CORS header value |
| `NEXT_PUBLIC_BASE_URL` | platform-managed | Public URL of the deployment |

See [`.env.example`](./.env.example) for the full annotated list.

## API documentation

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/agent/status` | Legacy Axon persona status, last run, live counters, integration health |
| `POST` | `/api/agent/init` | Idempotently initializes the legacy Axon persona |
| `POST` | `/api/agent/run` | Runs the legacy Axon discover→evaluate→generate→publish cycle once |
| `GET` | `/api/posts?limit=` | Legacy published-posts list |
| `POST` | `/api/discovery/run` | Runs the Topic Discovery Engine once (Tavily + RSS fallback → `news_items`) |
| `POST` | `/api/editorial/run` | Runs the Editorial Judgment Engine on pending topics → `editorial_judgments` |
| `POST` | `/api/content/generate` | Generates posts for accepted-but-ungenerated topics → `generated_posts` |
| `GET` | `/api/agent/feed?limit=` | **Public feed** — `{ posts: [{ id, createdAt, text, rationale, sources, editorialScore, memoryReference }] }`, newest first |
| `GET` | `/api/dashboard/overview` | Read-only aggregation (persona, scheduler, discovery/editorial/memory/content stats, timeline, latest posts) that powers the dashboard |

All routes are prefixed with `/api` and served by the Next.js App Router. See `ARCHITECTURE.md` for full request/response shapes and the underlying database schema.

## Deployment (Vercel)

1. Push this repo to GitHub/GitLab/Bitbucket and import it in the [Vercel dashboard](https://vercel.com/new).
2. Framework preset: **Next.js** (auto-detected).
3. Add every variable from `.env.example` under **Project Settings → Environment Variables** (Production + Preview).
4. Run the SQL migrations in `supabase/migrations/` against your production Supabase project (same files, same order).
5. Deploy.
6. **Scheduler note**: `instrumentation.ts`'s in-process timer loop works as-is on any long-running Node server. On Vercel's serverless runtime, use the included [`vercel.json`](./vercel.json) Cron entry (calls `POST /api/agent/run` on a fixed schedule) as the production-grade trigger, since serverless functions don't keep a background timer alive between invocations.

This step is **not performed automatically** — deploy only when you're ready.

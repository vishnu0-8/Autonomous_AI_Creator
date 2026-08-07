#====================================================================================================
# START - Testing Protocol - DO NOT EDIT OR REMOVE THIS SECTION
#====================================================================================================

# THIS SECTION CONTAINS CRITICAL TESTING INSTRUCTIONS FOR BOTH AGENTS
# BOTH MAIN_AGENT AND TESTING_AGENT MUST PRESERVE THIS ENTIRE BLOCK

# Communication Protocol:
# If the `testing_agent` is available, main agent should delegate all testing tasks to it.
#
# You have access to a file called `test_result.md`. This file contains the complete testing state
# and history, and is the primary means of communication between main and the testing agent.
#
# Main and testing agents must follow this exact format to maintain testing data. 
# The testing data must be entered in yaml format Below is the data structure:
# 
## user_problem_statement: {problem_statement}
## backend:
##   - task: "Task name"
##     implemented: true
##     working: true  # or false or "NA"
##     file: "file_path.py"
##     stuck_count: 0
##     priority: "high"  # or "medium" or "low"
##     needs_retesting: false
##     status_history:
##         -working: true  # or false or "NA"
##         -agent: "main"  # or "testing" or "user"
##         -comment: "Detailed comment about status"
##
## frontend:
##   - task: "Task name"
##     implemented: true
##     working: true  # or false or "NA"
##     file: "file_path.js"
##     stuck_count: 0
##     priority: "high"  # or "medium" or "low"
##     needs_retesting: false
##     status_history:
##         -working: true  # or false or "NA"
##         -agent: "main"  # or "testing" or "user"
##         -comment: "Detailed comment about status"
##
## metadata:
##   created_by: "main_agent"
##   version: "1.0"
##   test_sequence: 0
##   run_ui: false
##
## test_plan:
##   current_focus:
##     - "Task name 1"
##     - "Task name 2"
##   stuck_tasks:
##     - "Task name with persistent issues"
##   test_all: false
##   test_priority: "high_first"  # or "sequential" or "stuck_first"
##
## agent_communication:
##     -agent: "main"  # or "testing" or "user"
##     -message: "Communication message between agents"

# Protocol Guidelines for Main agent
#
# 1. Update Test Result File Before Testing:
#    - Main agent must always update the `test_result.md` file before calling the testing agent
#    - Add implementation details to the status_history
#    - Set `needs_retesting` to true for tasks that need testing
#    - Update the `test_plan` section to guide testing priorities
#    - Add a message to `agent_communication` explaining what you've done
#
# 2. Incorporate User Feedback:
#    - When a user provides feedback that something is or isn't working, add this information to the relevant task's status_history
#    - Update the working status based on user feedback
#    - If a user reports an issue with a task that was marked as working, increment the stuck_count
#    - Whenever user reports issue in the app, if we have testing agent and task_result.md file so find the appropriate task for that and append in status_history of that task to contain the user concern and problem as well 
#
# 3. Track Stuck Tasks:
#    - Monitor which tasks have high stuck_count values or where you are fixing same issue again and again, analyze that when you read task_result.md
#    - For persistent issues, use websearch tool to find solutions
#    - Pay special attention to tasks in the stuck_tasks list
#    - When you fix an issue with a stuck task, don't reset the stuck_count until the testing agent confirms it's working
#
# 4. Provide Context to Testing Agent:
#    - When calling the testing agent, provide clear instructions about:
#      - Which tasks need testing (reference the test_plan)
#      - Any authentication details or configuration needed
#      - Specific test scenarios to focus on
#      - Any known issues or edge cases to verify
#
# 5. Call the testing agent with specific instructions referring to test_result.md
#
# IMPORTANT: Main agent must ALWAYS update test_result.md BEFORE calling the testing agent, as it relies on this file to understand what to test next.

#====================================================================================================
# END - Testing Protocol - DO NOT EDIT OR REMOVE THIS SECTION
#====================================================================================================



#====================================================================================================
# Testing Data - Main Agent and testing sub agent both should log testing data below this section
#====================================================================================================

## user_problem_statement: |
  Build a production-ready Next.js 15 + TypeScript + Tailwind + shadcn/ui + Supabase application
  named "Autonomous AI Creator" (persona name: "Axon"). Target: an autonomous AI technology persona
  that independently discovers AI news (via Tavily), evaluates it and generates content (via Claude
  Sonnet 4.5 through the Emergent Universal Key), remembers previous content (Supabase Postgres),
  and publishes over time to an internal dashboard/feed. This increment scaffolds the full
  architecture (see ARCHITECTURE.md) and implements: TypeScript conversion, Supabase server client,
  environment configuration, POST /api/agent/init, GET /api/agent/status, and the dashboard shell UI.

## backend:
##   - task: "TypeScript scaffold + Supabase admin client (lib/supabase/admin.ts)"
##     implemented: true
##     working: true
##     file: "lib/supabase/admin.ts, tsconfig.json"
##     stuck_count: 0
##     priority: "high"
##     needs_retesting: false
##     status_history:
##         -working: true
##         -agent: "main"
##         -comment: "Converted project to TypeScript, added server-only Supabase client using SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY. Verified via logs that requests reach Supabase's PostgREST schema cache (currently errors with 'table not found' because the user has not yet run supabase/migrations/0001_init_schema.sql in their Supabase project - this is expected until that manual one-time step is done)."
##
##   - task: "POST /api/agent/init"
##     implemented: true
##     working: "NA"
##     file: "app/api/[[...path]]/route.ts, lib/agent/persona.ts"
##     stuck_count: 0
##     priority: "high"
##     needs_retesting: true
##     status_history:
##         -working: "NA"
##         -agent: "main"
##         -comment: "Idempotently creates the default 'Axon' persona row in persona_config (if none exists) and logs an agent_runs record (status running -> succeeded/failed). Returns { status, persona, run_id, checks }. BLOCKED on testing until the Supabase SQL migration (supabase/migrations/0001_init_schema.sql) has been run by the user in their Supabase SQL Editor - tables do not exist yet, endpoint will currently return 500 'relation does not exist'. Ready to test once schema is created."
##
##   - task: "GET /api/agent/status"
##     implemented: true
##     working: "NA"
##     file: "app/api/[[...path]]/route.ts, lib/agent/persona.ts"
##     stuck_count: 0
##     priority: "high"
##     needs_retesting: true
##     status_history:
##         -working: "NA"
##         -agent: "main"
##         -comment: "Read-only snapshot: persona, last agent_runs entry, live counts of news_items/generated_posts, and integration health checks (supabase/tavily/llm). Same blocker as above - needs schema to exist in Supabase first."

## frontend:
##   - task: "Dashboard shell UI (Axon persona, status cards, Initialize Agent button)"
##     implemented: true
##     working: "NA"
##     file: "app/page.tsx, components/dashboard/agent-dashboard.tsx, components/dashboard/status-pill.tsx"
##     stuck_count: 0
##     priority: "high"
##     needs_retesting: false
##     status_history:
##         -working: "NA"
##         -agent: "main"
##         -comment: "Apple/Linear/Vercel-styled dark dashboard verified visually via screenshot tool: hero, 3 integration status cards (Supabase/Tavily/Claude), Initialize Agent CTA, empty feed state. Not yet submitted for formal frontend testing per protocol (awaiting user go-ahead)."

## metadata:
##   created_by: "main_agent"
##   version: "1.0"
##   test_sequence: 1
##   run_ui: false

## test_plan:
##   current_focus:
##     - "POST /api/agent/init"
##     - "GET /api/agent/status"
##   stuck_tasks: []
##   test_all: false
##   test_priority: "high_first"

## agent_communication:
##     -agent: "main"
##     -message: "Scaffolded Autonomous AI Creator (Axon): TypeScript conversion, Supabase admin client, env vars (Supabase/Tavily/Emergent LLM key), full architecture docs (ARCHITECTURE.md), SQL migration file, and POST /api/agent/init + GET /api/agent/status endpoints + dashboard UI. BLOCKER: user must run supabase/migrations/0001_init_schema.sql in their Supabase SQL Editor before backend testing can succeed (tables do not exist yet - confirmed via live logs showing 'table not found' errors, which proves the Supabase connection itself works correctly)."

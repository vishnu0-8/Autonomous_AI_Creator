// Next.js 15 instrumentation hook \u2014 runs exactly once when the server process boots.
// This is the official Next.js mechanism for starting background work on server start,
// and is how the autonomous publishing pipeline begins running "without any additional
// prompts" after the app is up: no existing route (including POST /api/agent/init) is
// modified to achieve this.
const START_RETRY_DELAYS_MS = [10_000, 30_000, 60_000];

async function startSchedulerWithRetry(): Promise<void> {
  const { schedulerService } = await import('@/lib/scheduler/scheduler-service');

  for (let attempt = 0; attempt <= START_RETRY_DELAYS_MS.length; attempt += 1) {
    try {
      await schedulerService.start();
      return;
    } catch (error) {
      // Common transient cause: Supabase's PostgREST schema cache takes a short time to pick up
      // a brand-new table (e.g. scheduler_state) right after a migration is applied. Retry a few
      // times with backoff before giving up until the next process restart.
      const delay = START_RETRY_DELAYS_MS[attempt];
      if (delay === undefined) {
        console.error('[instrumentation] Scheduler failed to start after retries, server will boot normally without it:', error);
        return;
      }
      console.warn(`[instrumentation] Scheduler start failed (attempt ${attempt + 1}), retrying in ${delay}ms`, error);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    // Fire-and-forget: must NEVER block or throw during server boot.
    void startSchedulerWithRetry();
  }
}

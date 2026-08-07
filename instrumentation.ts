// Next.js 15 instrumentation hook \u2014 runs exactly once when the server process boots.
// This is the official Next.js mechanism for starting background work on server start,
// and is how the autonomous publishing pipeline begins running "without any additional
// prompts" after the app is up: no existing route (including POST /api/agent/init) is
// modified to achieve this.
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    try {
      const { schedulerService } = await import('@/lib/scheduler/scheduler-service');
      await schedulerService.start();
    } catch (error) {
      // Must NEVER throw here: an unhandled error would take down the entire server boot.
      // (e.g. supabase/migrations/0005_scheduler_state.sql not yet applied.) Log and move on;
      // SchedulerService.start() is retried on the next process restart.
      console.error('[instrumentation] Scheduler failed to start, server will boot normally without it:', error);
    }
  }
}

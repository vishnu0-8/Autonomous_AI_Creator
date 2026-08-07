import 'server-only';

import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { runPublishingCycle } from '@/lib/pipeline/publishing-pipeline';
import type { SchedulerState } from '@/lib/scheduler/types';

const DEFAULT_INTERVAL_MINUTES = Number(process.env.SCHEDULER_INTERVAL_MINUTES) || 240;
const INITIAL_BOOT_DELAY_MS = 15_000;
const LOCK_STALE_MS = 15 * 60 * 1000;
const RECHECK_DELAY_MS = 60_000;
const RETRY_BASE_MINUTES = 5;
const MIN_DELAY_MS = 5_000;

declare global {
  // Survives Next.js dev-mode hot-reload re-execution of this module (same pattern used for
  // singleton DB connections elsewhere) \u2014 guarantees only one scheduler loop per process.
  // eslint-disable-next-line no-var
  var __axonSchedulerStarted: boolean | undefined;
}

/**
 * SchedulerService \u2014 runs the autonomous publishing cycle on a persisted, configurable
 * interval. All state (enabled flag, interval, lock, failure count, next run time) lives in
 * `scheduler_state`, so the schedule survives process restarts and a crashed run can never
 * permanently block future runs (stale-lock recovery + exponential retry backoff).
 */
export class SchedulerService {
  private timer: NodeJS.Timeout | null = null;

  async start(): Promise<void> {
    if (globalThis.__axonSchedulerStarted) {
      console.info('[SchedulerService] Already started in this process (survives hot-reload), skipping');
      return;
    }

    const state = await this.ensureState();
    if (!state.is_enabled) {
      console.info('[SchedulerService] scheduler_state.is_enabled=false, not starting');
      return;
    }

    globalThis.__axonSchedulerStarted = true;
    console.info(
      `[SchedulerService] Started. interval=${state.interval_minutes}min next_run_at=${state.next_run_at}`
    );
    this.timer = setTimeout(() => this.tick(), INITIAL_BOOT_DELAY_MS);
  }

  private async ensureState(): Promise<SchedulerState> {
    const supabase = getSupabaseAdmin();

    const { data: existing, error: fetchError } = await supabase
      .from('scheduler_state')
      .select('*')
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (fetchError) {
      throw new Error(`[SchedulerService] Failed to read scheduler_state: ${fetchError.message}`);
    }

    if (existing) return existing as SchedulerState;

    const { data: created, error: insertError } = await supabase
      .from('scheduler_state')
      .insert({
        is_enabled: true,
        interval_minutes: DEFAULT_INTERVAL_MINUTES,
        next_run_at: new Date().toISOString(),
      })
      .select('*')
      .single();

    if (insertError || !created) {
      throw new Error(`[SchedulerService] Failed to create scheduler_state row: ${insertError?.message}`);
    }

    return created as SchedulerState;
  }

  private async tick(): Promise<void> {
    try {
      const state = await this.ensureState();

      if (!state.is_enabled) {
        this.timer = setTimeout(() => this.tick(), RECHECK_DELAY_MS);
        return;
      }

      const now = Date.now();
      const dueAt = new Date(state.next_run_at).getTime();

      if (now < dueAt) {
        this.timer = setTimeout(() => this.tick(), Math.max(dueAt - now, MIN_DELAY_MS));
        return;
      }

      const lockedState = await this.acquireLock(state);
      if (!lockedState) {
        console.info('[SchedulerService] Another execution already in progress, rechecking shortly');
        this.timer = setTimeout(() => this.tick(), RECHECK_DELAY_MS);
        return;
      }

      let failed = false;
      let runId: string | null = null;
      try {
        console.info('[SchedulerService] Running publishing cycle...');
        const result = await runPublishingCycle();
        runId = result.run_id;
        console.info(
          `[SchedulerService] Cycle complete: discovered=${result.discovered} judged=${result.judged} accepted=${result.accepted} published=${result.published}`
        );
      } catch (err) {
        failed = true;
        console.error('[SchedulerService] Publishing cycle failed', err);
      }

      const delayMs = await this.releaseLockAndScheduleNext(lockedState, failed, runId);
      this.timer = setTimeout(() => this.tick(), delayMs);
    } catch (err) {
      console.error('[SchedulerService] tick() failed unexpectedly, retrying shortly', err);
      this.timer = setTimeout(() => this.tick(), RECHECK_DELAY_MS);
    }
  }

  /** Only succeeds if not currently locked, or the existing lock is stale (recovers from a crashed run). */
  private async acquireLock(state: SchedulerState): Promise<SchedulerState | null> {
    const supabase = getSupabaseAdmin();

    const lockIsStale =
      state.is_running &&
      Boolean(state.lock_acquired_at) &&
      Date.now() - new Date(state.lock_acquired_at as string).getTime() > LOCK_STALE_MS;

    if (state.is_running && !lockIsStale) {
      return null;
    }

    const { data, error } = await supabase
      .from('scheduler_state')
      .update({ is_running: true, lock_acquired_at: new Date().toISOString() })
      .eq('id', state.id)
      .eq('is_running', state.is_running)
      .select('*')
      .maybeSingle();

    if (error) {
      console.error('[SchedulerService] Failed to acquire lock', error);
      return null;
    }

    return (data as SchedulerState) ?? null;
  }

  private async releaseLockAndScheduleNext(
    state: SchedulerState,
    failed: boolean,
    runId: string | null
  ): Promise<number> {
    const supabase = getSupabaseAdmin();
    const now = new Date();

    const consecutiveFailures = failed ? state.consecutive_failures + 1 : 0;
    const intervalMinutes = state.interval_minutes || DEFAULT_INTERVAL_MINUTES;

    // Exponential backoff on repeated failures, capped at the normal interval so a persistently
    // failing dependency never gets hammered faster than the configured cadence would anyway.
    const nextDelayMinutes = failed
      ? Math.min(intervalMinutes, RETRY_BASE_MINUTES * Math.pow(2, Math.max(0, consecutiveFailures - 1)))
      : intervalMinutes;

    const nextRunAt = new Date(now.getTime() + nextDelayMinutes * 60_000);

    const { error } = await supabase
      .from('scheduler_state')
      .update({
        is_running: false,
        lock_acquired_at: null,
        last_run_id: runId ?? state.last_run_id,
        last_run_at: now.toISOString(),
        next_run_at: nextRunAt.toISOString(),
        consecutive_failures: consecutiveFailures,
        updated_at: now.toISOString(),
      })
      .eq('id', state.id);

    if (error) {
      console.error('[SchedulerService] Failed to release lock / persist next_run_at', error);
    }

    return Math.max(nextDelayMinutes * 60_000, MIN_DELAY_MS);
  }
}

export const schedulerService = new SchedulerService();

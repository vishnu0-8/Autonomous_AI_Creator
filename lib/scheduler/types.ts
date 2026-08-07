export interface SchedulerState {
  id: string;
  is_enabled: boolean;
  interval_minutes: number;
  last_run_id: string | null;
  last_run_at: string | null;
  next_run_at: string;
  is_running: boolean;
  lock_acquired_at: string | null;
  consecutive_failures: number;
  created_at: string;
  updated_at: string;
}

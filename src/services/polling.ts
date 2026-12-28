export interface BeeperPolling {
  stop(): void;
  /** Loads again soon, for example after a live event. Calls in quick succession fold into one load. */
  refresh(): void;
}

/**
 * Polls one loader without overlapping requests. The timer skips while the page is hidden;
 * `refresh()` doesn't, so the glasses still get new messages while the phone is locked.
 */
export function startBeeperPolling(load: () => Promise<void>, intervalMs: number, minGapMs = 1000): BeeperPolling {
  let running = false;
  let stopped = false;
  let again = false;
  let lastStart = 0;
  let soon: ReturnType<typeof setTimeout> | undefined;

  const run = async () => {
    running = true;
    lastStart = Date.now();
    try { await load(); }
    finally {
      running = false;
      if (again) {
        again = false;
        refresh();
      }
    }
  };
  const refresh = () => {
    if (stopped || soon) return;
    soon = setTimeout(() => {
      soon = undefined;
      if (stopped) return;
      // A load already under way may have read the data before the change, so run once more after it.
      if (running) again = true;
      else void run();
    }, Math.max(0, lastStart + minGapMs - Date.now()));
  };
  const tick = () => {
    if (!stopped && !running && !document.hidden) void run();
  };
  const onVisible = () => {
    if (!document.hidden) refresh();
  };

  const timer = setInterval(tick, intervalMs);
  document.addEventListener('visibilitychange', onVisible);
  return {
    stop() {
      stopped = true;
      clearInterval(timer);
      clearTimeout(soon);
      document.removeEventListener('visibilitychange', onVisible);
    },
    refresh,
  };
}

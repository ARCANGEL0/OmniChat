/** Poll one loader without overlapping requests or background work. */
export function startBeeperPolling(load: () => Promise<void>, intervalMs: number): () => void {
  let pending = false;
  let stopped = false;
  const tick = async () => {
    if (stopped || pending || document.hidden) return;
    pending = true;
    try { await load(); }
    finally { pending = false; }
  };
  const timer = setInterval(() => { void tick(); }, intervalMs);
  return () => { stopped = true; clearInterval(timer); };
}

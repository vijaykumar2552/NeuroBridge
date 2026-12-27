import { useCallback, useEffect, useRef, useState } from 'react';
import { EogEngine } from '../engine/engine';
import { DiagnosticRun, observe, startRun, stopRun } from '../utils/diagnostics';

const LOOK_MS = 500;

export interface DiagnosticsController {
  run: DiagnosticRun | null;
  running: boolean;
  start: () => void;
  stop: () => void;
  clear: () => void;
}

/** Watches the signal while the person moves between screens. Off until started. */
export function useDiagnostics(engine: EogEngine): DiagnosticsController {
  const [run, setRun] = useState<DiagnosticRun | null>(null);
  const running = run !== null && run.stoppedAt === null;
  const checkedAt = useRef(0);

  const look = useCallback(() => {
    const now = Date.now();
    const { source, running: active } = engine.getSnapshot();
    const samples = engine.recent(Math.min(15_000, now - checkedAt.current + 1000));
    checkedAt.current = now;
    return { now, source, running: active, samples };
  }, [engine]);

  const start = useCallback(() => {
    checkedAt.current = Date.now();
    setRun(startRun(look()));
  }, [look]);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      const seen = look();
      setRun((r) => (r && r.stoppedAt === null ? observe(r, seen) : r));
    }, LOOK_MS);
    return () => window.clearInterval(id);
  }, [look, running]);

  return {
    run,
    running,
    start,
    stop: useCallback(() => setRun((r) => (r && r.stoppedAt === null ? stopRun(r, Date.now()) : r)), []),
    // While running, clearing starts a fresh count.
    clear: useCallback(() => (running ? start() : setRun(null)), [running, start]),
  };
}

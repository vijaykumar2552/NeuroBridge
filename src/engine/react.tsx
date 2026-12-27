import { createContext, ReactNode, useContext, useEffect, useRef, useSyncExternalStore } from 'react';
import { CommandHandler, EngineSnapshot, EogEngine } from './engine';

const EngineContext = createContext<EogEngine | null>(null);

/** Provides one engine to the whole app and keeps its clock running on every screen. */
export function EngineProvider({ engine, children }: { engine: EogEngine; children: ReactNode }) {
  useEffect(() => {
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      engine.tick(now - last);
      last = now;
    }, 20);
    return () => window.clearInterval(id);
  }, [engine]);
  return <EngineContext.Provider value={engine}>{children}</EngineContext.Provider>;
}

export function useEngine(): EogEngine {
  const engine = useContext(EngineContext);
  if (!engine) throw new Error('useEngine must be used inside EngineProvider');
  return engine;
}

export function useEngineSnapshot(): EngineSnapshot {
  const engine = useEngine();
  return useSyncExternalStore(engine.subscribe, engine.getSnapshot);
}

/** True while a recording runs: channels, direction and mains filter must stay as they are. */
export function useConfigurationLocked(): boolean {
  const engine = useEngine();
  return useSyncExternalStore(engine.subscribe, () => engine.configurationLocked);
}

/** Receives eye commands while mounted. Return `false` to let the screen below handle it. */
export function useGestureCommands(handler: CommandHandler, options: { fallback?: boolean } = {}): void {
  const engine = useEngine();
  const { fallback = false } = options;
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(() => {
    return engine.onCommand((command, info) => latest.current(command, info), { fallback });
  }, [engine, fallback]);
}

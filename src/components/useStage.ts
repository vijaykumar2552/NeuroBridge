import { DependencyList, RefObject, useEffect, useRef, useState } from 'react';
import type { Stage3d, StageOptions } from '../three/Stage3d';

const idle = () => new Promise<void>((r) => ('requestIdleCallback' in window ? requestIdleCallback(() => r(), { timeout: 1500 }) : setTimeout(r, 200)));

/**
 * Runs a 3D picture on a canvas: loads its code when it is needed, stops it while it is out of
 * sight or `paused`, and takes everything back when it leaves. `make` returns the picture and what
 * must be ended with it. Without `wanted`, or after a failure, nothing runs and `ready` stays false.
 */
export function useStage(
  canvas: RefObject<HTMLCanvasElement | null>,
  { wanted, paused, make }: { wanted: boolean; paused: boolean; make: (common: StageOptions) => Promise<{ stage: Stage3d; end?: () => void }> },
  again: DependencyList = []
): { possible: boolean; ready: boolean } {
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const stage = useRef<Stage3d | null>(null);
  const seen = useRef(true);
  const stop = useRef(paused);
  const latest = useRef(make);
  useEffect(() => {
    latest.current = make;
  });
  const possible = wanted && !failed;

  useEffect(() => {
    stop.current = paused;
    stage.current?.setRunning(seen.current && !paused);
  }, [paused]);

  useEffect(() => {
    const el = canvas.current;
    if (!possible || !el) return;
    let gone = false;
    let off = () => {};
    // The page itself comes first.
    idle()
      .then(() => latest.current({ canvas: el, onGiveUp: () => !gone && setFailed(true), onReady: () => !gone && setReady(true) }))
      .then(async (made) => {
        if (!gone) await made.stage.prepare();
        return made;
      })
      .then(({ stage: made, end }) => {
        if (gone) {
          end?.();
          return made.dispose();
        }
        stage.current = made;
        const size = new ResizeObserver(() => made.resize(el.clientWidth, el.clientHeight));
        size.observe(el);
        const sight = new IntersectionObserver(([e]) => {
          seen.current = e.isIntersecting;
          made.setRunning(seen.current && !stop.current);
        });
        sight.observe(el);
        off = () => {
          size.disconnect();
          sight.disconnect();
          end?.();
          made.dispose();
          stage.current = null;
        };
        made.resize(el.clientWidth, el.clientHeight);
        made.setRunning(seen.current && !stop.current);
      })
      .catch(() => !gone && setFailed(true));
    return () => {
      gone = true;
      off();
      setReady(false);
    };
  }, [possible, ...again]);

  return { possible, ready };
}

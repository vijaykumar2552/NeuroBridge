import { useSyncExternalStore } from 'react';
import { SignalView, ViewState } from '../../dsp/signalView';
import { EogEngine } from '../../engine/engine';
import { useEngine } from '../../engine/react';

const views = new WeakMap<EogEngine, SignalView>();

/** The one view on the signal that the visualizer screens share. It lasts as long as the page is open. */
export function useSignalView(): [SignalView, ViewState] {
  const engine = useEngine();
  let view = views.get(engine);
  if (!view) views.set(engine, (view = new SignalView(engine)));
  return [view, useSyncExternalStore(view.subscribe, view.get)];
}

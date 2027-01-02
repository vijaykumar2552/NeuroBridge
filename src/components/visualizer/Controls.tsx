import { ReactNode, RefObject, useEffect, useState } from 'react';
import { Camera, ChevronLeft, ChevronRight, Eraser, Maximize2, Minimize2, Pause, Radio, RotateCcw } from 'lucide-react';
import { TIME_WINDOWS, ViewState, inputName } from '../../dsp/signalView';
import { useEngineSnapshot } from '../../engine/react';
import { windowTable } from '../../utils/signalTable';
import { toast } from '../Toaster';
import { Range, Segmented, downloadText } from '../ui';
import { clockText, inputColor, unitText } from './canvasKit';
import { useSignalView } from './useSignalView';

/** Something that is read from the signal at a steady pace, because samples do not announce themselves to the page. */
export function useSampled<T>(read: () => T, everyMs: number, key: unknown): T {
  const [seen, setSeen] = useState(() => ({ key, value: read() }));
  let now = seen;
  // A new key is read at once: the old value must not stand beside new words, not even for one picture.
  if (!Object.is(seen.key, key)) setSeen((now = { key, value: read() }));
  useEffect(() => {
    const id = window.setInterval(() => setSeen({ key, value: read() }), everyMs);
    return () => window.clearInterval(id);
    // `key` holds everything `read` depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [everyMs, key]);
  return now.value;
}

/** Number of inputs that the source really delivers. Zero until its first sample. */
export function useInputCount(): number {
  const [view, state] = useSignalView();
  const { source } = useEngineSnapshot();
  return useSampled(() => view.look().history.channelCount, 250, `${source.kind}|${source.label}|${state.paused}`);
}

export function useFullScreen(ref: RefObject<HTMLElement | null>): { possible: boolean; on: boolean; toggle: () => void } {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const look = () => setOn(document.fullscreenElement !== null && document.fullscreenElement === ref.current);
    document.addEventListener('fullscreenchange', look);
    return () => document.removeEventListener('fullscreenchange', look);
  }, [ref]);
  return {
    possible: document.fullscreenEnabled,
    on,
    toggle: () => void (on ? document.exitFullscreen() : ref.current?.requestFullscreen())?.catch(() => undefined),
  };
}

export function FullScreenButton({ screen, name }: { screen: ReturnType<typeof useFullScreen>; name: string }) {
  if (!screen.possible) return null;
  const Icon = screen.on ? Minimize2 : Maximize2;
  const text = screen.on ? 'Leave full screen' : 'Full screen';
  return (
    <button type="button" className="nb-btn nb-btn-small" aria-label={`${text}: ${name}`} onClick={screen.toggle}>
      <Icon className="h-4 w-4" aria-hidden="true" />
      <span className="max-sm:sr-only">{text}</span>
    </button>
  );
}

/** Stops and moves the picture. The device, the recognition and a recording go on. */
export function Transport({ children }: { children?: ReactNode }) {
  const [view, state] = useSignalView();
  const { paused, backMs, seconds } = state;
  const look = useSampled(() => {
    const { endMs, fromMs, history } = view.look();
    return { endMs, empty: history.length === 0, furthest: view.furthestBackMs(), fromMs: Math.max(fromMs, history.length ? history.timeAt(history.first) : 0) };
  }, 500, state);
  return (
    <div role="group" aria-label="Picture" className="flex flex-wrap items-center gap-2">
      {paused ? (
        <button type="button" className="nb-btn nb-btn-primary nb-btn-small" onClick={() => view.goLive()}>
          <Radio className="h-4 w-4" aria-hidden="true" />
          Back to live
        </button>
      ) : (
        <button type="button" className="nb-btn nb-btn-small" disabled={look.empty} onClick={() => view.pause()}>
          <Pause className="h-4 w-4" aria-hidden="true" />
          Pause picture
        </button>
      )}
      <button type="button" className="nb-btn nb-btn-small" disabled={look.empty || (paused ? backMs >= look.furthest : look.furthest <= 0)} onClick={() => view.step(-1)}>
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        Previous window
      </button>
      <button type="button" className="nb-btn nb-btn-small" disabled={!paused || backMs <= 0} onClick={() => view.step(1)}>
        Next window
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </button>
      {children}
      <span role="status" data-testid="view-part" className="nb-muted text-xs tabular-nums">
        {look.empty ? 'No samples yet.' : paused ? `Stopped: ${clockText(Math.max(0, look.endMs - seconds * 1000), 1)} to ${clockText(look.endMs, 1)}. The source goes on.` : `Live, last ${seconds} s.`}
      </span>
    </div>
  );
}

const RANGES = [50, 100, 250, 500, 1000, 2048];

export function ScaleControls() {
  const [view, { seconds, zoom, range, shown }] = useSignalView();
  const unit = unitText(view.look().source.unit);
  return (
    <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
      <div>
        <p className="nb-muted mb-1.5 text-xs font-medium">Signal</p>
        <Segmented label="Signal on show" value={shown} onChange={(v) => view.set({ shown: v })} options={[['raw', 'Raw'], ['filtered', 'Filtered'], ['both', 'Both'], ['combined', 'Combined']]} />
      </div>
      <div>
        <p className="nb-muted mb-1.5 text-xs font-medium">Time window</p>
        <Segmented
          label="Time window"
          value={String(seconds)}
          onChange={(v) => view.set({ seconds: Number(v) as ViewState['seconds'] })}
          options={TIME_WINDOWS.map((s) => [String(s), `${s} s`] as const)}
        />
      </div>
      <label className="text-xs font-medium">
        <span className="nb-muted mb-1.5 block">Height of a lane</span>
        <select className="nb-field min-h-12 !w-auto text-sm" value={range} onChange={(e) => view.set({ range: e.target.value === 'auto' ? 'auto' : Number(e.target.value) })}>
          <option value="auto">Fits the signal</option>
          {RANGES.map((r) => (
            <option key={r} value={r}>
              ±{r} {unit}
            </option>
          ))}
        </select>
      </label>
      <div className="w-full max-w-[17rem] min-w-[12rem] flex-1">
        <p className="mb-1.5 flex justify-between text-xs font-medium">
          <span className="nb-muted">Zoom</span>
          <output className="font-mono tabular-nums">{zoom}×</output>
        </p>
        <div className="flex items-center gap-2">
          <Range aria-label="Zoom" min={1} max={10} step={1} value={zoom} aria-valuetext={`${zoom} times`} onChange={(e) => view.set({ zoom: Number(e.target.value) })} className="flex-1" />
          <button type="button" className="nb-btn nb-btn-small nb-btn-icon" aria-label="Reset zoom" disabled={zoom === 1} onClick={() => view.set({ zoom: 1 })}>
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}

/** One switch for every input the source has, and no others. */
export function InputSwitches({ count }: { count: number }) {
  const [view, { hidden }] = useSignalView();
  const { source } = view.look();
  const all = Array.from({ length: count }, (_, i) => i);
  const visible = all.filter((i) => !hidden.includes(i));
  return (
    <div role="group" aria-label="Inputs on show" className="flex flex-wrap items-center gap-2">
      {all.map((i) => {
        const { id, role } = inputName(source, i);
        const on = !hidden.includes(i);
        return (
          <label key={i} className="nb-toggle nb-input-switch" style={{ '--own': `var(${inputColor(i)})` } as React.CSSProperties}>
            <input type="checkbox" checked={on} onChange={() => view.set({ hidden: on ? [...hidden, i] : hidden.filter((h) => h !== i) })} />
            {id}
            {role && <span className="nb-muted font-normal">{role}</span>}
          </label>
        );
      })}
      <button type="button" className="nb-btn nb-btn-small" disabled={visible.length === count} onClick={() => view.set({ hidden: [] })}>
        Select all
      </button>
      <button type="button" className="nb-btn nb-btn-small" disabled={visible.length === 0} onClick={() => view.set({ hidden: all })}>
        Deselect all
      </button>
    </div>
  );
}

/** A snapshot of the numbers behind the picture: every input, received and filtered. The picture goes on. */
export function SnapshotButton() {
  const [view, { seconds }] = useSignalView();
  const save = () => {
    const table = windowTable(view.look(), seconds * 1000);
    if (!table) return toast('There are no samples on show.');
    downloadText(table.name, table.content);
    toast(`The download of ${table.samples.toLocaleString('en-US')} samples of every input was started.`);
  };
  return (
    <button type="button" className="nb-btn nb-btn-small" onClick={save}>
      <Camera className="h-4 w-4" aria-hidden="true" />
      Save this window
    </button>
  );
}

/** What the picture stands for: how many samples, where their times come from, and whether all of them are in it. */
export function PictureFacts() {
  const [view, state] = useSignalView();
  const { source, count, measured } = useSampled(
    () => {
      const { history, source, endMs, fromMs } = view.look();
      // A sample exactly on the left edge belongs to the window before.
      const from = Math.max(history.at(endMs - state.seconds * 1000 + 1e-6), history.at(fromMs));
      const count = Math.max(0, history.at(endMs + 1e-6) - from);
      return { source, count, measured: view.measured() };
    },
    500,
    state
  );
  const { kind, sampleRateHz: hz } = source;
  if (kind === 'DISCONNECTED') return null;
  const times =
    kind === 'LIVE'
      ? `Times come from the counter of the board at ${hz} samples per second, a rate the board does not confirm. Measured: ${measured ? `${measured.hz.toFixed(1)} ± ${Math.max(0.1, measured.errorHz).toFixed(1)}` : 'not yet'}.`
      : kind === 'RECORDED'
        ? `Times are those of the recording, ${hz} samples per second.`
        : `Times are those of the simulator, ${hz} samples per second.`;
  return (
    <p data-testid="picture-facts" className="nb-muted text-xs leading-relaxed tabular-nums">
      {count.toLocaleString('en-US')} of {(state.seconds * hz).toLocaleString('en-US')} samples of each input in this window of {state.seconds} s. None is smoothed or added; where several share one column of the screen, the line covers their lowest and highest. {times}
    </p>
  );
}

export function ClearButton() {
  const [view] = useSignalView();
  return (
    <button type="button" className="nb-btn nb-btn-small" onClick={() => view.clear()}>
      <Eraser className="h-4 w-4" aria-hidden="true" />
      Clear picture
    </button>
  );
}

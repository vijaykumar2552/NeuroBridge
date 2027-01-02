import { inputName, Look } from '../../dsp/signalView';
import { numbersOf } from '../../dsp/channelCheck';
import { median, noiseFromSecondDifference } from '../../engine/filters';
import { useSampled } from '../visualizer/Controls';
import { numberText, unitText } from '../visualizer/canvasKit';
import { useSignalView } from '../visualizer/useSignalView';

interface Numbers {
  rest: number;
  amplitude: number;
  peakToPeak: number;
  rms: number;
  variance: number;
  noise: number;
  atEnd: number | null;
  samples: number;
}

/** Numbers of one channel in the window on show. Null while there are too few samples to say anything. */
export function numbersIn({ history, filtered, source, endMs, fromMs }: Look, input: number, kind: 'raw' | 'filtered', windowMs: number): Numbers | null {
  if (input >= history.channelCount) return null;
  const from = Math.max(history.at(endMs - windowMs + 1e-6), history.at(fromMs));
  const to = history.at(endMs + 1e-6);
  const values: number[] = [];
  let atEnd = 0;
  for (let n = from; n < to; n++) {
    const raw = history.valueAt(input, n);
    if (!Number.isFinite(raw)) continue;
    if (source.rails && (raw <= source.rails.min || raw >= source.rails.max)) atEnd += 1;
    values.push(kind === 'raw' ? raw : filtered.valueAt(input, n));
  }
  const sound = values.filter(Number.isFinite);
  const all = numbersOf(sound);
  if (!all || all.samples < history.sampleRateHz / 2) return null;
  const rest = median(sound.slice());
  return {
    rest,
    amplitude: Math.max(all.max - rest, rest - all.min),
    peakToPeak: all.peakToPeak,
    rms: all.deviation,
    variance: all.deviation ** 2,
    noise: noiseFromSecondDifference(sound),
    atEnd: source.rails ? atEnd : null,
    samples: all.samples,
  };
}

const ROWS: Array<[keyof Numbers, string, string]> = [
  ['rest', 'Resting level', 'the middle value'],
  ['amplitude', 'Amplitude', 'furthest from the resting level'],
  ['peakToPeak', 'Peak to peak', 'highest minus lowest'],
  ['rms', 'RMS', 'around the mean'],
  ['variance', 'Variance', 'square of the RMS'],
  ['noise', 'Fast noise', 'from neighbouring samples'],
];

/** Calculated from the samples in the picture, twice a second. */
export function SignalNumbers({ channels, kind }: { channels: ReadonlyArray<{ input: number; name: string; color: string }>; kind: 'raw' | 'filtered' }) {
  const [view, state] = useSignalView();
  const { unit, rails, all } = useSampled(
    () => {
      const look = view.look();
      return {
        unit: unitText(look.source.unit),
        rails: look.source.rails !== null,
        all: channels.map((c) => ({ ...c, id: inputName(look.source, c.input).id, numbers: numbersIn(look, c.input, kind, state.seconds * 1000) })),
      };
    },
    500,
    // A string, so that the same choice is the same key.
    JSON.stringify([kind, state.seconds, state.paused, state.backMs, state.common, state.filters, channels.map((c) => c.input)])
  );
  return (
    <div data-testid="signal-numbers">
      <table className="w-full text-left text-sm">
        <caption className="nb-muted pb-3 text-left text-[0.8125rem]">
          {kind === 'raw' ? 'Received' : 'Filtered'} values of the {state.seconds} s on show, in {unit}
        </caption>
        <thead>
          <tr className="text-xs">
            <th scope="col" className="sr-only">Value</th>
            {all.map((c) => (
              <th key={c.input} scope="col" className="pb-2 text-right font-semibold">
                <span aria-hidden="true" className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ background: `var(${c.color})` }} />
                {c.name} <span className="nb-muted font-normal">{c.id}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ROWS.map(([id, name, says]) => (
            <tr key={id} className="border-t" style={{ borderColor: 'var(--nb-line)' }}>
              <th scope="row" className="py-2 pr-3 font-medium">
                {name} <span className="nb-muted block text-xs font-normal">{says}</span>
              </th>
              {all.map((c) => (
                <td key={c.input} className="py-2 text-right font-mono tabular-nums">
                  {c.numbers ? numberText(c.numbers[id] as number) : '–'}
                </td>
              ))}
            </tr>
          ))}
          <tr className="border-t" style={{ borderColor: 'var(--nb-line)' }}>
            <th scope="row" className="py-2 pr-3 font-medium">
              At the converter limit <span className="nb-muted block text-xs font-normal">samples in this window</span>
            </th>
            {all.map((c) => (
              <td key={c.input} className="py-2 text-right font-mono tabular-nums">{!rails ? 'limits not known' : c.numbers?.atEnd ?? '–'}</td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

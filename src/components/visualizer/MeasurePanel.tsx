import { useState } from 'react';
import { Ruler } from 'lucide-react';
import { inputName, measureBetween } from '../../dsp/signalView';
import { Range, Segmented } from '../ui';
import { clockText, inputColor, numberText, unitText } from './canvasKit';
import { useSignalView } from './useSignalView';

export function MeasureButton() {
  const [view, { marks }] = useSignalView();
  const empty = view.look().history.length === 0;
  return (
    <button type="button" className={`nb-btn nb-btn-small ${marks ? 'nb-btn-primary' : ''}`} aria-pressed={marks !== null} disabled={empty} onClick={() => view.measure(!marks)}>
      <Ruler className="h-4 w-4" aria-hidden="true" />
      Measure
    </button>
  );
}

const signed = (v: number) => `${v < 0 ? '−' : '+'}${numberText(Math.abs(v))}`;

/** Two markers on samples of the stopped picture, and what lies between them. Received or filtered values, never mixed. */
export function MeasurePanel({ inputs }: { inputs: readonly number[] }) {
  const [view, state] = useSignalView();
  const { marks, seconds, shown } = state;
  const [own, setOwn] = useState<'raw' | 'filtered' | null>(null);
  if (!marks) return null;
  const kind = own ?? (shown === 'raw' ? 'raw' : 'filtered');
  const look = view.look();
  const unit = unitText(look.source.unit);
  const startMs = Math.max(0, look.endMs - seconds * 1000);
  const apart = Math.abs(marks[1] - marks[0]);
  const outside = marks.some((m) => m < startMs - 1 || m > look.endMs + 1);
  const columns = ['At A', 'At B', 'B − A', 'Minimum', 'Maximum', 'Mean', 'Deviation', 'Peak to peak'];
  return (
    <section aria-label="Measurement" data-testid="measure" className="nb-measure">
      <dl className="nb-instrument">
        {([['Marker A', clockText(marks[0], 3), ''], ['Marker B', clockText(marks[1], 3), ''], ['Time between', apart >= 1000 ? (apart / 1000).toFixed(3) : apart.toFixed(0), apart >= 1000 ? 's' : 'ms'], ['As a frequency, 1/Δt', apart > 0 ? (1000 / apart).toFixed(2) : '–', 'Hz']] as const).map(([name, value, u]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd className="nb-digits !text-xl">
              {value} {u && <small>{u}</small>}
            </dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
        {([0, 1] as const).map((m) => (
          <label key={m} className="flex items-center gap-3 text-xs font-medium">
            <span className="nb-marker-flag">{'AB'[m]}</span>
            <Range
              aria-label={`Marker ${'AB'[m]}`}
              min={startMs}
              max={look.endMs}
              step={look.history.periodMs}
              value={Math.min(look.endMs, Math.max(startMs, marks[m]))}
              aria-valuetext={clockText(marks[m], 3)}
              onChange={(e) => view.setMark(m, Number(e.target.value))}
              className="flex-1"
            />
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented label="Measured on" value={kind} onChange={setOwn} options={[['raw', 'Raw'], ['filtered', 'Filtered']]} />
        {outside && (
          <button type="button" className="nb-btn nb-btn-small" onClick={() => view.measure(true)}>
            Bring the markers into the picture
          </button>
        )}
        <p className="nb-muted text-xs">Drag the markers in the picture or move them here, sample by sample. Values in {unit}.</p>
      </div>
      <div className="@container">
        <table className="nb-table-blocks w-full text-left text-[0.8125rem]">
          <caption className="sr-only">
            {kind === 'raw' ? 'Received' : 'Filtered'} values at the markers and between them, in {unit}
          </caption>
          <thead>
            <tr className="nb-muted text-xs">
              <th scope="col" className="py-1.5 pr-3 font-medium">Input</th>
              {columns.map((c) => (
                <th key={c} scope="col" className="py-1.5 pl-3 text-right font-medium">{c}</th>
              ))}
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {inputs.filter((i) => i < look.history.channelCount).map((input) => {
              const { a, b, numbers: n } = measureBetween(look, marks, input, kind);
              const cells = [Number.isNaN(a) ? 'no value' : numberText(a), Number.isNaN(b) ? 'no value' : numberText(b), Number.isNaN(b - a) ? '–' : signed(b - a), ...(n ? [n.min, n.max, n.mean, n.deviation, n.peakToPeak].map(numberText) : ['–', '–', '–', '–', '–'])].map((t) => t.replace('-', '−'));
              return (
                <tr key={input} className="border-t" style={{ borderColor: 'var(--nb-line)' }}>
                  <th scope="row" className="py-1.5 pr-3 font-semibold">
                    <span className="flex items-center gap-2">
                      <span aria-hidden="true" className="h-4 w-1 rounded-full" style={{ background: `var(${inputColor(input)})` }} />
                      {inputName(look.source, input).id}
                    </span>
                  </th>
                  {cells.map((c, i) => (
                    <td key={columns[i]} data-label={columns[i]} className="py-1.5 pl-3 text-right font-mono">{c}</td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

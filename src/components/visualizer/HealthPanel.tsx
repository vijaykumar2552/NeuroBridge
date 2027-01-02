import { useState } from 'react';
import { Check, CircleDashed, TriangleAlert } from 'lucide-react';
import { checkChannel, numbersOf } from '../../dsp/channelCheck';
import { inputName } from '../../dsp/signalView';
import { LIMITS, longestFlat } from '../../hardware/signalQuality';
import { useEngine, useEngineSnapshot } from '../../engine/react';
import { Fact, Segmented } from '../ui';
import { inputColor, numberText, unitText } from './canvasKit';
import { useSampled } from './Controls';
import { useSignalView } from './useSignalView';
import { drawing } from './WaveScope';

type Tone = 'ok' | 'warn' | 'wait';
const ICON = { ok: Check, warn: TriangleAlert, wait: CircleDashed };
const INK = { ok: 'var(--nb-ok)', warn: 'var(--nb-warn)', wait: 'var(--nb-muted)' };

/**
 * From the connection to the judgement, one step at a time, because each says something else: a board that sends
 * data may still send a signal nobody can use. All numbers come from the received samples, before any filter.
 */
export function HealthPanel() {
  const [view, state] = useSignalView();
  const s = useEngineSnapshot();
  const engine = useEngine();
  const [of, setOf] = useState<'raw' | 'filtered'>('raw');
  const mainsHz = view.standard.notchHz === 60 ? 60 : 50;

  const seen = useSampled(
    () => {
      const { history, filtered, source, endMs, fromMs, rate } = view.look();
      const from = Math.max(history.at(endMs - state.seconds * 1000), history.at(fromMs));
      const to = history.at(endMs + 1e-6);
      const rows = Array.from({ length: history.channelCount }, (_, input) => {
        const values = Float64Array.from({ length: to - from }, (_, i) => history.valueAt(input, from + i));
        const check = checkChannel(values, rate.hz, mainsHz, source.rails);
        // The checks always look at the received samples. Only the plain numbers can be those of the filtered ones.
        const numbers = of === 'raw' ? check?.numbers : check && numbersOf(Float64Array.from(values, (_, i) => filtered.valueAt(input, from + i)));
        return { input, check, numbers, flatMs: longestFlat(values) * history.periodMs };
      });
      let gaps = 0;
      let pauses = 0;
      for (let n = from + 1; n < to; n++) {
        gaps += history.missingBefore(n);
        if (history.isUnknownPauseBefore(n)) pauses += 1;
      }
      return { source, rows, gaps, pauses, missingUnknown: history.unknownPauses, measured: view.measured(), arrived: engine.history.end, total: history.end, missing: history.missing, invalid: history.invalid + history.rejected, drawn: drawing.perSecond };
    },
    500,
    `${s.source.kind}|${s.source.label}|${state.paused}|${state.backMs}|${state.seconds}|${mainsHz}|${of}`
  );

  // The connection is always that of this moment. Samples and findings are those of the picture, which may be stopped.
  const { source, rows, measured } = seen;
  const { kind } = s.source;
  const live = kind === 'LIVE';
  const none = kind === 'DISCONNECTED';
  const arriving = !none && !s.silent && seen.arrived > 0;
  const judged = rows.filter((r) => r.check);
  const faulty = judged.filter((r) => r.check!.findings.length > 0);
  const steps: Array<[string, Tone, string]> = [
    ['Source', none ? 'warn' : live ? 'ok' : 'wait', none ? 'Not connected' : live ? 'Device connected' : kind === 'SIMULATED' ? 'Simulator, no device' : 'Recording, no device'],
    ['Data', arriving ? 'ok' : 'warn', arriving ? (live ? 'Arriving from hardware' : kind === 'SIMULATED' ? 'Generated values' : 'Recorded values') : 'Nothing arrives'],
    ['Samples', seen.total === 0 ? 'wait' : seen.gaps + seen.pauses > 0 ? 'warn' : 'ok', seen.total === 0 ? '–' : seen.gaps > 0 ? `${seen.gaps} missing here` : seen.pauses > 0 ? 'Pause, loss not known' : 'Complete here'],
    ['Signal checked', judged.length > 0 ? 'ok' : 'wait', judged.length > 0 ? `${judged.length} of ${rows.length} inputs` : 'Needs half a second'],
    ['Findings', judged.length === 0 ? 'wait' : faulty.length > 0 ? 'warn' : 'ok', judged.length === 0 ? '–' : faulty.length > 0 ? `On ${faulty.map((r) => `CH${r.input + 1}`).join(', ')}` : 'None by these checks'],
  ];
  const unit = unitText(source.unit);
  const columns = ['Minimum', 'Maximum', 'Mean', 'RMS', 'Deviation', 'Peak to peak', 'At the limit', 'Longest flat'];

  return (
    <div className="@container space-y-5" data-testid="signal-health">
      <ol className="nb-checks" aria-label="From the connection to the judgement">
        {steps.map(([name, tone, text]) => {
          const Icon = ICON[tone];
          return (
            <li key={name} data-tone={tone}>
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" style={{ color: INK[tone] }} />
              <span>
                <span className="nb-muted block text-xs">{name}</span>
                <span className="block text-[0.8125rem] font-semibold">{text}</span>
              </span>
            </li>
          );
        })}
      </ol>

      <dl className="nb-readout">
        <Fact label="Sample rate, nominal">{source.kind === 'DISCONNECTED' ? '–' : `${source.sampleRateHz} Hz`}</Fact>
        <Fact label="Sample rate, measured">{!live ? 'no device' : measured ? `${measured.hz.toFixed(1)} ± ${Math.max(0.1, measured.errorHz).toFixed(1)} Hz` : 'measuring'}</Fact>
        <Fact label="Samples received">{seen.total.toLocaleString()}</Fact>
        <Fact label="Samples missing">{seen.missing.toLocaleString()}</Fact>
        <Fact label="Pauses, loss not known">{seen.missingUnknown.toLocaleString()}</Fact>
        <Fact label="Samples unusable">{seen.invalid.toLocaleString()}</Fact>
        <Fact label="Pictures drawn">{seen.drawn > 0 && !state.paused ? `${Math.round(seen.drawn)} per s` : '–'}</Fact>
      </dl>

      <Segmented label="Numbers of" value={of} onChange={setOf} options={[['raw', 'Received samples'], ['filtered', 'Filtered samples']]} />
      <table className="nb-table-blocks w-full text-left text-sm">
        <caption className="nb-muted mb-2 text-left text-[0.8125rem] leading-relaxed">
          {of === 'raw' ? 'Received' : 'Filtered'} samples of the {state.seconds} s on show, {of === 'raw' ? 'before any filter' : 'after the filters above'}, in {unit}
          {source.offset && of === 'raw' ? `. The middle of the converter is ${source.offset}` : ''}. {source.rails ? `At the limit means ${source.rails.min} or less, or ${source.rails.max} or more. ` : ''}The last two columns are always those of the received samples.
        </caption>
        <thead>
          <tr className="nb-muted text-xs">
            <th scope="col" className="py-2 pr-3 font-medium">Input</th>
            {columns.map((c) => (
              <th key={c} scope="col" className="py-2 pl-3 text-right font-medium">{c}</th>
            ))}
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {rows.map(({ input, check, numbers, flatMs }) => {
            const { id, role } = inputName(source, input);
            const n = numbers;
            const cells = n ? [n.min, n.max, n.mean, n.rms, n.deviation, n.peakToPeak].map(numberText) : columns.slice(1).map(() => '–');
            cells.push(!check ? '–' : check.clipped === null ? 'not known' : `${(check.clipped * 100).toFixed(1)} %`);
            cells.push(!check ? '–' : check.numbers.peakToPeak === 0 ? 'all of it' : `${flatMs.toFixed(0)} ms`);
            const alarms = [check?.clipped ? 'Clipped' : null, check && (check.numbers.peakToPeak === 0 || flatMs >= LIMITS.flatMs) ? 'Flat' : null].filter((a) => a !== null);
            return (
              <tr key={input} className="border-t" style={{ borderColor: 'var(--nb-line)' }}>
                <th scope="row" className="py-2.5 pr-3 font-semibold">
                  <span className="flex items-center gap-2">
                    <span aria-hidden="true" className="h-4 w-1 rounded-full" style={{ background: `var(${inputColor(input)})` }} />
                    {id}
                    {role && <span className="nb-muted font-normal">{role}</span>}
                    {alarms.map((a) => (
                      <span key={a} className="nb-alarm">
                        <TriangleAlert className="h-3 w-3" aria-hidden="true" />
                        {a}
                      </span>
                    ))}
                  </span>
                </th>
                {cells.map((c, i) => (
                  <td key={columns[i]} data-label={columns[i]} className="py-2.5 pl-3 text-right font-mono">{c}</td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>

      {faulty.length > 0 && (
        <ul className="space-y-1.5 text-sm" aria-label="Findings">
          {faulty.flatMap(({ input, check }) =>
            check!.findings.map((f) => (
              <li key={`${input}-${f.id}`} className="flex items-start gap-2">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" style={{ color: 'var(--nb-warn)' }} />
                <span>
                  <strong>CH{input + 1}:</strong> {f.text}
                </span>
              </li>
            ))
          )}
        </ul>
      )}
      <p className="nb-muted text-[0.8125rem] leading-relaxed">
        {source.kind === 'SIMULATED' ? 'These are generated values. They say nothing about a device or a person. ' : ''}
        No finding does not mean a good signal: the checks cannot tell whether electrodes are attached or sit in the right place.
      </p>
    </div>
  );
}

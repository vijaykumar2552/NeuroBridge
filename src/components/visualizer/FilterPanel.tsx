import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { BANDS, Band, DisplayFilter, delayMs, design, gainAt, settlingSeconds } from '../../dsp/displayFilter';
import { inputName } from '../../dsp/signalView';
import { useEngineSnapshot } from '../../engine/react';
import { Notice, Segmented, Switch } from '../ui';
import { useSampled } from './Controls';
import { useSignalView } from './useSignalView';

const BAND_NOTES: Record<Band, string> = {
  off: 'No band filter.',
  eog: 'For eye movements. Passes what is slower than 10 Hz.',
  ecg: 'Made for heart signals. NeuroBridge does not evaluate them.',
  eeg: 'Made for signals from the scalp. With electrodes beside the eyes it still shows eye movements, not brain activity.',
  emg: 'Made for muscle signals. It removes eye movements almost completely.',
};

/** The filters of the picture, for every input or for one. What runs is always written out. */
export function FilterPanel({ count }: { count: number }) {
  const [view, state] = useSignalView();
  const { source } = useEngineSnapshot();
  const [chosen, setChosen] = useState<'all' | number>('all');
  const target = chosen !== 'all' && chosen < count ? chosen : 'all';
  const f = view.filterOf(target === 'all' ? 0 : target);
  const mixed = target === 'all' && Array.from({ length: count }, (_, i) => JSON.stringify(view.filterOf(i))).some((x, _, list) => x !== list[0]);
  const rateHz = useSampled(() => view.look().rate.hz, 1000, `${source.label}|${state.paused}`);
  const change = (patch: Partial<DisplayFilter>) => view.setFilter(target, patch);
  const { stages, leftOut } = design(f, rateHz);
  const settling = settlingSeconds(f);
  const delay = stages.length > 0 && gainAt(stages, 2, rateHz) > 0.5 ? delayMs(stages, 2, rateHz) : null;

  return (
    <div className="@container space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm">
          Applies to
          <select className="nb-field !w-auto" value={target} onChange={(e) => setChosen(e.target.value === 'all' ? 'all' : Number(e.target.value))}>
            <option value="all">All inputs</option>
            {Array.from({ length: count }, (_, i) => (
              <option key={i} value={i}>
                {inputName(view.look().source, i).id}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="nb-btn nb-btn-small" disabled={!state.common && state.filters.length === 0} onClick={() => view.resetFilters()}>
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          Standard filters
        </button>
      </div>
      {mixed && <p className="nb-muted text-[0.8125rem]">The inputs have different filters. Shown are those of CH1; a change here applies to all.</p>}

      <Switch label="Filters on" checked={f.enabled} onChange={(enabled) => change({ enabled })} />

      <fieldset disabled={!f.enabled} className="grid gap-4 disabled:opacity-55 @3xl:grid-cols-[auto_auto_minmax(0,1fr)] @3xl:gap-x-8">
        <div>
          <p className="mb-1.5 text-sm font-medium">Resting level (high-pass)</p>
          <Segmented
            label="Resting level, high-pass"
            disabled={!f.enabled}
            value={String(f.highPassHz)}
            onChange={(v) => change({ highPassHz: Number(v) as DisplayFilter['highPassHz'] })}
            options={[['0', 'Off'], ['0.1', '0.1 Hz'], ['0.5', '0.5 Hz'], ['1', '1 Hz']]}
          />
          {f.highPassHz >= 0.5 && f.enabled && <p className="nb-muted mt-1.5 text-[0.8125rem]">A gaze that is held looks like a short pulse with this setting, because everything steady is removed.</p>}
        </div>
        <div>
          <p className="mb-1.5 text-sm font-medium">Mains hum (notch)</p>
          <Segmented
            label="Mains hum, notch"
            disabled={!f.enabled}
            value={String(f.notchHz)}
            onChange={(v) => change({ notchHz: Number(v) as DisplayFilter['notchHz'] })}
            options={[['0', 'Off'], ['50', '50 Hz'], ['60', '60 Hz']]}
          />
        </div>
        <div>
          <p className="mb-1.5 text-sm font-medium">Kind of signal</p>
          <Segmented
            label="Kind of signal"
            disabled={!f.enabled}
            value={f.band}
            onChange={(band) => change({ band })}
            options={[['off', 'None'], ...Object.entries(BANDS).map(([id, b]) => [id as Band, `${b.name} ${b.kind === 'low' ? '<' : '>'} ${b.hz} Hz`] as const)]}
          />
          <p className="nb-muted mt-1.5 text-[0.8125rem]">{BAND_NOTES[f.band]}</p>
        </div>
      </fieldset>

      <div className="nb-well p-3.5">
        <p className="mb-2 text-xs font-semibold">Running now, in this order, at {rateHz} samples per second</p>
        <ol data-testid="filter-stages" className="flex flex-wrap items-center gap-1.5 font-mono text-xs">
          <li className="nb-stage-chip">Received samples</li>
          {stages.map((s) => (
            <li key={s.name} className="nb-stage-chip" data-on="">
              {s.name}
            </li>
          ))}
          {stages.length === 0 && <li className="nb-stage-chip">No filter</li>}
        </ol>
        {settling > 0 && <p className="nb-muted mt-2 text-xs">After a start or a pause, the resting level needs about {settling.toFixed(settling < 3 ? 1 : 0)} s to settle.</p>}
      </div>
      {delay !== null && (
        <p data-testid="filter-delay" className="nb-muted text-[0.8125rem] leading-relaxed">
          The filtered line comes about {delay.toFixed(0)} ms later than the received one, measured for a movement of 2 Hz. Each step is a second-order filter that uses past samples only. Read exact times in “Raw”.
        </p>
      )}
      {leftOut.length > 0 && <Notice tone="warn">Not possible at this sample rate and therefore left out: {leftOut.join(', ')}.</Notice>}
      <p className="nb-muted text-[0.8125rem] leading-relaxed">
        These filters change only this picture and the frequency analysis. Eye control, calibration and recordings use the received samples and their own filters.
      </p>
    </div>
  );
}

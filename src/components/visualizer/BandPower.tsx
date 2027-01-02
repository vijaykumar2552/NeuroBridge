import { EEG_RANGES, RangeId } from '../../dsp/spectrum';
import { inputColor, numberText } from './canvasKit';
import { AnalysisState } from './useAnalysis';

/**
 * Power in the five ranges. The bars show the share as calculated ten times a second, the digits four times
 * less often. Pressing a bar marks its range in the spectrum.
 */
export function BandPower({ fast, slow, unit, input, chosen, onChoose }: {
  fast: AnalysisState | null;
  slow: AnalysisState | null;
  unit: string;
  input: number;
  chosen: RangeId | null;
  onChoose: (id: RangeId | null) => void;
}) {
  const result = slow?.result ?? null;
  return (
    <div className="space-y-4">
      <div role="group" aria-label="Power in five frequency ranges" className="nb-bands" style={{ '--own': `var(${inputColor(input)})` } as React.CSSProperties}>
        {EEG_RANGES.map((r, i) => {
          const band = result?.bands[i];
          const share = fast?.result?.bands[i].share ?? 0;
          const passed = result?.passed[i] ?? 1;
          return (
            <button key={r.id} type="button" className="nb-band" aria-pressed={chosen === r.id} data-band={r.id} onClick={() => onChoose(chosen === r.id ? null : r.id)}>
              <span className="nb-band-track" aria-hidden="true">
                <span style={{ transform: `scaleY(${share})` }} />
              </span>
              <span className="block font-mono text-base font-semibold tabular-nums" data-share={band?.share ?? ''}>
                {band?.share == null ? '–' : `${(band.share * 100).toFixed(1)} %`}
              </span>
              <span className="mt-1 block text-[0.8125rem] font-semibold">{r.name}</span>
              <span className="nb-muted block text-xs">
                {r.low}–{r.high} Hz
              </span>
              <span className="nb-muted block font-mono text-xs break-words tabular-nums" data-power={band?.power ?? ''}>
                {band?.power == null ? '–' : `${numberText(band.power)} ${unit}²`}
              </span>
              {passed < 0.5 && result && (
                <span className="block text-xs font-medium" style={{ color: 'var(--nb-warn)' }}>
                  filter keeps {passed < 0.01 ? '< 1' : Math.round(passed * 100)} %
                </span>
              )}
            </button>
          );
        })}
      </div>
      <p className="nb-muted text-[0.8125rem] leading-relaxed">
        Percentages are shares of the power from 0.5 to 45 Hz{result?.total != null ? `, together ${numberText(result.total)} ${unit}²` : ''}. The names come from EEG. In an eye signal they only name ranges of
        frequency and say nothing about the brain, concentration, relaxation or mood.
      </p>
    </div>
  );
}

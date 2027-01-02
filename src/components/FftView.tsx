import { useRef, useState } from 'react';
import { Activity, AudioWaveform, BarChart3, Filter, Flame, History, Ruler, Waves } from 'lucide-react';
import { EEG_RANGES, FFT_SIZES, FftSize, PEAK_THRESHOLD_DB, Peak, RangeId } from '../dsp/spectrum';
import { WINDOWS, WINDOW_IDS, WindowId, windowFacts } from '../dsp/windows';
import { inputName } from '../dsp/signalView';
import { useEngineSnapshot } from '../engine/react';
import type { ViewId } from '../types';
import { Card, EmptyState, Fact, Notice, PageHeader, Segmented, Trace } from './ui';
import { BandPower } from './visualizer/BandPower';
import { BetaCandle } from './visualizer/BetaCandle';
import { groundWord, numberText, unitText } from './visualizer/canvasKit';
import { FullScreenButton, Transport, useFullScreen, useInputCount } from './visualizer/Controls';
import { FilterPanel } from './visualizer/FilterPanel';
import { Formulas } from './visualizer/Formulas';
import { SourceWord } from './visualizer/SourceWord';
import { Spectrogram } from './visualizer/Spectrogram';
import { SpectrumPlot, SpectrumScale } from './visualizer/SpectrumPlot';
import { AnalysisOptions, useAnalysis } from './visualizer/useAnalysis';
import { useSignalView } from './visualizer/useSignalView';
import { WaveScope } from './visualizer/WaveScope';

/** Choices last as long as the page is open, like the rest of the view. */
let kept: { options: AnalysisOptions; scale: SpectrumScale; tab: 'bands' | 'candle'; hold: boolean } = { hold: false, options: { of: 'filtered', size: 'auto', averages: 4, window: 'hann', lowHz: 0, topHz: 60, thresholdDb: PEAK_THRESHOLD_DB }, scale: 'density', tab: 'bands' };

export function FftView({ theme, onNavigate }: { theme: string; onNavigate: (view: ViewId) => void }) {
  const [view, state] = useSignalView();
  const s = useEngineSnapshot();
  const count = useInputCount();
  const [chosen, setChosen] = useState(kept);
  const [range, setRange] = useState<RangeId | null>(null);
  const change = (patch: Partial<typeof kept>) => setChosen((c) => (kept = { ...c, ...patch }));
  const set = (patch: Partial<AnalysisOptions>) => change({ options: { ...chosen.options, ...patch } });
  const { options, scale, tab, hold } = chosen;
  const { source, rate } = view.look();
  const nyquist = rate.hz / 2;
  const topHz = Math.min(nyquist, options.topHz);
  // Another source may be slower than the one the range was chosen for.
  const lowHz = options.lowHz < topHz * 0.75 ? options.lowHz : 0;
  const { fast, slow, trend } = useAnalysis({ ...options, topHz, lowHz });
  const input = Math.min(state.channel, Math.max(0, count - 1));
  const { id, role } = inputName(source, input);
  const name = role ? `${id} · ${role}` : id;
  const unit = unitText(source.unit);
  const result = slow?.result ?? null;
  const spectrumBox = useRef<HTMLDivElement>(null);
  const spectrumScreen = useFullScreen(spectrumBox);
  const candleBox = useRef<HTMLDivElement>(null);
  const candleScreen = useFullScreen(candleBox);
  const simulated = source.kind === 'SIMULATED';
  const size = slow?.size ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="FFT Visualizer"
        description="How the power of one input is spread over the frequencies, calculated from the newest samples."
        actions={
          <button type="button" className="nb-btn" onClick={() => onNavigate('visualizer')}>
            <AudioWaveform className="h-4 w-4" aria-hidden="true" />
            Signal Visualizer
          </button>
        }
      />

      <Card className="space-y-5">
        <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
          {count > 0 && (
            <div>
              <p className="nb-muted mb-1.5 text-xs font-medium">Input</p>
              <Segmented label="Analysed input" value={String(input)} onChange={(v) => view.set({ channel: Number(v) })} options={Array.from({ length: count }, (_, i) => [String(i), inputName(source, i).id] as const)} />
            </div>
          )}
          <div>
            <p className="nb-muted mb-1.5 text-xs font-medium">Calculated from</p>
            <Segmented label="Calculated from" value={options.of} onChange={(of) => set({ of })} options={[['filtered', 'Filtered'], ['raw', 'Raw']]} />
          </div>
        </div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] items-end gap-x-4 gap-y-4">
          <Choice label="FFT size" value={String(options.size)} onChange={(v) => set({ size: v === 'auto' ? 'auto' : (Number(v) as FftSize) })} options={[['auto', 'Automatic (≥ 2 s)'], ...FFT_SIZES.map((n) => [String(n), `${n} samples, ${(n / rate.hz).toFixed(1)} s`] as [string, string])]} />
          <Choice label="Window" value={options.window} onChange={(v) => set({ window: v as WindowId })} options={WINDOW_IDS.map((id) => [id, WINDOWS[id].name] as [string, string])} />
          <Choice label="Averaged segments" value={String(options.averages)} onChange={(v) => set({ averages: Number(v) as AnalysisOptions['averages'] })} options={[['1', '1, fastest'], ['2', '2'], ['4', '4'], ['8', '8, calmest']]} />
          <Choice label="Frequencies from" value={String(lowHz)} onChange={(v) => set({ lowHz: Number(v) })} options={[0, 1, 5, 10, 20, 40].filter((f) => f < topHz * 0.75).map((f) => [String(f), `${f} Hz`] as [string, string])} />
          <Choice label="Frequencies up to" value={String(options.topHz)} onChange={(v) => set({ topHz: Number(v) })} options={[...[15, 30, 60, 100].filter((f) => f < nyquist).map((f) => [String(f), `${f} Hz`] as [string, string]), ['100000', `${nyquist} Hz, the highest possible`]]} />
          <Choice label="A peak is above noise by" value={String(options.thresholdDb)} onChange={(v) => set({ thresholdDb: Number(v) })} options={[6, 10, 15, 20, 30].map((d) => [String(d), `${d} dB`] as [string, string])} />
        </div>
        <p className="nb-muted text-[0.8125rem]">
          <strong className="font-semibold" style={{ color: 'var(--nb-ink)' }}>{WINDOWS[options.window].name} window.</strong> {WINDOWS[options.window].good}
        </p>
        <Transport />
        <Status slow={slow} name={name} />
      </Card>

      {count > 0 && (
        <dl className="nb-instrument" data-testid="fft-readings" aria-label="Main results">
          <Big label="Dominant frequency" value={result?.peak ? result.peak.frequencyHz.toFixed(2) : '–'} unit="Hz" note={result?.peak ? `± ${result.peak.withinHz.toFixed(2)} Hz` : result ? 'no peak above the threshold' : 'no result yet'} />
          <Big label="Its amplitude" value={result?.peak ? numberText(result.peak.amplitude) : '–'} unit={unit} note={`at most ${(windowFacts(options.window).worstLoss * 100).toFixed(1)} % too low`} />
          <Big label="Above the noise floor" value={result?.peak && Number.isFinite(result.peak.aboveDb) ? result.peak.aboveDb.toFixed(0) : '–'} unit="dB" note={`threshold ${options.thresholdDb} dB`} />
          <Big label="Resolution" value={size ? (rate.hz / size).toFixed(3) : '–'} unit="Hz" note={size ? `${rate.hz} Hz / ${size}` : ''} />
          <Big label="Highest frequency" value={String(nyquist)} unit="Hz" note="half the sample rate" />
        </dl>
      )}

      {count === 0 ? (
        <Card>
          <EmptyState icon={Waves} title={source.kind === 'DISCONNECTED' ? 'No source' : 'Waiting for the first samples'}>
            Without samples there is no spectrum. Connect a device, play a recording or choose the simulator under Device.
          </EmptyState>
        </Card>
      ) : (
        <>
          <Card title={options.of === 'raw' ? 'Raw waveform' : 'Filtered waveform'} icon={Activity} aside={<span className="flex flex-wrap items-center gap-2"><SourceWord /><span className="nb-kind" data-kind={options.of}>{options.of === 'raw' ? 'RAW' : 'FILTERED'}</span></span>}>
            <WaveScope kind={options.of} inputs={[input]} theme={theme} height={210} testId="fft-waveform" label={`${options.of === 'raw' ? 'Raw' : 'Filtered'} waveform of ${name}.${simulated ? ' Simulated values.' : ''}`} />
          </Card>

          <div className="grid items-stretch gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
            <div ref={spectrumBox} className={spectrumScreen.on ? 'nb-full' : 'flex'}>
              <Card className={spectrumScreen.on ? 'nb-full-card' : 'flex w-full flex-col'} title="Frequency spectrum" icon={Waves} aside={<FullScreenButton screen={spectrumScreen} name="Frequency spectrum" />}>
                <div className={`flex flex-1 flex-col gap-4 ${spectrumScreen.on ? 'min-h-0' : ''}`}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <Segmented label="Height of the lines" value={scale} onChange={(v) => change({ scale: v })} options={[['density', 'Power density'], ['amplitude', 'Amplitude']]} />
                    <Trace color="var(--nb-ink)" checked={hold} onChange={(v) => change({ hold: v })}>Hold highest</Trace>
                    <p className="nb-muted font-mono text-xs">{scale === 'amplitude' ? `vertical: ${unit}` : `vertical: dB, 0 dB = 1 ${unit}²/Hz`}</p>
                  </div>
                  <SpectrumPlot
                    result={fast?.result ?? null}
                    scale={scale}
                    lowHz={lowHz}
                    topHz={topHz}
                    thresholdDb={options.thresholdDb}
                    unit={unit}
                    input={input}
                    highlight={range}
                    theme={theme}
                    height={420}
                    fill={spectrumScreen.on}
                    hold={hold}
                    sameAs={JSON.stringify([source.kind, source.label, input, options, state.common, state.filters[input] ?? null, state.paused])}
                    source={source.kind}
                    word={groundWord(source)}
                    label={`Frequency spectrum of ${name}, ${lowHz} to ${topHz} hertz.${simulated ? ' Simulated values.' : ''}`}
                  />
                  {hold && <p className="nb-muted text-xs">Thin line: the highest value of every frequency since you switched this on or changed the source, the input or a choice above.</p>}
                  <p data-testid="spectrum-peak" className="text-sm" data-hz={result?.peak?.frequencyHz ?? ''}>
                    {result?.peak ? (
                      <>
                        <strong>
                          Highest peak{result.slowBelowHz ? ` above ${result.slowBelowHz.toFixed(1)} Hz` : ''}: {result.peak.frequencyHz.toFixed(2)} Hz
                        </strong> <span className="nb-muted">± {result.peak.withinHz.toFixed(2)} Hz, amplitude {numberText(result.peak.amplitude)} {unit}</span>
                      </>
                    ) : (
                      <span className="nb-muted">{!result ? 'No result yet.' : result.search.floor === null ? 'This range has too few lines to tell a peak from noise. Choose a wider range or a larger FFT.' : 'No single frequency stands out in this range.'}</span>
                    )}
                    {result?.slowBelowHz && <span className="nb-muted block">The strongest part of the signal is slower than {result.slowBelowHz.toFixed(1)} Hz.</span>}
                  </p>
                  {result && result.search.peaks.length > 1 && <PeakTable peaks={result.search.peaks} unit={unit} />}
                </div>
              </Card>
            </div>

            <div ref={candleBox} className={candleScreen.on ? 'nb-full' : 'flex'}>
              <Card
                className={candleScreen.on ? 'nb-full-card' : 'w-full'}
                title={tab === 'bands' ? 'Band power' : 'Beta Candle'}
                icon={tab === 'bands' ? BarChart3 : Flame}
                aside={<FullScreenButton screen={candleScreen} name={tab === 'bands' ? 'Band power' : 'Beta Candle'} />}
              >
                <div className="space-y-5">
                  <Segmented label="Shown as" value={tab} onChange={(v) => change({ tab: v })} options={[['bands', 'Band power'], ['candle', 'Beta Candle']]} />
                  {tab === 'bands' ? (
                    <BandPower fast={fast} slow={slow} unit={unit} input={input} chosen={range} onChoose={setRange} />
                  ) : (
                    <BetaCandle fast={fast} slow={slow} trend={trend} input={input} name={`${name}, ${options.of === 'raw' ? 'raw' : 'filtered'} signal`} large={candleScreen.on} />
                  )}
                  {options.of === 'filtered' && (result?.passed[3] ?? 1) < 0.5 && (
                    <Notice>
                      The filters of this input weaken the range from {EEG_RANGES[3].low} to {EEG_RANGES[3].high} Hz. Choose “Raw” above to see the input as it arrived.
                    </Notice>
                  )}
                </div>
              </Card>
            </div>
          </div>
          <Card title="Frequencies over time" icon={History} aside={<span className="flex flex-wrap items-center gap-3"><span className="nb-muted text-xs">last 60 s</span><SourceWord /></span>}>
            <Spectrogram options={{ ...options, topHz, lowHz }} input={input} theme={theme} unit={unit} label={`Frequencies of ${name} during the last minute, ${lowHz} to ${topHz} hertz.${simulated ? ' Simulated values.' : ''}`} />
          </Card>
        </>
      )}

      <Card title="How it is calculated" icon={Ruler}>
        <dl className="nb-readout lg:grid-cols-4" data-testid="fft-facts">
          <Fact label={`Sample rate, ${rate.from}`}>{rate.hz} Hz</Fact>
          <Fact label="FFT size">{size || '–'}</Fact>
          <Fact label="Length of a segment">{size ? `${(size / rate.hz).toFixed(2)} s` : '–'}</Fact>
          <Fact label="Frequency resolution">{size ? `${(rate.hz / size).toFixed(3)} Hz` : '–'}</Fact>
          <Fact label="Highest frequency">{nyquist} Hz</Fact>
          <Fact label="Segments averaged">{result ? `${result.spectrum.segments} of ${options.averages}` : '–'}</Fact>
          <Fact label="Signal used">{result ? `${result.usedSeconds.toFixed(1)} s` : '–'}</Fact>
          <Fact label="Window">{WINDOWS[options.window].name}</Fact>
        </dl>
        <p className="nb-muted mt-4 text-[0.8125rem] leading-relaxed">
          The resolution is the sample rate divided by the FFT size. Each segment overlaps half of the next, its straight trend is removed, and nothing is filled up with zeros. A segment never lies across missing samples.
          {rate.from === 'measured'
            ? ` The board runs clearly off its nominal ${source.sampleRateHz} Hz, so the measured rate is used.`
            : source.kind === 'LIVE'
              ? ' The nominal rate is used as long as the measured one agrees with it within one percent.'
              : ''}
        </p>
        {slow && count > 0 && (
          <div className="mt-5">
            <Formulas slow={slow} options={options} unit={unit} />
          </div>
        )}
      </Card>
      <Card title="Filters of the picture" icon={Filter}>
        <FilterPanel count={Math.max(1, count)} />
      </Card>
      {s.source.kind === 'SIMULATED' && simulated && <p className="nb-muted text-[0.8125rem]">The source is the built-in simulator. These are generated values, not measurements of a person.</p>}
    </div>
  );
}

/** One reading of an instrument: name, digits with unit, and what the digits rest on. */
function Big({ label, value, unit, note }: { label: string; value: string; unit: string; note: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        <span className="nb-digits">
          {value} <small>{unit}</small>
        </span>
        <span className="nb-digits-note">{note}</span>
      </dd>
    </div>
  );
}

function PeakTable({ peaks, unit }: { peaks: Peak[]; unit: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[0.8125rem]" data-testid="fft-peaks">
        <caption className="nb-muted mb-1 text-left text-xs">Everything that stands out, strongest first. The numbers are those in the picture.</caption>
        <thead>
          <tr className="nb-muted text-xs">
            <th scope="col" className="py-1.5 pr-3 font-medium">Peak</th>
            <th scope="col" className="py-1.5 pl-3 text-right font-medium">Frequency</th>
            <th scope="col" className="py-1.5 pl-3 text-right font-medium">Amplitude</th>
            <th scope="col" className="py-1.5 pl-3 text-right font-medium">Above noise</th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {peaks.map((p, i) => (
            <tr key={i} className="border-t" style={{ borderColor: 'var(--nb-line)' }}>
              <th scope="row" className="py-1.5 pr-3 font-semibold">{i + 1}</th>
              <td className="py-1.5 pl-3 text-right font-mono">{p.frequencyHz.toFixed(2)} Hz</td>
              <td className="py-1.5 pl-3 text-right font-mono">{numberText(p.amplitude)} {unit}</td>
              <td className="py-1.5 pl-3 text-right font-mono">{Number.isFinite(p.aboveDb) ? `${p.aboveDb.toFixed(0)} dB` : 'no noise'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Choice({ label, value, options, onChange }: { label: string; value: string; options: ReadonlyArray<readonly [string, string]>; onChange: (v: string) => void }) {
  return (
    <label className="text-xs font-medium">
      <span className="nb-muted mb-1.5 block">{label}</span>
      <select className="nb-field min-h-12 text-sm" value={options.some(([v]) => v === value) ? value : options[options.length - 1][0]} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

function Status({ slow, name }: { slow: ReturnType<typeof useAnalysis>['slow']; name: string }) {
  if (!slow) return null;
  const { status, have, size } = slow;
  if (status === 'none') return <Notice tone="warn">There is no source, so there is nothing to calculate.</Notice>;
  if (status === 'silent') return <Notice tone="warn">The device sends no data. {slow.result ? 'The result below is from its last samples.' : ''}</Notice>;
  if (status === 'collecting')
    return (
      <div data-testid="fft-status" data-status={status}>
        <p className="mb-2 text-sm">
          Collecting samples in a row for the first result: <span className="font-mono tabular-nums">{have} of {size}</span>
        </p>
        <div className="h-1.5 overflow-hidden rounded-full" style={{ background: 'var(--nb-control-line)' }}>
          <div className="h-full origin-left rounded-full transition-transform" style={{ background: 'var(--nb-accent)', transform: `scaleX(${size ? have / size : 0})` }} />
        </div>
      </div>
    );
  return (
    <p className="nb-muted text-[0.8125rem]" data-testid="fft-status" data-status={status}>
      {status === 'paused' ? `Result for the stopped picture of ${name}.` : `Calculating ${name} ten times a second.`}
      {slow.settling ? ' The high-pass filter is still settling, so the lowest frequencies may read too high.' : ''}
    </p>
  );
}

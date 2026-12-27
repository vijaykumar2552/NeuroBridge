import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileSpreadsheet,
  ChevronDown,
  RotateCcw,
  SlidersHorizontal,
  Upload,
} from 'lucide-react';
import { PageHeader, Range, useMedia } from './ui';
import { LabChartViewMode, LabWaveformCanvas } from './LabWaveformCanvas';
import {
  BaselineMethod,
  DEFAULT_PROCESSING_PARAMS,
  EXPLORATORY_PRESETS,
  LabDataset,
  ProcessingParams,
  parseEogCsv,
  processEogDataset,
  serializeAnalysisJson,
  serializeProcessedCsv,
} from '../utils/eogSignalProcessing';
import { exportDatasetAsRawCsv, getLabSampleDatasets } from '../data/eogLabSamples';

interface SignalLabViewProps {
  theme: 'light' | 'dark';
}

function triggerDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function SignalLabView({ theme }: SignalLabViewProps) {
  const sampleDatasets = useMemo(() => getLabSampleDatasets(), []);
  const [datasets, setDatasets] = useState<LabDataset[]>(sampleDatasets);
  const [selectedId, setSelectedId] = useState<string>(sampleDatasets[1].id); // Severe drift + 50 Hz showcases filtering cleanly
  const [params, setParams] = useState<ProcessingParams>(() => ({
    ...DEFAULT_PROCESSING_PARAMS,
    ...(EXPLORATORY_PRESETS.find((p) => p.id === 'drift_and_50hz')?.params ?? {}),
  }));
  const [activePresetId, setActivePresetId] = useState<string>('drift_and_50hz');
  const [importError, setImportError] = useState<string | null>(null);
  const [exportNote, setExportNote] = useState<string | null>(null);

  // Below the chart's own column the filters are folded, so the chart is seen first.
  const wide = useMedia('(min-width: 1280px)');
  const [railOpen, setRailOpen] = useState(false);
  const [viewMode, setViewMode] = useState<LabChartViewMode>('split');
  const [amplitudeUv, setAmplitudeUv] = useState<number>(300);
  const [zoomSpan, setZoomSpan] = useState<'full' | 'first_half' | 'second_half' | 'mid_window'>(
    'full'
  );
  const [showHorizontal, setShowHorizontal] = useState(true);
  const [showVertical, setShowVertical] = useState(true);
  const [showRaw, setShowRaw] = useState(true);
  const [showBaseline, setShowBaseline] = useState(true);
  const [showFiltered, setShowFiltered] = useState(true);
  const [showEvents, setShowEvents] = useState(true);
  const [showArtifacts, setShowArtifacts] = useState(true);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeDataset = useMemo(
    () => datasets.find((d) => d.id === selectedId) ?? datasets[0],
    [datasets, selectedId]
  );

  const result = useMemo(
    () => processEogDataset(activeDataset, params),
    [activeDataset, params]
  );

  const totalDurationMs = result.timeMs[result.timeMs.length - 1] ?? 1000;
  const { startMs, endMs } = useMemo(() => {
    if (zoomSpan === 'first_half') return { startMs: 0, endMs: totalDurationMs * 0.5 };
    if (zoomSpan === 'second_half') return { startMs: totalDurationMs * 0.5, endMs: totalDurationMs };
    if (zoomSpan === 'mid_window') {
      return { startMs: totalDurationMs * 0.25, endMs: totalDurationMs * 0.75 };
    }
    return { startMs: 0, endMs: totalDurationMs };
  }, [zoomSpan, totalDurationMs]);

  const updateParam = <K extends keyof ProcessingParams>(key: K, value: ProcessingParams[K]) => {
    setActivePresetId('custom');
    setParams((prev) => ({ ...prev, [key]: value }));
  };

  const applyPreset = (presetId: string) => {
    const preset = EXPLORATORY_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setActivePresetId(presetId);
    setParams((prev) => ({ ...prev, ...preset.params }));
  };

  const handleImportCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError(null);
    try {
      const text = await file.text();
      const parsed = parseEogCsv(text, file.name);
      setDatasets((prev) => [parsed, ...prev.filter((d) => d.id !== parsed.id)]);
      setSelectedId(parsed.id);
      setZoomSpan('full');
      setExportNote(`Imported ${parsed.samples.length} samples from "${file.name}" (~${parsed.sampleRateHz} Hz).`);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Unable to parse CSV file.');
    }
  };

  const handleExportProcessedCsv = () => {
    const csv = serializeProcessedCsv(activeDataset, result);
    const safeName = activeDataset.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
    triggerDownload(csv, `neurobridge-lab-processed-${safeName}.csv`, 'text/csv;charset=utf-8');
    setExportNote('Exported processed signals CSV (raw, baseline, filtered, derivatives, artifact flags).');
  };

  const handleExportAnalysisJson = () => {
    const json = serializeAnalysisJson(activeDataset, result);
    const safeName = activeDataset.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
    triggerDownload(json, `neurobridge-lab-analysis-${safeName}.json`, 'application/json');
    setExportNote('Exported analysis results JSON with experimental parameters and metrics.');
  };

  const handleDownloadSampleCsv = () => {
    const csv = exportDatasetAsRawCsv(activeDataset);
    const safeName = activeDataset.id.replace(/[^a-z0-9-]+/g, '-');
    triggerDownload(csv, `neurobridge-raw-${safeName}.csv`, 'text/csv;charset=utf-8');
    setExportNote('Downloaded raw sample CSV for inspection or round-trip re-import.');
  };

  const qualityTone =
    result.quality.tier === 'High Artifact'
      ? 'text-[var(--nb-bad)]'
      : result.quality.tier === 'Moderate Noise'
      ? 'text-[var(--nb-warn)]'
      : 'text-[var(--nb-accent-ink)]';

  const sourceTagTone =
    activeDataset.source === 'IMPORTED_CSV'
      ? 'border-[var(--nb-channel-v)] bg-[var(--nb-surface)] text-[var(--nb-channel-v)]'
      : 'border-[var(--nb-warn)] bg-[var(--nb-warn-soft)] text-[var(--nb-warn)]';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Processing Lab"
        description="Compare filters on example data or your own recording. Everything here is experimental, works offline and never affects eye control. Not for clinical use."
        actions={
          <>
          <button
            type="button"
            onClick={handleExportProcessedCsv}
            className="nb-btn nb-btn-small nb-btn-primary whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export Processed CSV
          </button>
          <button
            type="button"
            onClick={handleExportAnalysisJson}
            className="nb-btn nb-btn-small whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON Report
          </button>
                  </>
        }
      />

      {/* Data Source & CSV Import Bar */}
      <section
        aria-label="Dataset selection and CSV import"
        className="nb-card p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 flex-1 basis-80 flex-wrap items-center gap-3">
            <label
              htmlFor="lab-dataset-select"
              className="text-xs font-semibold text-[var(--nb-muted)] whitespace-nowrap"
            >
              Active Signal Dataset
            </label>
            <select
              id="lab-dataset-select"
              value={activeDataset.id}
              onChange={(e) => {
                setSelectedId(e.target.value);
                setZoomSpan('full');
                setImportError(null);
              }}
              className="nb-field !w-auto min-w-0 max-w-full !text-[0.8125rem] font-medium"
            >
              {datasets.map((d) => (
                <option key={d.id} value={d.id}>
                  [{d.source === 'SIMULATED' ? 'SIMULATED' : 'IMPORTED CSV'}] {d.name}
                </option>
              ))}
            </select>
            <span
              className={`inline-flex items-center rounded-md border px-2 py-1 font-mono text-xs font-semibold whitespace-nowrap ${sourceTagTone}`}
            >
              {activeDataset.source === 'SIMULATED' ? 'SIMULATED DATA' : 'IMPORTED CSV DATA'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleImportCsv}
              className="sr-only"
              aria-label="Import EOG CSV file"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="nb-btn nb-btn-small whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" />
              Import CSV
            </button>
            <button
              type="button"
              onClick={handleDownloadSampleCsv}
              className="nb-btn nb-btn-small whitespace-nowrap"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Download Raw CSV
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[var(--nb-muted)]">
          <span>{activeDataset.description}</span>
          <span className="font-mono tabular-nums">
            {activeDataset.sampleRateHz} Hz · {activeDataset.samples.length} samples ·{' '}
            {(totalDurationMs / 1000).toFixed(1)} s
          </span>
        </div>

        {importError && (
          <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-[var(--nb-bad)]">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            {importError}
          </p>
        )}
        {activeDataset.importedWarnings && (
          <ul className="mt-3 space-y-1" aria-label="Import warnings">
            {activeDataset.importedWarnings.map((w) => (
              <li key={w} className="flex items-start gap-1.5 text-xs font-medium text-[var(--nb-warn)]">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {w}
              </li>
            ))}
          </ul>
        )}
        {exportNote && !importError && (
          <p className="mt-2 text-xs text-[var(--nb-accent-ink)]">{exportNote}</p>
        )}
      </section>

      {/* Main Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Experimental Parameters Rail */}
        <section
          aria-label="Experimental signal processing parameters"
          className="xl:col-span-3 min-w-0 nb-card p-4 sm:p-5"
        >
          {!wide && (
            <button
              type="button"
              aria-expanded={railOpen}
              aria-controls="lab-parameters"
              onClick={() => setRailOpen((v) => !v)}
              className="flex min-h-11 w-full items-center gap-3 text-left text-sm font-semibold"
            >
              <SlidersHorizontal className="h-[18px] w-[18px] text-[var(--nb-accent-ink)]" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                Filter settings
                <span className="block text-xs font-normal text-[var(--nb-muted)]">
                  {EXPLORATORY_PRESETS.find((p) => p.id === activePresetId)?.label ?? 'Own values'}
                </span>
              </span>
              <ChevronDown className={`h-5 w-5 text-[var(--nb-muted)] transition-transform duration-200 ${railOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
            </button>
          )}
          <div id="lab-parameters" hidden={!wide && !railOpen} className="space-y-5 max-xl:pt-4 md:max-xl:columns-2 md:max-xl:gap-8 [&>div]:break-inside-avoid">
          {/* Exploratory Presets */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold text-[var(--nb-muted)]">
                Exploratory Presets
              </p>
              <button
                type="button"
                onClick={() => applyPreset('raw_passthrough')}
                className="inline-flex min-h-[var(--nb-target)] min-w-[var(--nb-target)] items-center justify-end gap-1 px-1 text-xs font-medium"
              >
                <RotateCcw className="h-3 w-3" />
                Raw
              </button>
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {EXPLORATORY_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset.id)}
                  title={preset.note}
                  className={`min-h-[var(--nb-target)] rounded-lg px-3 py-1.5 text-left text-xs font-medium transition-colors border ${
                    activePresetId === preset.id
                      ? 'border-[var(--nb-accent)] bg-[var(--nb-accent-soft)] text-[var(--nb-accent-ink)] font-semibold'
                      : 'border-[var(--nb-line)] bg-[var(--nb-sunken)] text-[var(--nb-ink)]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs leading-snug text-[var(--nb-muted)]">
              Non-universal examples for comparison only — inspect trade-offs on your waveform.
            </p>
          </div>

          {/* Baseline Estimation */}
          <div className="border-t border-[var(--nb-line)] pt-4 space-y-2.5 text-xs">
            <p className="font-semibold text-[var(--nb-muted)]">
              Baseline Estimation
            </p>
            <select
              aria-label="Experimental baseline estimation method"
              value={params.baselineMethod}
              onChange={(e) => updateParam('baselineMethod', e.target.value as BaselineMethod)}
              className="nb-field !text-[0.8125rem]"
            >
              <option value="none">None (Disabled)</option>
              <option value="moving_average">Moving Average</option>
              <option value="median">Sliding Median</option>
              <option value="exponential">Bidirectional EMA</option>
            </select>

            <div>
              <div className="flex justify-between mb-1">
                <label htmlFor="lab-base-win" className="text-[var(--nb-ink)]">
                  Window
                </label>
                <span className="font-mono tabular-nums text-[var(--nb-muted)]">
                  {params.baselineWindowMs} ms
                </span>
              </div>
              <Range
                id="lab-base-win"
                min={300}
                max={3200}
                step={100}
                disabled={params.baselineMethod === 'none'}
                value={params.baselineWindowMs}
                onChange={(e) => updateParam('baselineWindowMs', Number(e.target.value))}
                
              />
            </div>

            <label className="nb-check text-[var(--nb-ink)] cursor-pointer">
              <input
                type="checkbox"
                checked={params.subtractBaseline}
                disabled={params.baselineMethod === 'none'}
                onChange={(e) => updateParam('subtractBaseline', e.target.checked)}
                className="accent-[var(--nb-accent)]"
              />
              Subtract estimated baseline
            </label>
          </div>

          {/* Filtering Controls */}
          <div className="border-t border-[var(--nb-line)] pt-4 space-y-3 text-xs">
            <p className="font-semibold text-[var(--nb-muted)]">
              Filter Stages
            </p>

            {/* High-Pass */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="nb-check text-[var(--nb-ink)] font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={params.highPassEnabled}
                    onChange={(e) => updateParam('highPassEnabled', e.target.checked)}
                    className="accent-[var(--nb-accent)]"
                  />
                  High-Pass
                </label>
                <span className="font-mono tabular-nums text-[var(--nb-muted)]">
                  {params.highPassCutoffHz.toFixed(2)} Hz
                </span>
              </div>
              <Range
                aria-label="Experimental high-pass cutoff Hz"
                min={0.05}
                max={1.5}
                step={0.05}
                disabled={!params.highPassEnabled}
                value={params.highPassCutoffHz}
                onChange={(e) => updateParam('highPassCutoffHz', Number(e.target.value))}
                
              />
            </div>

            {/* Low-Pass */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="nb-check text-[var(--nb-ink)] font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={params.lowPassEnabled}
                    onChange={(e) => updateParam('lowPassEnabled', e.target.checked)}
                    className="accent-[var(--nb-accent)]"
                  />
                  Low-Pass
                </label>
                <span className="font-mono tabular-nums text-[var(--nb-muted)]">
                  {params.lowPassCutoffHz.toFixed(1)} Hz
                </span>
              </div>
              <Range
                aria-label="Experimental low-pass cutoff Hz"
                min={3}
                max={40}
                step={1}
                disabled={!params.lowPassEnabled}
                value={params.lowPassCutoffHz}
                onChange={(e) => updateParam('lowPassCutoffHz', Number(e.target.value))}
                
              />
            </div>

            {/* Notch */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="nb-check text-[var(--nb-ink)] font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={params.notchEnabled}
                    onChange={(e) => updateParam('notchEnabled', e.target.checked)}
                    className="accent-[var(--nb-accent)]"
                  />
                  Notch
                </label>
                <div className="inline-flex rounded border border-[var(--nb-line)] overflow-hidden font-mono text-xs">
                  <button
                    type="button"
                    onClick={() => updateParam('notchFreqHz', 50)}
                    aria-pressed={params.notchFreqHz === 50}
                    className={`min-h-[var(--nb-target)] min-w-[var(--nb-target)] px-2 ${
                      params.notchFreqHz === 50
                        ? 'bg-[var(--nb-accent)] text-[var(--nb-on-accent)]'
                        : 'bg-[var(--nb-sunken)] text-[var(--nb-muted)]'
                    }`}
                  >
                    50 Hz
                  </button>
                  <button
                    type="button"
                    onClick={() => updateParam('notchFreqHz', 60)}
                    aria-pressed={params.notchFreqHz === 60}
                    className={`min-h-[var(--nb-target)] min-w-[var(--nb-target)] px-2 ${
                      params.notchFreqHz === 60
                        ? 'bg-[var(--nb-accent)] text-[var(--nb-on-accent)]'
                        : 'bg-[var(--nb-sunken)] text-[var(--nb-muted)]'
                    }`}
                  >
                    60 Hz
                  </button>
                </div>
              </div>
              <div className="flex justify-between text-xs text-[var(--nb-muted)]">
                <span>Notch Q</span>
                <span className="font-mono tabular-nums">Q = {params.notchQ}</span>
              </div>
              <Range
                aria-label="Experimental notch Q factor"
                min={8}
                max={40}
                step={2}
                disabled={!params.notchEnabled}
                value={params.notchQ}
                onChange={(e) => updateParam('notchQ', Number(e.target.value))}
                
              />
            </div>

            <label className="nb-check text-[var(--nb-ink)] cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={params.zeroPhase}
                onChange={(e) => updateParam('zeroPhase', e.target.checked)}
                className="accent-[var(--nb-accent)]"
              />
              Zero-phase pass (filtfilt)
            </label>
          </div>

          {/* Experimental Event & Artifact Thresholds */}
          <div className="border-t border-[var(--nb-line)] pt-4 space-y-2.5 text-xs">
            <p className="font-semibold text-[var(--nb-muted)]">
              Detection Thresholds
            </p>
            <div>
              <div className="flex justify-between mb-1">
                <label htmlFor="lab-ev-thresh" className="text-[var(--nb-ink)]">
                  Amplitude
                </label>
                <span className="font-mono tabular-nums text-[var(--nb-muted)]">
                  ±{params.eventThresholdUv} μV
                </span>
              </div>
              <Range
                id="lab-ev-thresh"
                min={35}
                max={240}
                step={5}
                value={params.eventThresholdUv}
                onChange={(e) => updateParam('eventThresholdUv', Number(e.target.value))}
                
              />
            </div>
            <div>
              <div className="flex justify-between mb-1">
                <label htmlFor="lab-deriv-thresh" className="text-[var(--nb-ink)]">
                  Min Slope d/dt
                </label>
                <span className="font-mono tabular-nums text-[var(--nb-muted)]">
                  {params.derivativeThresholdUvPerSec} μV/s
                </span>
              </div>
              <Range
                id="lab-deriv-thresh"
                min={0}
                max={1200}
                step={20}
                value={params.derivativeThresholdUvPerSec}
                onChange={(e) => updateParam('derivativeThresholdUvPerSec', Number(e.target.value))}
                
              />
            </div>
            <div>
              <div className="flex justify-between mb-1">
                <label htmlFor="lab-min-dur" className="text-[var(--nb-ink)]">
                  Min Duration
                </label>
                <span className="font-mono tabular-nums text-[var(--nb-muted)]">
                  {params.minEventDurationMs} ms
                </span>
              </div>
              <Range
                id="lab-min-dur"
                min={30}
                max={400}
                step={10}
                value={params.minEventDurationMs}
                onChange={(e) => updateParam('minEventDurationMs', Number(e.target.value))}
                
              />
            </div>
            <div>
              <div className="flex justify-between mb-1">
                <label htmlFor="lab-art-limit" className="text-[var(--nb-ink)]">
                  Artifact RMS Limit
                </label>
                <span className="font-mono tabular-nums text-[var(--nb-muted)]">
                  {params.artifactRmsLimitUv} μV
                </span>
              </div>
              <Range
                id="lab-art-limit"
                min={8}
                max={60}
                step={2}
                value={params.artifactRmsLimitUv}
                onChange={(e) => updateParam('artifactRmsLimitUv', Number(e.target.value))}
                
              />
            </div>
          </div>
          </div>
        </section>

        {/* Right Stage: Comparison Canvas + Metrics + Tables */}
        <section className="xl:col-span-9 min-w-0 space-y-5">
          <div className="nb-card p-3 sm:p-6">
            {/* View Mode & Trace Toggles */}
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between pb-4 mb-4 border-b border-[var(--nb-line)]">
              <div className="inline-flex max-w-full flex-wrap gap-1 rounded-lg bg-[var(--nb-sunken)] p-1 self-start max-sm:flex max-sm:self-stretch">
                {(
                  [
                    ['split', 'Before / After Split'],
                    ['overlay', 'Overlay'],
                    ['derivative', 'Derivative (d/dt)'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setViewMode(id)}
                    aria-pressed={viewMode === id}
                    className={`min-h-[var(--nb-target)] rounded-md px-3 py-1 max-sm:flex-auto text-xs font-semibold transition-colors whitespace-nowrap ${
                      viewMode === id
                        ? 'bg-[var(--nb-surface)] text-[var(--nb-accent-ink)] ring-1 ring-[var(--nb-accent)]'
                        : 'text-[var(--nb-muted)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Time window zoom"
                  value={zoomSpan}
                  onChange={(e) =>
                    setZoomSpan(
                      e.target.value as 'full' | 'first_half' | 'second_half' | 'mid_window'
                    )
                  }
                  className="nb-field !w-auto !text-[0.8125rem]"
                >
                  <option value="full">Full Record</option>
                  <option value="first_half">First Half</option>
                  <option value="mid_window">Middle 50%</option>
                  <option value="second_half">Second Half</option>
                </select>
                {viewMode !== 'derivative' && (
                  <select
                    aria-label="Vertical amplitude scale"
                    value={amplitudeUv}
                    onChange={(e) => setAmplitudeUv(Number(e.target.value))}
                    className="nb-field !w-auto !text-[0.8125rem]"
                  >
                    <option value={150}>±150 μV</option>
                    <option value={300}>±300 μV</option>
                    <option value={500}>±500 μV</option>
                  </select>
                )}
              </div>
            </div>

            {/* Trace Visibility Strip */}
            <div className="flex flex-wrap items-center gap-x-4 mb-3 text-xs max-sm:grid max-sm:grid-cols-2">
              <label className="nb-check text-[var(--nb-ink)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={showHorizontal}
                  onChange={(e) => setShowHorizontal(e.target.checked)}
                  className="accent-[var(--nb-accent)]"
                />
                H-EOG
              </label>
              <label className="nb-check text-[var(--nb-ink)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={showVertical}
                  onChange={(e) => setShowVertical(e.target.checked)}
                  className="accent-[var(--nb-accent)]"
                />
                V-EOG
              </label>
              {viewMode !== 'derivative' && (
                <>
                  <label className="nb-check text-[var(--nb-muted)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showRaw}
                      onChange={(e) => setShowRaw(e.target.checked)}
                      className="accent-[var(--nb-accent)]"
                    />
                    Raw (Dashed)
                  </label>
                  <label className="nb-check text-[var(--nb-warn)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showBaseline}
                      onChange={(e) => setShowBaseline(e.target.checked)}
                      className="accent-[var(--nb-accent)]"
                    />
                    Baseline (Amber)
                  </label>
                  <label className="nb-check text-[var(--nb-accent-ink)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showFiltered}
                      onChange={(e) => setShowFiltered(e.target.checked)}
                      className="accent-[var(--nb-accent)]"
                    />
                    Filtered (Solid)
                  </label>
                </>
              )}
              <label className="nb-check text-[var(--nb-ink)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={showEvents}
                  onChange={(e) => setShowEvents(e.target.checked)}
                  className="accent-[var(--nb-accent)]"
                />
                Events ({result.detectedEvents.length})
              </label>
              <label className="nb-check text-[var(--nb-bad)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={showArtifacts}
                  onChange={(e) => setShowArtifacts(e.target.checked)}
                  className="accent-[var(--nb-accent)]"
                />
                Artifacts ({result.artifactSegments.length})
              </label>
            </div>

            <LabWaveformCanvas
              result={result}
              dataSource={activeDataset.source}
              theme={theme}
              viewMode={viewMode}
              startMs={startMs}
              endMs={endMs}
              showHorizontal={showHorizontal}
              showVertical={showVertical}
              showRaw={showRaw}
              showBaseline={showBaseline}
              showFiltered={showFiltered}
              showEvents={showEvents}
              showArtifacts={showArtifacts}
              amplitudeUv={amplitudeUv}
              height={viewMode === 'split' ? 420 : 340}
            />

            {/* Experimental Quality Summary Bar */}
            <div className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-[var(--nb-line)]">
              <div>
                <p className="text-xs font-medium text-[var(--nb-muted)]">
                  Quality Indicator
                </p>
                <p className={`mt-1 text-sm font-semibold ${qualityTone}`}>
                  {result.quality.tier}
                </p>
                <p className="mt-0.5 font-mono text-xs tabular-nums text-[var(--nb-muted)]">
                  Artifact {result.quality.artifactRatioPct}%
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-[var(--nb-muted)]">
                  Drift Reduction (Est.)
                </p>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[var(--nb-ink)]">
                  {result.quality.driftReductionPct > 0 ? '+' : ''}
                  {result.quality.driftReductionPct}%
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-[var(--nb-muted)]">
                  Diff-Noise Reduction (Est.)
                </p>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[var(--nb-ink)]">
                  {result.quality.noiseReductionPct > 0 ? '+' : ''}
                  {result.quality.noiseReductionPct}%
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-[var(--nb-muted)]">
                  Detected Candidates
                </p>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[var(--nb-accent-ink)]">
                  {result.detectedEvents.length}
                </p>
              </div>
            </div>

            {result.processingNotes.length > 0 && (
              <div className="mt-3 rounded-lg border border-[var(--nb-warn)] bg-[var(--nb-warn-soft)] px-3.5 py-2.5 text-xs text-[var(--nb-warn)] space-y-1">
                {result.processingNotes.map((note, idx) => (
                  <p key={idx}>{note}</p>
                ))}
              </div>
            )}
          </div>

          {/* Before vs After Amplitude & Derivative Metrics Table */}
          <div className="nb-card p-4 sm:p-5">
            <h3 className="text-sm font-semibold text-[var(--nb-ink)] mb-3">
              Before vs. After Amplitude &amp; Derivative Metrics ({activeDataset.source === 'SIMULATED' ? 'SIMULATED' : 'IMPORTED CSV'})
            </h3>
            <table className="nb-table-stack w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--nb-line)] text-[var(--nb-muted)]">
                  <th className="py-2 pr-3 font-semibold">Metric</th>
                  <th className="py-2 px-3 font-semibold">H-EOG Raw</th>
                  <th className="py-2 px-3 font-semibold">H-EOG Filtered</th>
                  <th className="py-2 px-3 font-semibold">V-EOG Raw</th>
                  <th className="py-2 pl-3 font-semibold">V-EOG Filtered</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--nb-line)] font-mono tabular-nums">
                <tr>
                  <th scope="row" className="py-2 pr-3 font-sans font-normal text-[var(--nb-ink)]">Peak-to-Peak (μV)</th>
                  <td data-label="H-EOG raw" className="py-2 px-3 text-[var(--nb-muted)]">{result.rawMetricsH.peakToPeakUv.toFixed(1)}</td>
                  <td data-label="H-EOG filtered" className="py-2 px-3 font-semibold text-[var(--nb-accent-ink)]">{result.processedMetricsH.peakToPeakUv.toFixed(1)}</td>
                  <td data-label="V-EOG raw" className="py-2 px-3 text-[var(--nb-muted)]">{result.rawMetricsV.peakToPeakUv.toFixed(1)}</td>
                  <td data-label="V-EOG filtered" className="py-2 pl-3 font-semibold text-[var(--nb-channel-v)]">{result.processedMetricsV.peakToPeakUv.toFixed(1)}</td>
                </tr>
                <tr>
                  <th scope="row" className="py-2 pr-3 font-sans font-normal text-[var(--nb-ink)]">Baseline Drift Range (μV)</th>
                  <td data-label="H-EOG raw" className="py-2 px-3 text-[var(--nb-muted)]">{result.rawMetricsH.driftRangeUv.toFixed(1)}</td>
                  <td data-label="H-EOG filtered" className="py-2 px-3 font-semibold text-[var(--nb-accent-ink)]">{result.processedMetricsH.driftRangeUv.toFixed(1)}</td>
                  <td data-label="V-EOG raw" className="py-2 px-3 text-[var(--nb-muted)]">{result.rawMetricsV.driftRangeUv.toFixed(1)}</td>
                  <td data-label="V-EOG filtered" className="py-2 pl-3 font-semibold text-[var(--nb-channel-v)]">{result.processedMetricsV.driftRangeUv.toFixed(1)}</td>
                </tr>
                <tr>
                  <th scope="row" className="py-2 pr-3 font-sans font-normal text-[var(--nb-ink)]">Diff-RMS Noise (μV)</th>
                  <td data-label="H-EOG raw" className="py-2 px-3 text-[var(--nb-muted)]">{result.rawMetricsH.diffNoiseRmsUv.toFixed(1)}</td>
                  <td data-label="H-EOG filtered" className="py-2 px-3 font-semibold text-[var(--nb-accent-ink)]">{result.processedMetricsH.diffNoiseRmsUv.toFixed(1)}</td>
                  <td data-label="V-EOG raw" className="py-2 px-3 text-[var(--nb-muted)]">{result.rawMetricsV.diffNoiseRmsUv.toFixed(1)}</td>
                  <td data-label="V-EOG filtered" className="py-2 pl-3 font-semibold text-[var(--nb-channel-v)]">{result.processedMetricsV.diffNoiseRmsUv.toFixed(1)}</td>
                </tr>
                <tr>
                  <th scope="row" className="py-2 pr-3 font-sans font-normal text-[var(--nb-ink)]">Max |d/dt| Slope (μV/s)</th>
                  <td data-label="H-EOG raw" className="py-2 px-3 text-[var(--nb-muted)]">{result.rawMetricsH.maxAbsDerivativeUvPerSec}</td>
                  <td data-label="H-EOG filtered" className="py-2 px-3 font-semibold text-[var(--nb-accent-ink)]">{result.processedMetricsH.maxAbsDerivativeUvPerSec}</td>
                  <td data-label="V-EOG raw" className="py-2 px-3 text-[var(--nb-muted)]">{result.rawMetricsV.maxAbsDerivativeUvPerSec}</td>
                  <td data-label="V-EOG filtered" className="py-2 pl-3 font-semibold text-[var(--nb-channel-v)]">{result.processedMetricsV.maxAbsDerivativeUvPerSec}</td>
                </tr>
                <tr>
                  <th scope="row" className="py-2 pr-3 font-sans font-normal text-[var(--nb-ink)]">RMS Amplitude (μV)</th>
                  <td data-label="H-EOG raw" className="py-2 px-3 text-[var(--nb-muted)]">{result.rawMetricsH.rmsUv.toFixed(1)}</td>
                  <td data-label="H-EOG filtered" className="py-2 px-3 text-[var(--nb-ink)]">{result.processedMetricsH.rmsUv.toFixed(1)}</td>
                  <td data-label="V-EOG raw" className="py-2 px-3 text-[var(--nb-muted)]">{result.rawMetricsV.rmsUv.toFixed(1)}</td>
                  <td data-label="V-EOG filtered" className="py-2 pl-3 text-[var(--nb-ink)]">{result.processedMetricsV.rmsUv.toFixed(1)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Bottom Panels: Detected Experimental Events + Artifact Segments */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="nb-card p-5">
              <h3 className="text-sm font-semibold text-[var(--nb-ink)]">
                Detected Events — Experimental Candidates ({result.detectedEvents.length})
              </h3>
              <p className="mt-0.5 text-xs text-[var(--nb-muted)] mb-3">
                Rule-based exploratory candidates using your experimental thresholds — not clinical classifications.
              </p>

              {result.detectedEvents.length === 0 ? (
                <p className="text-xs text-[var(--nb-muted)] py-4">
                  No deflections met the current experimental amplitude, slope, and duration thresholds.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--nb-line)] max-h-60 overflow-y-auto pr-3 text-xs">
                  {result.detectedEvents.map((ev) => (
                    <li key={ev.id} className="py-2.5 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-[var(--nb-ink)]">
                          {ev.candidateLabel}
                          {ev.overlapsArtifact && (
                            <span className="ml-2 text-xs font-semibold text-[var(--nb-bad)]">
                              [Artifact overlap]
                            </span>
                          )}
                        </p>
                        <p className="font-mono text-xs tabular-nums text-[var(--nb-muted)] mt-0.5">
                          Peak {(ev.peakTimeMs / 1000).toFixed(2)}s · {ev.durationMs} ms ·{' '}
                          {ev.maxSlopeUvPerSec} μV/s
                        </p>
                      </div>
                      <span
                        className={`font-mono font-semibold tabular-nums shrink-0 ${
                          ev.channel === 'H-EOG'
                            ? 'text-[var(--nb-accent-ink)]'
                            : 'text-[var(--nb-channel-v)]'
                        }`}
                      >
                        {ev.peakUv >= 0 ? '+' : ''}
                        {ev.peakUv.toFixed(0)} μV
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="nb-card p-5">
              <h3 className="text-sm font-semibold text-[var(--nb-ink)]">
                Artifact Segments &amp; Processing Notes ({result.artifactSegments.length})
              </h3>
              <p className="mt-0.5 text-xs text-[var(--nb-muted)] mb-3">
                {result.quality.experimentalScoreNote}
              </p>

              {result.artifactSegments.length === 0 ? (
                <p className="text-xs text-[var(--nb-muted)] py-2">
                  No windows exceeded the experimental artifact RMS limit ({params.artifactRmsLimitUv} μV).
                </p>
              ) : (
                <ul className="divide-y divide-[var(--nb-line)] max-h-40 overflow-y-auto pr-3 text-xs mb-3">
                  {result.artifactSegments.map((seg) => (
                    <li key={seg.id} className="py-2 flex items-start justify-between gap-3">
                      <div>
                        <p className="font-mono font-semibold tabular-nums text-[var(--nb-bad)]">
                          {(seg.startTimeMs / 1000).toFixed(2)}s – {(seg.endTimeMs / 1000).toFixed(2)}s
                          <span className="ml-2 font-normal text-[var(--nb-muted)]">
                            ({seg.durationMs} ms)
                          </span>
                        </p>
                        <p className="text-xs text-[var(--nb-muted)]">{seg.reason}</p>
                      </div>
                      <span className="font-mono tabular-nums text-[var(--nb-ink)] shrink-0">
                        {seg.localDiffRmsUv.toFixed(1)} μV
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              <div className="border-t border-[var(--nb-line)] pt-3 text-xs leading-relaxed text-[var(--nb-muted)]">
                <p>
                  Isolated DSP module:{' '}
                  <code className="font-mono break-all bg-[var(--nb-sunken)] px-1 py-0.5 rounded text-[var(--nb-ink)]">
                    src/utils/eogSignalProcessing.ts
                  </code>
                </p>
                <p className="mt-1">{activeDataset.sourceNote}</p>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

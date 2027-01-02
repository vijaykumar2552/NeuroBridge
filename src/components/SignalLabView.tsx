import { useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Table2,
  Zap,
  Download,
  FileSpreadsheet,
  ChevronDown,
  RotateCcw,
  SlidersHorizontal,
  Upload,
} from 'lucide-react';
import { Card, PageHeader, Range, Segmented, Trace, useMedia } from './ui';
import { LabChartViewMode, LabWaveformCanvas } from './LabWaveformCanvas';
import { PipelineFlow, PipelineStage } from './PipelineFlow';
import { FileQuestionForm } from './FileQuestionForm';
import { FileAnswers, FileNeedsAnswers, FileQuestion } from '../utils/sampleTimes';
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

export function SignalLabView() {
  const sampleDatasets = useMemo(() => getLabSampleDatasets(), []);
  const [datasets, setDatasets] = useState<LabDataset[]>(sampleDatasets);
  const [selectedId, setSelectedId] = useState<string>(sampleDatasets[1].id); // Severe drift + 50 Hz showcases filtering cleanly
  const [params, setParams] = useState<ProcessingParams>(() => ({
    ...DEFAULT_PROCESSING_PARAMS,
    ...(EXPLORATORY_PRESETS.find((p) => p.id === 'drift_and_50hz')?.params ?? {}),
  }));
  const [activePresetId, setActivePresetId] = useState<string>('drift_and_50hz');
  const [importError, setImportError] = useState<string | null>(null);
  const [asking, setAsking] = useState<{ text: string; name: string; question: FileQuestion } | null>(null);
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

  const importText = (text: string, name: string, answers?: FileAnswers) => {
    try {
      const parsed = parseEogCsv(text, name, answers);
      setAsking(null);
      setDatasets((prev) => [parsed, ...prev.filter((d) => d.id !== parsed.id)]);
      setSelectedId(parsed.id);
      setZoomSpan('full');
      setExportNote(`Imported ${parsed.samples.length} samples from "${name}" (${answers ? '' : '~'}${parsed.sampleRateHz} Hz).`);
    } catch (err) {
      if (err instanceof FileNeedsAnswers) return setAsking({ text, name, question: err.question });
      setImportError(err instanceof Error ? err.message : 'Unable to parse CSV file.');
    }
  };

  const handleImportCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError(null);
    setAsking(null);
    setExportNote(null);
    try {
      importText(await file.text(), file.name);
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
      : 'text-[var(--nb-ok)]';

  // The steps in the order in which processEogDataset() runs them, with what really happened.
  const bypassed = (start: string) => result.processingNotes.some((n) => n.startsWith(start));
  const filterState = (on: boolean, value: string, start: string) => (!on ? null : bypassed(start) ? 'Skipped' : value);
  const stages: PipelineStage[] = ([
    ['Input', 'Unfiltered'],
    ['Baseline', params.baselineMethod === 'none' ? null : params.subtractBaseline ? `Removed, ${params.baselineWindowMs} ms` : 'Shown only'],
    ['High-pass', filterState(params.highPassEnabled, `${params.highPassCutoffHz.toFixed(2)} Hz`, 'High-pass bypassed')],
    ['Notch', filterState(params.notchEnabled, `${params.notchFreqHz} Hz`, `${params.notchFreqHz} Hz notch bypassed`)],
    ['Low-pass', filterState(params.lowPassEnabled, `${params.lowPassCutoffHz.toFixed(1)} Hz`, 'Low-pass bypassed')],
    ['Slope', 'Change per second'],
    ['Events', `${result.detectedEvents.length} found`],
  ] as Array<[string, string | null]>).map(([name, state]) => ({ name, state }));

  const sourceTagTone =
    activeDataset.source === 'IMPORTED_CSV'
      ? 'border-[var(--nb-channel-v)] bg-[var(--nb-surface)] text-[var(--nb-ink)]'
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
            className="nb-btn nb-btn-primary whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export Processed CSV
          </button>
          <button
            type="button"
            onClick={handleExportAnalysisJson}
            className="nb-btn whitespace-nowrap"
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

        {asking && (
          <div className="mt-3">
            <FileQuestionForm key={asking.name} name={asking.name} question={asking.question} onAnswer={(a) => importText(asking.text, asking.name, a)} onCancel={() => setAsking(null)} />
          </div>
        )}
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
          <p role="status" className="mt-2 text-xs font-medium text-[var(--nb-ok)]">{exportNote}</p>
        )}
      </section>

      <section aria-label="Processing steps" className="nb-card p-3 sm:p-4">
        <PipelineFlow dataset={activeDataset} params={params} result={result} stages={stages} />
        <p className="nb-muted mt-3 text-xs leading-relaxed">
          The output of every step, all at the same scale; the slope has its own. The Lab has no normalising step and does not recognise movements for eye control.
        </p>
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
                      />
                  Notch
                </label>
                <Segmented label="Experimental mains notch" value={String(params.notchFreqHz)} onChange={(v) => updateParam('notchFreqHz', Number(v) as 50 | 60)} options={[['50', '50 Hz'], ['60', '60 Hz']]} />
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
              <Segmented
                label="View"
                value={viewMode}
                options={[
                  ['split', 'Before / After Split'],
                  ['overlay', 'Overlay'],
                  ['derivative', 'Derivative (d/dt)'],
                ]}
                onChange={setViewMode}
              />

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
            <div role="group" aria-label="Shown in the chart" className="mb-4 flex flex-wrap items-center gap-2">
              <Trace checked={showHorizontal} onChange={setShowHorizontal} color="var(--nb-channel-h)">
                H-EOG
              </Trace>
              <Trace checked={showVertical} onChange={setShowVertical} color="var(--nb-channel-v)">
                V-EOG
              </Trace>
              {viewMode !== 'derivative' && (
                <>
                  <Trace checked={showRaw} onChange={setShowRaw} color="var(--nb-line-strong)" dashed>
                    Raw
                  </Trace>
                  <Trace checked={showBaseline} onChange={setShowBaseline} color="var(--nb-warn)" dashed>
                    Baseline
                  </Trace>
                  <Trace checked={showFiltered} onChange={setShowFiltered}>
                    Filtered
                  </Trace>
                </>
              )}
              <Trace checked={showEvents} onChange={setShowEvents}>
                Events ({result.detectedEvents.length})
              </Trace>
              <Trace checked={showArtifacts} onChange={setShowArtifacts}>
                Artifacts ({result.artifactSegments.length})
              </Trace>
            </div>

            <LabWaveformCanvas
              result={result}
              dataSource={activeDataset.source}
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
            <div className="nb-readout mt-4">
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
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[var(--nb-ink)]">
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
          <Card title={`Before vs. After Amplitude & Derivative Metrics (${activeDataset.source === 'SIMULATED' ? 'SIMULATED' : 'IMPORTED CSV'})`} icon={Table2}>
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
                  <td data-label="H-EOG filtered" className="py-2 px-3 font-semibold text-[var(--nb-ink)]">{result.processedMetricsH.peakToPeakUv.toFixed(1)}</td>
                  <td data-label="V-EOG raw" className="py-2 px-3 text-[var(--nb-muted)]">{result.rawMetricsV.peakToPeakUv.toFixed(1)}</td>
                  <td data-label="V-EOG filtered" className="py-2 pl-3 font-semibold text-[var(--nb-ink)]">{result.processedMetricsV.peakToPeakUv.toFixed(1)}</td>
                </tr>
                <tr>
                  <th scope="row" className="py-2 pr-3 font-sans font-normal text-[var(--nb-ink)]">Baseline Drift Range (μV)</th>
                  <td data-label="H-EOG raw" className="py-2 px-3 text-[var(--nb-muted)]">{result.rawMetricsH.driftRangeUv.toFixed(1)}</td>
                  <td data-label="H-EOG filtered" className="py-2 px-3 font-semibold text-[var(--nb-ink)]">{result.processedMetricsH.driftRangeUv.toFixed(1)}</td>
                  <td data-label="V-EOG raw" className="py-2 px-3 text-[var(--nb-muted)]">{result.rawMetricsV.driftRangeUv.toFixed(1)}</td>
                  <td data-label="V-EOG filtered" className="py-2 pl-3 font-semibold text-[var(--nb-ink)]">{result.processedMetricsV.driftRangeUv.toFixed(1)}</td>
                </tr>
                <tr>
                  <th scope="row" className="py-2 pr-3 font-sans font-normal text-[var(--nb-ink)]">Diff-RMS Noise (μV)</th>
                  <td data-label="H-EOG raw" className="py-2 px-3 text-[var(--nb-muted)]">{result.rawMetricsH.diffNoiseRmsUv.toFixed(1)}</td>
                  <td data-label="H-EOG filtered" className="py-2 px-3 font-semibold text-[var(--nb-ink)]">{result.processedMetricsH.diffNoiseRmsUv.toFixed(1)}</td>
                  <td data-label="V-EOG raw" className="py-2 px-3 text-[var(--nb-muted)]">{result.rawMetricsV.diffNoiseRmsUv.toFixed(1)}</td>
                  <td data-label="V-EOG filtered" className="py-2 pl-3 font-semibold text-[var(--nb-ink)]">{result.processedMetricsV.diffNoiseRmsUv.toFixed(1)}</td>
                </tr>
                <tr>
                  <th scope="row" className="py-2 pr-3 font-sans font-normal text-[var(--nb-ink)]">Max |d/dt| Slope (μV/s)</th>
                  <td data-label="H-EOG raw" className="py-2 px-3 text-[var(--nb-muted)]">{result.rawMetricsH.maxAbsDerivativeUvPerSec}</td>
                  <td data-label="H-EOG filtered" className="py-2 px-3 font-semibold text-[var(--nb-ink)]">{result.processedMetricsH.maxAbsDerivativeUvPerSec}</td>
                  <td data-label="V-EOG raw" className="py-2 px-3 text-[var(--nb-muted)]">{result.rawMetricsV.maxAbsDerivativeUvPerSec}</td>
                  <td data-label="V-EOG filtered" className="py-2 pl-3 font-semibold text-[var(--nb-ink)]">{result.processedMetricsV.maxAbsDerivativeUvPerSec}</td>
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
          </Card>

          {/* Bottom Panels: Detected Experimental Events + Artifact Segments */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Card title={`Detected Events: Experimental Candidates (${result.detectedEvents.length})`} icon={Zap}>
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
                        className="flex shrink-0 items-center gap-2 font-mono font-semibold tabular-nums"
                      >
                        <span aria-hidden="true" className="h-0.5 w-3 rounded-full" style={{ background: ev.channel === 'H-EOG' ? 'var(--nb-channel-h)' : 'var(--nb-channel-v)' }} />
                        {ev.peakUv >= 0 ? '+' : ''}
                        {ev.peakUv.toFixed(0)} μV
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card title={`Artifact Segments & Processing Notes (${result.artifactSegments.length})`} icon={Activity}>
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
            </Card>
          </div>
        </section>
      </div>
    </div>
  );
}

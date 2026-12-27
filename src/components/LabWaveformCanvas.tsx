import { useEffect, useRef, useState } from 'react';
import {
  SignalDatasetSource,
  SignalProcessingResult,
} from '../utils/eogSignalProcessing';

export type LabChartViewMode = 'split' | 'overlay' | 'derivative';

interface LabWaveformCanvasProps {
  result: SignalProcessingResult;
  dataSource: SignalDatasetSource;
  theme: 'light' | 'dark';
  viewMode: LabChartViewMode;
  startMs: number;
  endMs: number;
  showHorizontal: boolean;
  showVertical: boolean;
  showRaw: boolean;
  showBaseline: boolean;
  showFiltered: boolean;
  showEvents: boolean;
  showArtifacts: boolean;
  amplitudeUv?: number;
  height?: number;
}

/** Free space around the plot. Narrow charts print the unit once instead of at every line. */
function margins(width: number, viewMode: LabChartViewMode) {
  const narrow = width < 480;
  const k = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1;
  return { narrow, k, padLeft: (narrow ? (viewMode === 'derivative' ? 56 : 46) : viewMode === 'derivative' ? 68 : 68) * k, padRight: narrow ? 8 : 18 };
}

/** Time between two labels, wide enough that they never touch. */
function timeStep(spanMs: number, plotW: number, k: number): number {
  const target = spanMs / 8;
  const steps = target >= 2000 ? [2000, 5000, 10000] : target >= 850 ? [1000, 2000, 5000, 10000] : [500, 1000, 2000, 5000, 10000];
  return steps.find((s) => (s / spanMs) * plotW >= 40 * k) ?? 10000;
}

interface CursorReadout {
  timeSec: number;
  rawH: number;
  rawV: number;
  baseH: number;
  baseV: number;
  filtH: number;
  filtV: number;
  dH: number;
  dV: number;
  artifact: boolean;
}

/**
 * High-DPI offline research oscilloscope canvas for inspecting raw signals,
 * estimated baseline drift, filtered traces, derivatives, artifact bands,
 * and experimental detected event candidates without label overlap.
 */
export function LabWaveformCanvas({
  result,
  dataSource,
  theme,
  viewMode,
  startMs,
  endMs,
  showHorizontal,
  showVertical,
  showRaw,
  showBaseline,
  showFiltered,
  showEvents,
  showArtifacts,
  amplitudeUv = 300,
  height = 420,
}: LabWaveformCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);
  const [readout, setReadout] = useState<CursorReadout | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const render = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(rect.width * dpr);
      const targetH = Math.round(rect.height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const width = rect.width;
      const heightPx = rect.height;
      ctx.save();
      ctx.scale(dpr, dpr);

      const isDark = theme === 'dark';
      ctx.fillStyle = isDark ? '#0B1219' : '#F3F6F8';
      ctx.fillRect(0, 0, width, heightPx);

      const { narrow, k, padLeft, padRight } = margins(width, viewMode);
      const padTop = 10 + 18 * k;
      const padBottom = 28 * k;
      const plotW = width - padLeft - padRight;
      const totalPlotH = heightPx - padTop - padBottom;
      const spanMs = Math.max(100, endMs - startMs);

      if (plotW <= 20 || totalPlotH <= 40 || result.timeMs.length < 2) {
        ctx.restore();
        return;
      }

      // Compute visible index slice
      const times = result.timeMs;
      let idxStart = 0;
      while (idxStart < times.length - 1 && times[idxStart] < startMs) idxStart++;
      idxStart = Math.max(0, idxStart - 1);
      let idxEnd = times.length - 1;
      while (idxEnd > idxStart && times[idxEnd] > endMs) idxEnd--;
      idxEnd = Math.min(times.length - 1, idxEnd + 1);

      const toX = (t: number) => padLeft + ((t - startMs) / spanMs) * plotW;

      const drawArtifactBands = (top: number, plotH: number) => {
        if (!showArtifacts || result.artifactSegments.length === 0) return;
        ctx.save();
        ctx.fillStyle = isDark ? 'rgba(251, 113, 133, 0.14)' : 'rgba(225, 29, 72, 0.09)';
        for (const seg of result.artifactSegments) {
          if (seg.endTimeMs < startMs || seg.startTimeMs > endMs) continue;
          const x0 = Math.max(padLeft, toX(seg.startTimeMs));
          const x1 = Math.min(padLeft + plotW, toX(seg.endTimeMs));
          if (x1 > x0) {
            ctx.fillRect(x0, top, x1 - x0, plotH);
          }
        }
        ctx.restore();
      };

      const strokeArray = (
        arr: number[],
        color: string,
        lineWidth: number,
        top: number,
        plotH: number,
        scale: number,
        dashed: number[] = []
      ) => {
        const midY = top + plotH / 2;
        ctx.save();
        ctx.beginPath();
        ctx.rect(padLeft, top, plotW, plotH);
        ctx.clip();

        ctx.beginPath();
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.setLineDash(dashed);

        // Downsample smoothly if pixel width is smaller than sample count
        const visibleCount = idxEnd - idxStart + 1;
        const step = Math.max(1, Math.floor(visibleCount / Math.max(300, Math.round(plotW * 2))));
        let started = false;
        for (let i = idxStart; i <= idxEnd; i += step) {
          const x = toX(times[i]);
          const clamped = Math.max(-scale * 1.08, Math.min(scale * 1.08, arr[i]));
          const y = midY - (clamped / scale) * (plotH / 2);
          if (!started) {
            ctx.moveTo(x, y);
            started = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
        // Always include last visible sample
        if ((idxEnd - idxStart) % step !== 0) {
          const x = toX(times[idxEnd]);
          const clamped = Math.max(-scale * 1.08, Math.min(scale * 1.08, arr[idxEnd]));
          ctx.lineTo(x, midY - (clamped / scale) * (plotH / 2));
        }
        ctx.stroke();
        ctx.restore();
      };

      const drawTrackFrame = (
        top: number,
        plotH: number,
        scale: number,
        unit: string,
        ticksCount: 3 | 5,
        longTitle: string,
        shortTitle: string,
        titleColor: string,
        rightHint?: string
      ) => {
        const midY = top + plotH / 2;
        const gridColor = isDark ? 'rgba(148, 163, 184, 0.13)' : 'rgba(15, 23, 42, 0.07)';
        const zeroColor = isDark ? 'rgba(148, 163, 184, 0.28)' : 'rgba(15, 23, 42, 0.18)';
        const labelColor = isDark ? '#94A3B8' : '#475569';

        ctx.fillStyle = isDark ? 'rgba(15, 23, 33, 0.62)' : 'rgba(255, 255, 255, 0.78)';
        ctx.fillRect(padLeft, top, plotW, plotH);

        drawArtifactBands(top, plotH);

        ctx.font = `${12 * k}px "IBM Plex Mono", ui-monospace, monospace`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';

        const ticks =
          ticksCount === 5 ? [scale, scale / 2, 0, -scale / 2, -scale] : [scale, 0, -scale];
        for (const tick of ticks) {
          const y = midY - (tick / scale) * (plotH / 2);
          ctx.beginPath();
          ctx.strokeStyle = tick === 0 ? zeroColor : gridColor;
          ctx.lineWidth = tick === 0 ? 1.1 : 1;
          ctx.moveTo(padLeft, y);
          ctx.lineTo(padLeft + plotW, y);
          ctx.stroke();

          ctx.fillStyle = labelColor;
          const sign = tick > 0 ? '+' : '';
          ctx.fillText(`${sign}${Math.round(tick)}${narrow && tick !== 0 ? '' : unit}`, padLeft - 8, y);
        }

        // Vertical time grid lines (clean ~6-10 labels, never crowded)
        const stepMs = timeStep(spanMs, plotW, k);
        const firstGrid = Math.ceil(startMs / stepMs) * stepMs;
        for (let t = firstGrid; t <= endMs; t += stepMs) {
          const x = toX(t);
          ctx.beginPath();
          ctx.strokeStyle = gridColor;
          ctx.lineWidth = 1;
          ctx.moveTo(x, top);
          ctx.lineTo(x, top + plotH);
          ctx.stroke();
        }

        ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.24)' : 'rgba(15, 23, 42, 0.14)';
        ctx.lineWidth = 1;
        ctx.strokeRect(padLeft, top, plotW, plotH);

        // Track title with subtle opaque backing strip
        ctx.font = `600 ${12 * k}px "Plus Jakarta Sans", system-ui, sans-serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        const titleText = ctx.measureText(longTitle).width + 22 <= plotW ? longTitle : shortTitle;
        const titleW = ctx.measureText(titleText).width;
        ctx.fillStyle = isDark ? 'rgba(15, 23, 33, 0.88)' : 'rgba(255, 255, 255, 0.92)';
        ctx.fillRect(padLeft + 6, top + 6, titleW + 10, 18 * k);
        ctx.fillStyle = titleColor;
        ctx.fillText(titleText, padLeft + 11, top + 8);

        if (rightHint) {
          ctx.font = `${12 * k}px "IBM Plex Mono", ui-monospace, monospace`;
          ctx.textAlign = 'right';
          ctx.textBaseline = 'top';
          const rhW = ctx.measureText(rightHint).width;
          ctx.fillStyle = isDark ? 'rgba(15, 23, 33, 0.86)' : 'rgba(255, 255, 255, 0.9)';
          // Next to the title if both fit, otherwise in the lower corner.
          const hintY = titleW + rhW + 40 <= plotW ? top + 6 : top + plotH - 18 * k - 4;
          ctx.fillRect(padLeft + plotW - rhW - 14, hintY, rhW + 8, 17 * k);
          ctx.fillStyle = isDark ? '#FCD34D' : '#92400E';
          ctx.fillText(rightHint, padLeft + plotW - 10, hintY + 2);
        }
      };

      const rawColorH = isDark ? 'rgba(148, 163, 184, 0.5)' : 'rgba(100, 116, 139, 0.55)';
      const rawColorV = isDark ? 'rgba(147, 197, 253, 0.42)' : 'rgba(59, 130, 246, 0.4)';
      const baseColor = isDark ? '#FBBF24' : '#B45309';
      const filtColorH = isDark ? '#2DD4BF' : '#0F766E';
      const filtColorV = isDark ? '#60A5FA' : '#1D4ED8';
      const sourceLabel = dataSource === 'SIMULATED' ? 'SIMULATED' : 'IMPORTED CSV';

      if (viewMode === 'split') {
        const gap = 24;
        const trackH = (totalPlotH - gap) / 2;

        // Track 1: H-EOG
        drawTrackFrame(
          padTop,
          trackH,
          amplitudeUv,
          ' μV',
          3,
          `Ch 1 · H-EOG (${sourceLabel})`,
          `H-EOG (${sourceLabel})`,
          filtColorH,
          `Exp Thresh ±${result.paramsUsed.eventThresholdUv} μV`
        );
        if (showHorizontal) {
          if (showRaw) strokeArray(result.rawH, rawColorH, 1.25, padTop, trackH, amplitudeUv, [3, 3]);
          if (showBaseline) strokeArray(result.baselineH, baseColor, 1.4, padTop, trackH, amplitudeUv, [6, 4]);
          if (showFiltered) strokeArray(result.processedH, filtColorH, 2.0, padTop, trackH, amplitudeUv);
        }

        // Track 2: V-EOG
        const top2 = padTop + trackH + gap;
        drawTrackFrame(
          top2,
          trackH,
          amplitudeUv,
          ' μV',
          3,
          `Ch 2 · V-EOG (${sourceLabel})`,
          `V-EOG (${sourceLabel})`,
          filtColorV,
          `Exp Thresh ±${result.paramsUsed.eventThresholdUv} μV`
        );
        if (showVertical) {
          if (showRaw) strokeArray(result.rawV, rawColorV, 1.25, top2, trackH, amplitudeUv, [3, 3]);
          if (showBaseline) strokeArray(result.baselineV, baseColor, 1.4, top2, trackH, amplitudeUv, [6, 4]);
          if (showFiltered) strokeArray(result.processedV, filtColorV, 2.0, top2, trackH, amplitudeUv);
        }

        // Experimental threshold dashed lines on both tracks
        if (showEvents && result.paramsUsed.eventThresholdUv < amplitudeUv) {
          const thresh = result.paramsUsed.eventThresholdUv;
          const thColor = isDark ? 'rgba(251, 191, 36, 0.35)' : 'rgba(180, 83, 9, 0.32)';
          [padTop, top2].forEach((trackTop) => {
            const midY = trackTop + trackH / 2;
            ctx.save();
            ctx.setLineDash([4, 4]);
            ctx.strokeStyle = thColor;
            ctx.lineWidth = 1;
            [thresh, -thresh].forEach((val) => {
              const y = midY - (val / amplitudeUv) * (trackH / 2);
              ctx.beginPath();
              ctx.moveTo(padLeft, y);
              ctx.lineTo(padLeft + plotW, y);
              ctx.stroke();
            });
            ctx.restore();
          });
        }
      } else if (viewMode === 'overlay') {
        drawTrackFrame(
          padTop,
          totalPlotH,
          amplitudeUv,
          ' μV',
          5,
          `Before / After Overlay (${sourceLabel})`,
          `Overlay (${sourceLabel})`,
          isDark ? '#E2E8F0' : '#0F172A',
          `Exp Thresh ±${result.paramsUsed.eventThresholdUv} μV`
        );
        if (showHorizontal) {
          if (showRaw) strokeArray(result.rawH, rawColorH, 1.2, padTop, totalPlotH, amplitudeUv, [3, 3]);
          if (showBaseline) strokeArray(result.baselineH, baseColor, 1.4, padTop, totalPlotH, amplitudeUv, [6, 4]);
          if (showFiltered) strokeArray(result.processedH, filtColorH, 2.1, padTop, totalPlotH, amplitudeUv);
        }
        if (showVertical) {
          if (showRaw) strokeArray(result.rawV, rawColorV, 1.2, padTop, totalPlotH, amplitudeUv, [3, 3]);
          if (showBaseline) strokeArray(result.baselineV, isDark ? 'rgba(251,191,36,0.65)' : 'rgba(217,119,6,0.65)', 1.2, padTop, totalPlotH, amplitudeUv, [2, 4]);
          if (showFiltered) strokeArray(result.processedV, filtColorV, 2.1, padTop, totalPlotH, amplitudeUv);
        }
      } else {
        // Derivative view (μV/s)
        const maxD = Math.max(
          400,
          Math.ceil(
            Math.max(
              result.processedMetricsH.maxAbsDerivativeUvPerSec,
              result.processedMetricsV.maxAbsDerivativeUvPerSec,
              result.paramsUsed.derivativeThresholdUvPerSec * 1.4
            ) / 250
          ) * 250
        );
        drawTrackFrame(
          padTop,
          totalPlotH,
          maxD,
          '',
          5,
          `First Derivative d/dt (μV/s · Filtered · ${sourceLabel})`,
          `d/dt, μV/s (${sourceLabel})`,
          isDark ? '#E2E8F0' : '#0F172A',
          `Exp Slope ±${result.paramsUsed.derivativeThresholdUvPerSec} μV/s`
        );
        if (showHorizontal) {
          strokeArray(result.derivativeH, filtColorH, 1.75, padTop, totalPlotH, maxD);
        }
        if (showVertical) {
          strokeArray(result.derivativeV, filtColorV, 1.75, padTop, totalPlotH, maxD);
        }
        // Experimental derivative threshold lines
        const sTh = result.paramsUsed.derivativeThresholdUvPerSec;
        if (sTh < maxD) {
          const midY = padTop + totalPlotH / 2;
          ctx.save();
          ctx.setLineDash([4, 4]);
          ctx.strokeStyle = isDark ? 'rgba(251, 191, 36, 0.42)' : 'rgba(180, 83, 9, 0.38)';
          [sTh, -sTh].forEach((val) => {
            const y = midY - (val / maxD) * (totalPlotH / 2);
            ctx.beginPath();
            ctx.moveTo(padLeft, y);
            ctx.lineTo(padLeft + plotW, y);
            ctx.stroke();
          });
          ctx.restore();
        }
      }

      // Draw experimental detected event flags cleanly above top plot border
      if (showEvents && result.detectedEvents.length > 0) {
        ctx.save();
        ctx.font = `600 ${12 * k}px "IBM Plex Mono", ui-monospace, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        let lastBadgeEndX = -Infinity;

        for (const ev of result.detectedEvents) {
          if (ev.peakTimeMs < startMs || ev.peakTimeMs > endMs) continue;
          const x = toX(ev.peakTimeMs);
          const color = ev.overlapsArtifact
            ? isDark
              ? '#FB7185'
              : '#BE123C'
            : ev.channel === 'H-EOG'
            ? filtColorH
            : filtColorV;

          ctx.beginPath();
          ctx.setLineDash([3, 3]);
          ctx.strokeStyle = color;
          ctx.globalAlpha = 0.55;
          ctx.lineWidth = 1.1;
          ctx.moveTo(x, padTop);
          ctx.lineTo(x, padTop + totalPlotH);
          ctx.stroke();
          ctx.globalAlpha = 1;
          ctx.setLineDash([]);

          const textW = ctx.measureText(ev.shortTag).width;
          const badgeW = textW + 8;
          const clampedX = Math.max(padLeft + badgeW / 2, Math.min(padLeft + plotW - badgeW / 2, x));
          // Prevent adjacent badges from overlapping horizontally
          if (clampedX - badgeW / 2 < lastBadgeEndX + 3) continue;
          lastBadgeEndX = clampedX + badgeW / 2;

          ctx.fillStyle = isDark ? 'rgba(15, 23, 33, 0.96)' : 'rgba(255, 255, 255, 0.98)';
          ctx.fillRect(clampedX - badgeW / 2, 4, badgeW, 18 * k);
          ctx.strokeStyle = color;
          ctx.lineWidth = 1;
          ctx.strokeRect(clampedX - badgeW / 2, 4, badgeW, 18 * k);
          ctx.fillStyle = color;
          ctx.fillText(ev.shortTag, clampedX, 4 + 16.5 * k);
        }
        ctx.restore();
      }

      // X-axis time ticks in seconds
      const stepMs = timeStep(spanMs, plotW, k);
      const firstGrid = Math.ceil(startMs / stepMs) * stepMs;
      ctx.fillStyle = isDark ? '#94A3B8' : '#475569';
      ctx.font = `${12 * k}px "IBM Plex Mono", ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (let t = firstGrid; t <= endMs; t += stepMs) {
        const x = toX(t);
        const label = `${(t / 1000).toFixed(stepMs < 1000 ? 1 : 0)}s`;
        // The last label stays inside the picture.
        ctx.fillText(label, Math.min(x, width - ctx.measureText(label).width / 2 - 1), padTop + totalPlotH + 8);
      }

      // Hover crosshair
      if (hoverRatio !== null) {
        const hx = padLeft + hoverRatio * plotW;
        ctx.beginPath();
        ctx.strokeStyle = isDark ? 'rgba(226, 232, 240, 0.4)' : 'rgba(15, 23, 42, 0.3)';
        ctx.lineWidth = 1;
        ctx.moveTo(hx, padTop);
        ctx.lineTo(hx, padTop + totalPlotH);
        ctx.stroke();
      }

      ctx.restore();
    };

    render();
    const observer = new ResizeObserver(render);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [
    result,
    dataSource,
    theme,
    viewMode,
    startMs,
    endMs,
    showHorizontal,
    showVertical,
    showRaw,
    showBaseline,
    showFiltered,
    showEvents,
    showArtifacts,
    amplitudeUv,
    hoverRatio,
  ]);

  const readAt = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const { padLeft, padRight } = margins(rect.width, viewMode);
    const plotW = rect.width - padLeft - padRight;
    if (plotW <= 10) return;

    const x = e.clientX - rect.left;
    if (x < padLeft || x > padLeft + plotW) {
      setHoverRatio(null);
      setReadout(null);
      return;
    }

    const ratio = (x - padLeft) / plotW;
    setHoverRatio(ratio);

    const targetMs = startMs + ratio * Math.max(100, endMs - startMs);
    const times = result.timeMs;
    if (times.length === 0) return;

    // Binary search nearest sample index
    let lo = 0;
    let hi = times.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (times[mid] < targetMs) lo = mid + 1;
      else hi = mid;
    }
    const idx = lo;
    setReadout({
      timeSec: times[idx] / 1000,
      rawH: result.rawH[idx],
      rawV: result.rawV[idx],
      baseH: result.baselineH[idx],
      baseV: result.baselineV[idx],
      filtH: result.processedH[idx],
      filtV: result.processedV[idx],
      dH: result.derivativeH[idx],
      dV: result.derivativeV[idx],
      artifact: result.artifactFlags[idx],
    });
  };

  return (
    <div className="relative w-full overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
      <canvas
        ref={canvasRef}
        role="img"
        aria-label="EOG signal processing comparison waveform canvas"
        data-testid="lab-waveform-canvas"
        style={{ height: `min(${height}px, max(240px, calc(100dvh - 7rem)))`, touchAction: 'pan-y' }}
        className="block w-full cursor-crosshair"
        onPointerDown={readAt}
        onPointerMove={readAt}
        onPointerLeave={(e) => {
          // A finger always leaves. Its reading stays until the next tap.
          if (e.pointerType !== 'mouse') return;
          setHoverRatio(null);
          setReadout(null);
        }}
      />
      {/* Below the picture, so a reading never covers the signal and nothing moves. */}
      <div data-testid="lab-readout" className="min-h-8 border-t border-[var(--nb-line)] bg-[var(--nb-surface)] px-3 py-1.5 font-mono text-xs tabular-nums text-[var(--nb-ink)] max-sm:min-h-12">
      {!readout && <span className="font-sans text-[var(--nb-muted)]">Point at the chart or tap it to read the values.</span>}
      {readout && (
        <div>
          t={readout.timeSec.toFixed(2)}s ·{' '}
          {viewMode === 'derivative' ? (
            <>
              <span className="text-teal-700 dark:text-teal-400">
                dH {readout.dH >= 0 ? '+' : ''}
                {readout.dH.toFixed(0)}
              </span>{' '}
              <span className="text-blue-700 dark:text-blue-400">
                dV {readout.dV >= 0 ? '+' : ''}
                {readout.dV.toFixed(0)}
              </span>{' '}
              μV/s
            </>
          ) : (
            <>
              <span className="text-slate-500">
                Raw {readout.rawH.toFixed(0)}/{readout.rawV.toFixed(0)}
              </span>{' '}
              ·{' '}
              <span className="text-teal-700 dark:text-teal-400">
                Filt {readout.filtH.toFixed(0)}/{readout.filtV.toFixed(0)}
              </span>{' '}
              μV
              {readout.artifact ? (
                <span className="ml-1.5 font-semibold text-rose-600 dark:text-rose-400">
                  [ART]
                </span>
              ) : null}
            </>
          )}
        </div>
      )}
      </div>
    </div>
  );
}

import { timingOf } from '../utils/sampleTimes';
import { trace } from './visualizer/trace';
import { useEffect, useRef, useState } from 'react';
import {
  SignalDatasetSource,
  SignalProcessingResult,
} from '../utils/eogSignalProcessing';

import { drawGroundWord, useFadingPicture } from './visualizer/canvasKit';

export type LabChartViewMode = 'split' | 'overlay' | 'derivative';

interface LabWaveformCanvasProps {
  result: SignalProcessingResult;
  dataSource: SignalDatasetSource;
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
  useFadingPicture(canvasRef, [viewMode, showHorizontal, showVertical, showRaw, showBaseline, showFiltered, height].join('|'));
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

      // The colours of the page, so that every theme and high contrast apply here too.
      const styles = getComputedStyle(document.documentElement);
      const token = (name: string, alpha = '') => styles.getPropertyValue(`--nb-${name}`).trim() + alpha;
      const ink = token('ink');
      const muted = token('muted');
      const surface = token('surface');
      ctx.fillStyle = surface;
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
        ctx.fillStyle = token('bad', '24');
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

      const offScale = new Map<number, { bottom: number; above: boolean; below: boolean }>();
      const longestStep = 1.5 * (timingOf(times)?.periodMs ?? Infinity);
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

        // Every sample counts, however many share a pixel. The line ends where samples are missing and at the edge of
        // the scale, where a note says so.
        trace(ctx, idxStart, idxEnd + 1, (i) => toX(times[i]), (i) => midY - (arr[i] / scale) * (plotH / 2), (i) => i > 0 && times[i] - times[i - 1] > longestStep);
        ctx.stroke();
        ctx.restore();

        const off = offScale.get(top) ?? { bottom: top + plotH, above: false, below: false };
        for (let i = idxStart; i <= idxEnd; i++) {
          off.above ||= arr[i] > scale;
          off.below ||= arr[i] < -scale;
        }
        offScale.set(top, off);
      };

      const drawTrackFrame = (
        top: number,
        plotH: number,
        scale: number,
        unit: string,
        ticksCount: 3 | 5,
        longTitle: string,
        shortTitle: string,
        titleColor: string | null,
        rightHint?: string
      ) => {
        const midY = top + plotH / 2;
        const gridColor = token('grid');
        const zeroColor = token('line-strong', '80');
        const labelColor = muted;

        ctx.fillStyle = token('plot');
        ctx.fillRect(padLeft, top, plotW, plotH);
        if (dataSource === 'SIMULATED') drawGroundWord(ctx, 'SIMULATED', (name) => styles.getPropertyValue(name).trim(), { left: padLeft, top, w: plotW, h: plotH });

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

        ctx.strokeStyle = token('line');
        ctx.lineWidth = 1;
        ctx.strokeRect(padLeft, top, plotW, plotH);

        // Track title with subtle opaque backing strip
        ctx.font = `600 ${12 * k}px "Plus Jakarta Sans", system-ui, sans-serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        const mark = titleColor ? 18 : 0;
        const titleText = ctx.measureText(longTitle).width + 22 + mark <= plotW ? longTitle : shortTitle;
        const titleW = ctx.measureText(titleText).width + mark;
        ctx.fillStyle = surface;
        ctx.fillRect(padLeft + 6, top + 6, titleW + 10, 18 * k);
        if (titleColor) {
          // The words keep the text colour, the line beside them names the channel.
          ctx.fillStyle = titleColor;
          ctx.fillRect(padLeft + 11, top + 7 + 6 * k, 12, 3);
        }
        ctx.fillStyle = ink;
        ctx.fillText(titleText, padLeft + 11 + mark, top + 8);

        if (rightHint) {
          ctx.font = `${12 * k}px "IBM Plex Mono", ui-monospace, monospace`;
          ctx.textAlign = 'right';
          ctx.textBaseline = 'top';
          const rhW = ctx.measureText(rightHint).width;
          ctx.fillStyle = surface;
          // Next to the title if both fit, otherwise in the lower corner.
          const hintY = titleW + rhW + 40 <= plotW ? top + 6 : top + plotH - 18 * k - 4;
          ctx.fillRect(padLeft + plotW - rhW - 14, hintY, rhW + 8, 17 * k);
          ctx.fillStyle = token('warn');
          ctx.fillText(rightHint, padLeft + plotW - 10, hintY + 2);
        }
      };

      const rawColorH = token('line-strong', 'b3');
      const rawColorV = token(viewMode === 'overlay' ? 'channel-v' : 'line-strong', viewMode === 'overlay' ? '80' : 'b3');
      const baseColor = token('warn');
      const filtColorH = token('channel-h');
      const filtColorV = token('channel-v');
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
          const thColor = token('warn', '66');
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
          null,
          `Exp Thresh ±${result.paramsUsed.eventThresholdUv} μV`
        );
        if (showHorizontal) {
          if (showRaw) strokeArray(result.rawH, rawColorH, 1.2, padTop, totalPlotH, amplitudeUv, [3, 3]);
          if (showBaseline) strokeArray(result.baselineH, baseColor, 1.4, padTop, totalPlotH, amplitudeUv, [6, 4]);
          if (showFiltered) strokeArray(result.processedH, filtColorH, 2.1, padTop, totalPlotH, amplitudeUv);
        }
        if (showVertical) {
          if (showRaw) strokeArray(result.rawV, rawColorV, 1.2, padTop, totalPlotH, amplitudeUv, [3, 3]);
          if (showBaseline) strokeArray(result.baselineV, token('warn', 'a6'), 1.2, padTop, totalPlotH, amplitudeUv, [2, 4]);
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
          null,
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
          ctx.strokeStyle = token('warn', '66');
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

      for (const { bottom, above, below } of offScale.values()) {
        if (!above && !below) continue;
        ctx.fillStyle = token('warn');
        ctx.fillRect(padLeft, bottom - 20 * k, 3, 20 * k);
        ctx.fillStyle = ink;
        ctx.font = `600 ${12 * k}px "Plus Jakarta Sans", system-ui, sans-serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(`Outside the scale${above ? ' ▲' : ''}${below ? ' ▼' : ''}`, padLeft + 11, bottom - 16 * k);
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
            ? token('bad')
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

          ctx.fillStyle = surface;
          ctx.fillRect(clampedX - badgeW / 2, 4, badgeW, 18 * k);
          ctx.strokeStyle = color;
          ctx.lineWidth = 1;
          ctx.strokeRect(clampedX - badgeW / 2, 4, badgeW, 18 * k);
          ctx.fillStyle = ink;
          ctx.fillText(ev.shortTag, clampedX, 4 + 16.5 * k);
        }
        ctx.restore();
      }

      // X-axis time ticks in seconds
      const stepMs = timeStep(spanMs, plotW, k);
      const firstGrid = Math.ceil(startMs / stepMs) * stepMs;
      ctx.fillStyle = muted;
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
        ctx.strokeStyle = token('ink', '66');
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
    // The page applies a new theme after this effect, so the picture follows the page itself.
    const themes = new MutationObserver(render);
    themes.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-contrast'] });
    return () => {
      observer.disconnect();
      themes.disconnect();
    };
  }, [
    result,
    dataSource,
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
    <div className="nb-scope w-full" data-source={dataSource === 'SIMULATED' ? 'SIMULATED' : 'RECORDED'}>
      <canvas
        ref={canvasRef}
        role="img"
        aria-label="EOG signal processing comparison waveform canvas"
        data-testid="lab-waveform-canvas"
        style={{ height: `min(${height}px, max(240px, calc(100dvh - 7rem)))`, touchAction: 'pan-y' }}
        className="nb-scope-picture block w-full cursor-crosshair"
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
              <span>
                dH {readout.dH >= 0 ? '+' : ''}
                {readout.dH.toFixed(0)}
              </span>{' '}
              <span>
                dV {readout.dV >= 0 ? '+' : ''}
                {readout.dV.toFixed(0)}
              </span>{' '}
              μV/s
            </>
          ) : (
            <>
              <span className="text-[var(--nb-muted)]">
                Raw {readout.rawH.toFixed(0)}/{readout.rawV.toFixed(0)}
              </span>{' '}
              ·{' '}
              <span>
                Filt {readout.filtH.toFixed(0)}/{readout.filtV.toFixed(0)}
              </span>{' '}
              μV
              {readout.artifact ? (
                <span className="ml-1.5 font-semibold text-[var(--nb-bad)]">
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

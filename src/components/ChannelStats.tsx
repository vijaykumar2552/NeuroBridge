import { unitText } from './visualizer/canvasKit';
import { useEffect, useState } from 'react';
import { useEngine, useEngineSnapshot } from '../engine/react';
import { ChannelSummary, summarize } from '../utils/signalSummary';

const COLUMNS: ReadonlyArray<readonly [keyof ChannelSummary, string]> = [
  ['min', 'Lowest'],
  ['max', 'Highest'],
  ['peakToPeak', 'Range'],
  ['rms', 'RMS'],
];
const REFRESH_MS = 500;

/**
 * Numbers for the part of the signal that the chart shows, twice a second. They are calculated
 * from the filtered samples in the engine's buffer. Without samples there are no numbers.
 */
export function ChannelStats({ seconds, frozen }: { seconds: number; frozen: boolean }) {
  const engine = useEngine();
  const { source, silent } = useEngineSnapshot();
  const [rows, setRows] = useState<{ h: ChannelSummary | null; v: ChannelSummary | null }>({ h: null, v: null });

  useEffect(() => {
    if (frozen) return;
    const read = () => {
      const all = engine.recent(seconds * 1000);
      const start = (all[all.length - 1]?.timeMs ?? 0) - seconds * 1000;
      const samples = all.filter((s) => s.timeMs >= start);
      setRows({ h: summarize(samples.map((s) => s.h)), v: summarize(samples.map((s) => s.v)) });
    };
    read();
    const id = window.setInterval(read, REFRESH_MS);
    return () => window.clearInterval(id);
  }, [engine, frozen, seconds, source]);

  const unit = unitText(source.unit);
  const show = (s: ChannelSummary | null, key: keyof ChannelSummary) => (s && !silent ? s[key].toFixed(1) : '–');
  return (
    <table className="nb-table-stack w-full text-left text-sm">
      <caption className="nb-muted mb-2 text-left text-[0.8125rem] leading-relaxed">
        Filtered signal of the last {seconds} seconds, in {unit}
        {frozen ? ', as frozen' : ''}.
      </caption>
      <thead>
        <tr className="nb-muted text-xs">
          <th scope="col" className="py-2 pr-3 font-medium">
            Channel
          </th>
          {COLUMNS.map(([key, name]) => (
            <th key={key} scope="col" className="py-2 pl-3 text-right font-medium">
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="tabular-nums">
        {(['h', 'v'] as const).map((channel) => (
          <tr key={channel} className="border-t" style={{ borderColor: 'var(--nb-line)' }}>
            <th scope="row" className="py-2.5 pr-3 font-semibold">
              <span className="flex items-center gap-2">
                <span aria-hidden="true" className="h-4 w-1 rounded-full" style={{ background: `var(--nb-channel-${channel})` }} />
                {channel === 'h' ? 'Horizontal' : 'Vertical'}
              </span>
            </th>
            {COLUMNS.map(([key, name]) => (
              <td key={key} data-label={name} className="py-2.5 pl-3 font-mono sm:text-right">
                {show(rows[channel], key)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

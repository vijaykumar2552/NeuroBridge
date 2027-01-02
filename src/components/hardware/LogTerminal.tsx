import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, Copy, Download, Eraser, SquareTerminal } from 'lucide-react';
import type { DeviceController } from '../../device/useNpgLite';
import { LogPart, SEVERITIES, Severity, asEntries, clock, filterLog, logText, mergeLogs } from '../../hardware/hardwareLog';
import { toast } from '../Toaster';
import { Card, downloadText } from '../ui';
import { Hardware, discovery } from './useHardware';

const PARTS: LogPart[] = ['USB', 'Link', 'Protocol', 'Stream', 'Signal'];
/** What was chosen stays while the page is open. */
let kept: { severities: Severity[]; part: LogPart | 'all' } = { severities: ['ERROR', 'WARNING', 'INFO'], part: 'all' };

/** Every event of the hardware since the page was opened, from all places that notice one. None of them is made up. */
export function LogTerminal({ hw, device }: { hw: Hardware; device: DeviceController }) {
  const [chosen, setChosen] = useState(kept);
  const [words, setWords] = useState('');
  const [follow, setFollow] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  const change = (patch: Partial<typeof kept>) => setChosen((c) => (kept = { ...c, ...patch }));

  const { events: usb } = hw.discovery;
  const all = useMemo(
    () => mergeLogs(asEntries(usb, 'USB'), asEntries(device.trace, 'Link', 'DEBUG'), asEntries(device.events, 'Link'), asEntries(hw.findings, 'Signal')),
    [usb, device.trace, device.events, hw.findings]
  );
  const shown = useMemo(() => filterLog(all, new Set(chosen.severities), chosen.part, words), [all, chosen, words]);
  const counts = (s: Severity) => all.filter((e) => e.severity === s).length;

  useLayoutEffect(() => {
    if (follow && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [shown, follow]);
  // Scrolling up to read stops the following, scrolling to the end takes it up again.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const look = () => setFollow(el.scrollHeight - el.scrollTop - el.clientHeight < 24);
    el.addEventListener('scroll', look, { passive: true });
    return () => el.removeEventListener('scroll', look);
  }, []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(logText(shown));
      toast(`${shown.length} lines copied.`);
    } catch {
      toast('The browser did not allow copying. Use “Save log” instead.');
    }
  };
  const save = () => {
    const head = [`NeuroBridge hardware log`, `Saved ${new Date().toISOString()}`, `Shown: ${chosen.severities.join(', ') || 'nothing'}; component: ${chosen.part}${words.trim() ? `; containing “${words.trim()}”` : ''}. ${shown.length} of ${all.length} entries.`, ''];
    downloadText(`neurobridge-hardware-log-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.txt`, `${[...head, logText(shown)].join('\n')}\n`, 'text/plain;charset=utf-8');
    toast('Log saved.');
  };
  const clear = () => {
    discovery.clearEvents();
    device.clearEvents();
    hw.clearFindings();
  };

  return (
    <Card title="Diagnostic log" icon={SquareTerminal} aside={<span className="nb-muted font-mono text-xs tabular-nums" data-testid="hw-log-count">{shown.length} of {all.length} entries</span>}>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <div role="group" aria-label="Severities on show" className="flex flex-wrap gap-2">
          {SEVERITIES.map((s) => (
            <label key={s} className="nb-toggle nb-severity" data-severity={s}>
              <input type="checkbox" checked={chosen.severities.includes(s)} onChange={(e) => change({ severities: e.target.checked ? [...chosen.severities, s] : chosen.severities.filter((x) => x !== s) })} />
              {s}
              <span className="nb-muted font-mono font-normal tabular-nums">{counts(s)}</span>
            </label>
          ))}
        </div>
        <label className="text-xs font-medium">
          <span className="nb-muted mb-1.5 block">Component</span>
          <select className="nb-field !w-auto text-sm" value={chosen.part} onChange={(e) => change({ part: e.target.value as LogPart | 'all' })}>
            <option value="all">All</option>
            {PARTS.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <label className="min-w-36 flex-1 text-xs font-medium sm:max-w-64">
          <span className="nb-muted mb-1.5 block">Containing</span>
          <input type="search" className="nb-field text-sm" value={words} onChange={(e) => setWords(e.target.value)} />
        </label>
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          <button type="button" className="nb-btn nb-btn-small" disabled={!shown.length} onClick={() => void copy()}>
            <Copy className="h-4 w-4" aria-hidden="true" />
            Copy log
          </button>
          <button type="button" className="nb-btn nb-btn-small" disabled={!shown.length} onClick={save}>
            <Download className="h-4 w-4" aria-hidden="true" />
            Save log
          </button>
          <button type="button" className="nb-btn nb-btn-small" disabled={!all.length} onClick={clear}>
            <Eraser className="h-4 w-4" aria-hidden="true" />
            Clear
          </button>
        </div>
      </div>
      <div className="relative">
        <div ref={box} role="log" aria-label="Diagnostic log" aria-live="off" tabIndex={0} className="nb-terminal" data-testid="hw-log">
          {shown.length === 0 ? (
            <p>{all.length ? 'Nothing matches the filters.' : 'No event yet.'}</p>
          ) : (
            shown.map((e, i) => (
              <p key={`${e.at}-${i}`} data-severity={e.severity}>
                <time>{clock(e.at)}</time>
                <b>{e.severity}</b>
                <i>{e.part}</i>
                <span>{e.text}</span>
              </p>
            ))
          )}
        </div>
        {!follow && (
          <button type="button" className="nb-btn nb-btn-small nb-rise !absolute right-4 bottom-3" onClick={() => setFollow(true)}>
            <ArrowDownToLine className="h-4 w-4" aria-hidden="true" />
            To the newest
          </button>
        )}
      </div>
      <p className="nb-muted mt-3 text-[0.8125rem] leading-relaxed">Real events only, oldest first: from Windows, the browser, the connection and the checks of the signal. The simulator writes nothing here. Serial numbers are left out.</p>
    </Card>
  );
}

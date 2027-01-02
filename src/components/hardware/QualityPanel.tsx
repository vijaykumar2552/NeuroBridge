import { AudioWaveform, Cable, ListTree, ScanSearch, ShieldCheck } from 'lucide-react';
import { inputName } from '../../dsp/signalView';
import { useEngineSnapshot } from '../../engine/react';
import { InputQuality, QualityCheck, Verdict, whenText } from '../../hardware/signalQuality';
import type { ViewId } from '../../types';
import { Card, EmptyState, Notice, SourceBadge } from '../ui';
import { inputColor, numberText, unitText } from '../visualizer/canvasKit';
import { GradeMark } from './parts';
import { Hardware, JUDGED_S } from './useHardware';

const TONE: Record<Verdict, { grade: QualityCheck['grade']; line: string }> = {
  none: { grade: 'none', line: 'var(--nb-line-strong)' },
  collecting: { grade: 'none', line: 'var(--nb-line-strong)' },
  clear: { grade: 'ok', line: 'var(--nb-ok)' },
  warning: { grade: 'warn', line: 'var(--nb-warn)' },
  fault: { grade: 'bad', line: 'var(--nb-bad)' },
};
const isWarning = (c: QualityCheck) => c.grade === 'warn' || c.grade === 'bad';

export function QualityPanel({ hw, onNavigate }: { hw: Hardware; onNavigate: (view: ViewId) => void }) {
  const { source } = useEngineSnapshot();
  const { quality } = hw;
  if (quality.verdict === 'none')
    return (
      <Card>
        <EmptyState icon={Cable} title="No signal to check">Connect the board, play a recording or choose the simulator under Device.</EmptyState>
      </Card>
    );
  const checks = [...quality.stream, ...quality.inputs.flatMap((x) => x.checks)];
  const judged = checks.filter((c) => c.grade !== 'unknown').length;
  const found = findings(quality.stream, quality.inputs);
  const { grade, line } = TONE[quality.verdict];
  const unit = unitText(source.unit);
  return (
    <div className="space-y-6">
      {!hw.live && (
        <Notice tone="warn">
          <strong>No hardware is being checked.</strong> {source.kind === 'SIMULATED' ? 'These are generated values of the simulator. The results say nothing about a board, its cable or its inputs.' : 'These are samples of a recording, not of a connected board.'}
        </Notice>
      )}
      <section className="nb-verdict" style={{ '--line': line } as React.CSSProperties} data-testid="hw-verdict" data-verdict={quality.verdict}>
        <div className="flex min-w-0 flex-1 basis-64 items-start gap-3">
          <span className="nb-verdict-mark">
            <GradeMark grade={grade} silent />
          </span>
          <div>
            <h3 className="text-2xl font-bold tracking-[-0.02em]">{quality.title}</h3>
            <p className="nb-muted mt-1 text-sm leading-relaxed">
              {quality.verdict === 'collecting' ? 'At least half a second of samples is needed.' : `${checks.filter(isWarning).length} of ${judged} checks noticed something in the last ${JUDGED_S} seconds.`} No finding is not the same as a good signal: these checks cannot tell whether electrodes are attached.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <SourceBadge kind={source.kind} />
          <button type="button" className="nb-btn" onClick={() => onNavigate('visualizer')}>
            <AudioWaveform className="h-4 w-4" aria-hidden="true" />
            Look at the signal
          </button>
        </div>
      </section>

      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Card title="Findings and their reasons" icon={ScanSearch}>
          {found.length === 0 ? (
            <p className="text-sm">{quality.verdict === 'collecting' ? 'Nothing can be said yet.' : 'None of the checks below passed its limit.'}</p>
          ) : (
            <ul className="space-y-3" data-testid="hw-findings">
              {found.map((f) => (
                <li key={`${f.c.id}${f.c.grade}`} className="nb-finding nb-rise" data-check={f.c.id} data-grade={f.c.grade}>
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                    <GradeMark grade={f.c.grade} />
                    <strong className="font-semibold">{f.c.name}</strong>
                    {f.where.length > 0 && <span className="font-mono text-[0.8125rem]">{f.where.join(', ')}</span>}
                  </p>
                  <p className="mt-1 text-sm leading-relaxed">{f.c.why}</p>
                  <p className="nb-muted mt-1 font-mono text-xs">
                    {f.where.length > 1 ? `${f.where[0]}: ` : ''}
                    {f.c.value} · limit: {f.c.limit}
                    {f.c.when && ` · ${whenText(f.c.when)}`}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Connection and stream" icon={ShieldCheck}>
          <ul className="nb-check-list">
            {quality.stream.map((c) => (
              <li key={c.id} data-check={c.id} data-grade={c.grade}>
                <GradeMark grade={c.grade} silent />
                <span className="font-semibold">{c.name}</span>
                <span className="nb-check-value">{c.value}</span>
                <span className="nb-muted text-xs">Limit: {c.limit}</span>
                {c.grade === 'unknown' && c.why && <span className="nb-muted nb-check-why">{c.why}</span>}
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card title="Inputs, check by check" icon={ListTree}>
        <InputTables inputs={quality.inputs} unit={unit} nameOf={(i) => inputName(source, i)} />
      </Card>
    </div>
  );
}

/** The same finding on several inputs is told once, faults first. */
function findings(stream: QualityCheck[], inputs: InputQuality[]): Array<{ c: QualityCheck; where: string[] }> {
  const groups = new Map<string, { c: QualityCheck; where: string[] }>();
  const add = (c: QualityCheck, where?: string) => {
    if (!isWarning(c)) return;
    const key = `${c.id}|${c.grade}`;
    if (!groups.has(key)) groups.set(key, { c, where: [] });
    if (where) groups.get(key)!.where.push(where);
  };
  stream.forEach((c) => add(c));
  for (const x of inputs) x.checks.forEach((c) => add(c, `CH${x.input + 1}`));
  return [...groups.values()].sort((a, b) => Number(b.c.grade === 'bad') - Number(a.c.grade === 'bad'));
}

const NUMBERS = [['Minimum', 'min'], ['Maximum', 'max'], ['Mean', 'mean'], ['RMS', 'rms'], ['Deviation', 'deviation'], ['Peak to peak', 'peakToPeak']] as const;

function InputTables({ inputs, unit, nameOf }: { inputs: InputQuality[]; unit: string; nameOf: (input: number) => { id: string; role: string | null } }) {
  const columns = inputs.find((x) => x.checks.length)?.checks.filter((c) => c.id !== 'jump') ?? [];
  const head = (x: InputQuality) => {
    const { id, role } = nameOf(x.input);
    return (
      <th scope="row" className="py-2.5 pr-3 font-semibold whitespace-nowrap">
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="h-4 w-1 rounded-full" style={{ background: `var(${inputColor(x.input)})` }} />
          {id}
          {role && <span className="nb-muted font-normal">{role}</span>}
        </span>
      </th>
    );
  };
  return (
    <div className="@container space-y-6">
      <table className="nb-table-blocks w-full text-left text-sm" data-testid="hw-matrix">
        <caption className="nb-muted mb-2 text-left text-[0.8125rem]">What was found, with the value of every check. The limits stand below the names.</caption>
        <thead>
          <tr className="text-xs">
            <th scope="col" className="nb-muted py-2 pr-3 align-bottom font-medium">Input</th>
            {columns.map((c) => (
              <th key={c.id} scope="col" className="py-2 pl-4 align-bottom font-semibold">
                {c.name}
                <span className="nb-muted block font-normal">{c.limit}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {inputs.map((x) => (
            <tr key={x.input} className="border-t align-top" style={{ borderColor: 'var(--nb-line)' }}>
              {head(x)}
              {columns.map((column) => {
                const c = x.checks.find((y) => y.id === column.id);
                return (
                  <td key={column.id} data-label={column.name} data-grade={c?.grade ?? 'none'} className="py-2.5 pl-4">
                    {c ? (
                      <span className="flex items-start gap-1.5">
                        <GradeMark grade={c.grade} silent />
                        <span className="font-mono text-xs tabular-nums">{c.value}</span>
                      </span>
                    ) : (
                      '–'
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <table className="nb-table-blocks w-full text-left text-sm">
        <caption className="nb-muted mb-2 text-left text-[0.8125rem]">
          Received samples of the last {JUDGED_S} seconds, before any filter, in {unit}.{unit === 'counts' ? ' The amplification of the board is not known, so they are not turned into microvolts.' : ''}
        </caption>
        <thead>
          <tr className="nb-muted text-xs">
            <th scope="col" className="py-2 pr-3 font-medium">Input</th>
            {NUMBERS.map(([label]) => (
              <th key={label} scope="col" className="py-2 pl-3 text-right font-medium">{label}</th>
            ))}
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {inputs.map((x) => (
            <tr key={x.input} className="border-t" style={{ borderColor: 'var(--nb-line)' }}>
              {head(x)}
              {NUMBERS.map(([label, key]) => (
                <td key={label} data-label={label} className="py-2.5 pl-3 text-right font-mono">{x.numbers ? numberText(x.numbers[key]) : '–'}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

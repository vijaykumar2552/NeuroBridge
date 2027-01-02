import type { ReactNode } from 'react';
import { Check, CircleDashed, Lock, LoaderCircle, TriangleAlert, X } from 'lucide-react';
import type { StepState } from '../../hardware/connectionSteps';
import type { Grade } from '../../hardware/signalQuality';

/** Where a value comes from. Written beside every value, so that nothing assumed can pass for something measured. */
export type Origin = 'measured' | 'board' | 'windows' | 'browser' | 'protocol' | 'kept' | 'none';
const ORIGIN: Record<Origin, string> = {
  measured: 'measured',
  board: 'from the board',
  windows: 'from Windows',
  browser: 'from the browser',
  protocol: 'by definition',
  kept: 'kept from earlier',
  none: 'not known',
};

export function OriginTag({ from }: { from: Origin }) {
  return (
    <span className="nb-origin" data-from={from}>
      {ORIGIN[from]}
    </span>
  );
}

export function Reading({ label, from, children, note }: { label: string; from: Origin; children: ReactNode; note?: string }) {
  return (
    <div className="nb-fact-row">
      <dt>{label}</dt>
      <dd>
        <span className="nb-fact-value">{children}</span>
        <OriginTag from={from} />
        {note && <span className="nb-fact-note">{note}</span>}
      </dd>
    </div>
  );
}

const STEP = {
  pending: { icon: CircleDashed, word: 'Pending', ink: 'var(--nb-muted)' },
  running: { icon: LoaderCircle, word: 'Running', ink: 'var(--nb-accent-ink)' },
  passed: { icon: Check, word: 'Passed', ink: 'var(--nb-ok)' },
  failed: { icon: X, word: 'Failed', ink: 'var(--nb-bad)' },
  blocked: { icon: Lock, word: 'Blocked', ink: 'var(--nb-muted)' },
} satisfies Record<StepState, unknown>;
export const stepWord = (s: StepState) => STEP[s].word;

export function StepIcon({ state, className = 'h-4 w-4' }: { state: StepState; className?: string }) {
  const { icon: Icon, ink } = STEP[state];
  return <Icon key={state} className={`${className} shrink-0 ${state === 'running' ? 'nb-spin' : 'nb-pop'}`} strokeWidth={state === 'passed' || state === 'failed' ? 2.8 : 2} style={{ color: ink }} aria-hidden="true" />;
}
export function StepWord({ state }: { state: StepState }) {
  return (
    <span className="font-mono text-xs font-semibold" style={{ color: STEP[state].ink }}>
      {STEP[state].word}
    </span>
  );
}

const GRADE = {
  none: { icon: CircleDashed, word: '–', ink: 'var(--nb-muted)' },
  unknown: { icon: CircleDashed, word: 'Not judged', ink: 'var(--nb-muted)' },
  ok: { icon: Check, word: 'Nothing found', ink: 'var(--nb-ok)' },
  warn: { icon: TriangleAlert, word: 'Warning', ink: 'var(--nb-warn)' },
  bad: { icon: X, word: 'Fault', ink: 'var(--nb-bad)' },
} satisfies Record<Grade, unknown>;
export function GradeMark({ grade, silent = false }: { grade: Grade; silent?: boolean }) {
  const { icon: Icon, word, ink } = GRADE[grade];
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap" style={{ color: ink }}>
      <Icon className="h-4 w-4 shrink-0" strokeWidth={2.4} aria-hidden="true" />
      <span className={silent ? 'sr-only' : undefined}>{word}</span>
    </span>
  );
}

export const whole = (n: number) => n.toLocaleString('en-US');
export function bytesText(n: number): string {
  return n < 10_000 ? `${whole(Math.round(n))} B` : n < 1_000_000 ? `${(n / 1000).toFixed(1)} kB` : `${(n / 1_000_000).toFixed(2)} MB`;
}

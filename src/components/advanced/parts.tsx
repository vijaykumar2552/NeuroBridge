import { ReactNode, useId, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { AppSettings, DEFAULT_SETTINGS } from '../../utils/storage';
import { DiagnosticEvent } from '../../utils/diagnostics';
import { ConnectionTone } from '../NpgLitePanel';
import { toast } from '../Toaster';
import { ConfirmDialog, Range, Switch } from '../ui';

export interface SettingsProps {
  settings: AppSettings;
  update: (patch: Partial<AppSettings>) => void;
}

const TAGS = {
  development: { text: 'Development', color: 'var(--nb-warn)' },
  measured: { text: 'Set by calibration', color: 'var(--nb-muted)' },
  fixed: { text: 'Fixed', color: 'var(--nb-muted)' },
  unavailable: { text: 'Not available', color: 'var(--nb-muted)' },
} as const;

export function Tag({ kind }: { kind: keyof typeof TAGS }) {
  const { text, color } = TAGS[kind];
  return (
    <span className="rounded-md border px-1.5 py-0.5 text-xs leading-none font-semibold whitespace-nowrap" style={{ color, borderColor: color }}>
      {text}
    </span>
  );
}

/** Separates the settings of a card by fine lines. */
export function SettingList({ children }: { children: ReactNode }) {
  return <div className="nb-settings">{children}</div>;
}

/** One setting: name, explanation, control, and a way back to the standard value. */
export function Setting({
  name,
  help,
  tag,
  children,
  reset,
}: {
  name: string;
  help: ReactNode;
  tag?: keyof typeof TAGS;
  children?: ReactNode;
  /** Undefined for things that cannot be changed here. */
  reset?: { isStandard: boolean; run: () => void; locked?: boolean };
}) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="grid grid-cols-[minmax(0,1fr)_2.75rem] items-center gap-x-3 gap-y-3 py-4 md:gap-x-6 md:grid-cols-[minmax(0,1fr)_minmax(0,19rem)_2.75rem]">
      <div className={`min-w-0 ${reset ? '' : 'col-span-2 md:col-span-1'}`}>
        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
          <span id={id}>{name}</span>
          {tag && <Tag kind={tag} />}
        </p>
        <p className="nb-muted mt-1 max-w-[62ch] text-[0.8125rem] leading-relaxed">{help}</p>
      </div>
      <div className={`col-span-2 row-start-2 min-w-0 md:col-start-2 md:row-start-1 ${reset ? 'md:col-span-1' : ''}`}>{children}</div>
      {reset && (
        <button
          type="button"
          className="nb-btn nb-btn-quiet col-start-2 row-start-1 self-start justify-self-end !px-3 md:col-start-3 md:self-center"
          aria-label={`Reset ${name} to standard`}
          data-tip={reset.isStandard ? 'Standard value' : 'Reset to standard'}
          data-tip-side="left"
          disabled={reset.isStandard || reset.locked}
          onClick={() => {
            reset.run();
            toast(`${name}: standard value restored.`);
          }}
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/** Standard-value button for one or more keys of the settings. */
export function resetOf({ settings, update }: SettingsProps, ...keys: Array<keyof AppSettings>) {
  return {
    isStandard: keys.every((k) => settings[k] === DEFAULT_SETTINGS[k]),
    run: () => update(Object.fromEntries(keys.map((k) => [k, DEFAULT_SETTINGS[k]])) as Partial<AppSettings>),
  };
}

export function SliderControl({
  name,
  value,
  range,
  format,
  onChange,
}: {
  name: string;
  value: number;
  range: { min: number; max: number; step: number };
  format: (v: number) => string;
  onChange: (v: number) => void;
}) {
  return (
    <div>
      <p className="text-right font-mono text-sm font-medium tabular-nums" aria-hidden="true">
        {format(value)}
      </p>
      <Range {...range} value={value} aria-label={name} aria-valuetext={format(value)} onChange={(e) => onChange(Number(e.target.value))} />
      <p className="nb-muted flex justify-between font-mono text-xs tabular-nums" aria-hidden="true">
        <span>{format(range.min)}</span>
        <span>{format(range.max)}</span>
      </p>
    </div>
  );
}

export function ChoiceControl({ name, value, options, onChange }: { name: string; value: number | string; options: ReadonlyArray<readonly [number | string, string]>; onChange: (v: string) => void }) {
  return (
    <select className="nb-field" aria-label={name} value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map(([v, text]) => (
        <option key={v} value={v}>
          {text}
        </option>
      ))}
    </select>
  );
}

export function SwitchControl({ name, checked, disabled, describedBy, onChange }: { name: string; checked: boolean; disabled?: boolean; describedBy?: string; onChange: (on: boolean) => void }) {
  return <Switch label="" ariaLabel={name} checked={checked} disabled={disabled} describedBy={describedBy} onChange={onChange} />;
}

export function ValueText({ children }: { children: ReactNode }) {
  return <p className="font-mono text-sm font-medium tabular-nums md:text-right">{children}</p>;
}

/** Restores several settings after asking. */
export function ResetSection({ keys, settings, update, what }: SettingsProps & { keys: Array<keyof AppSettings>; what: string }) {
  const [asking, setAsking] = useState(false);
  const { isStandard, run } = resetOf({ settings, update }, ...keys);
  return (
    <>
      <button type="button" className="nb-btn nb-btn-small" disabled={isStandard} onClick={() => setAsking(true)}>
        <RotateCcw className="h-4 w-4" aria-hidden="true" />
        Reset section
      </button>
      {asking && (
        <ConfirmDialog
          title={`Reset ${what}?`}
          action="Reset to standard"
          onCancel={() => setAsking(false)}
          onConfirm={() => {
            run();
            setAsking(false);
            toast('Standard values restored.');
          }}
        >
          Every setting in this section goes back to its standard value. Messages, recordings and calibrations stay as they are.
        </ConfirmDialog>
      )}
    </>
  );
}

/** Facts in two columns. */
export function Facts({ rows }: { rows: ReadonlyArray<readonly [string, ReactNode]> }) {
  return (
    <dl className="nb-settings text-sm">
      {rows.map(([name, value]) => (
        <div key={name} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-0.5 py-2.5">
          <dt className="nb-muted">{name}</dt>
          <dd className="min-w-0 font-medium break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

const TONE: Record<ConnectionTone, string> = {
  idle: 'var(--nb-line-strong)',
  busy: 'var(--nb-warn)',
  ok: 'var(--nb-accent)',
  warn: 'var(--nb-warn)',
  bad: 'var(--nb-bad)',
};

/** Shape and words carry the state; colour only supports them. */
export function StatusLight({ tone }: { tone: ConnectionTone }) {
  return (
    <span aria-hidden="true" className="relative inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border-2 transition-colors duration-200" style={{ borderColor: TONE[tone] }}>
      {tone !== 'idle' && <span className={`h-1.5 w-1.5 transition-colors duration-200 ${tone === 'bad' ? '' : 'rounded-full'}`} style={{ background: TONE[tone] }} />}
    </span>
  );
}

const EVENT_WORD = { info: 'Info', ok: 'OK', warn: 'Note', bad: 'Problem' } as const;
const EVENT_COLOR = { info: 'var(--nb-muted)', ok: 'var(--nb-accent-ink)', warn: 'var(--nb-warn)', bad: 'var(--nb-bad)' } as const;

export function EventList({ events, label, empty }: { events: DiagnosticEvent[]; label: string; empty: string }) {
  if (events.length === 0) return <p className="nb-muted text-sm">{empty}</p>;
  return (
    <ol tabIndex={0} aria-label={label} className="nb-settings max-h-72 overflow-y-auto pr-2 text-sm">
      {events
        .map((e, i) => (
          <li key={i} className="grid grid-cols-[4.75rem_4.25rem_minmax(0,1fr)] gap-2 py-2">
            <span className="nb-muted font-mono text-xs leading-5 tabular-nums">{new Date(e.at).toLocaleTimeString([], { hour12: false })}</span>
            <span className="text-xs leading-5 font-semibold" style={{ color: EVENT_COLOR[e.tone] }}>
              {EVENT_WORD[e.tone]}
            </span>
            <span className="leading-5 break-words">{e.text}</span>
          </li>
        ))
        .reverse()}
    </ol>
  );
}

export const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
export const millis = (ms: number) => `${Math.round(ms)} ms`;
export const dateTime = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

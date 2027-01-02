import { CSSProperties, InputHTMLAttributes, ReactNode, createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, CircleAlert, CircuitBoard, CircleCheck, CircleX, FlaskConical, History, Info, LucideIcon, Radio, TriangleAlert, Unplug } from 'lucide-react';
import { GestureCommand, QualityTier, SourceKind } from '../engine/types';
import { fadeOutCopy, useArrivingIcon, useGlide } from '../motion';
import type { ViewId } from '../types';
import { iconOf } from '../navigation';
import type { ConnectionTone } from './connectionStatus';
import { GestureHints } from './EyeGlyph';

type Icon = LucideIcon;

/** The screen that is open, for the symbol beside its heading. */
export const ViewContext = createContext<ViewId>('dashboard');

export function PageHeader({
  title,
  description,
  actions,
  hints,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  hints?: Array<[GestureCommand | 'look', string]>;
}) {
  const view = useContext(ViewContext);
  const icon = useArrivingIcon();
  const Icon = view === 'dashboard' ? null : iconOf(view);
  return (
    <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div className="flex min-w-0 items-start gap-4">
      {Icon && (
        <span ref={icon} aria-hidden="true" className="nb-icon nb-icon-solid nb-title-icon max-sm:hidden">
          <Icon className="h-7 w-7" />
        </span>
      )}
      <div className="min-w-0 space-y-2">
        <h2 className="text-[1.75rem] leading-[1.15] font-bold tracking-[-0.028em] text-balance sm:text-[2.125rem]">{title}</h2>
        {description && <p className="nb-muted max-w-[68ch] text-[0.9375rem] leading-relaxed">{description}</p>}
        {hints && <GestureHints hints={hints} />}
      </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 lg:max-w-[55%] lg:shrink-0 lg:justify-end">{actions}</div>}
    </header>
  );
}

/** Follows a media query. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (changed) => {
      const media = window.matchMedia(query);
      media.addEventListener('change', changed);
      return () => media.removeEventListener('change', changed);
    },
    () => window.matchMedia(query).matches
  );
}

/** Inside, cards on a phone show only their title until they are opened. The first one starts open. */
const Folding = createContext(false);
export function FoldingCards({ children }: { children: ReactNode }) {
  return <Folding.Provider value={useMedia('(max-width: 639px)')}>{children}</Folding.Provider>;
}

export const useFolding = () => useContext(Folding);

export function Card({
  title,
  icon: Icon,
  aside,
  children,
  className = '',
}: {
  title?: string;
  icon?: LucideIcon | ((props: { className?: string }) => ReactNode);
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const id = useId();
  const folding = useContext(Folding) && title !== undefined;
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (folding && box.current?.closest('.nb-view')?.querySelector('[data-folding]') === box.current) setOpen(true);
  }, [folding]);

  if (folding)
    return (
      <section ref={box} data-folding className={`nb-card ${className}`} aria-labelledby={id}>
        <h3 id={id} className="text-[0.9375rem] font-semibold">
          <button type="button" aria-expanded={open} aria-controls={`${id}-body`} onClick={() => setOpen((v) => !v)} className="flex min-h-14 w-full items-center gap-3 px-4 text-left">
            {Icon && (
              <span className="nb-icon">
                <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
            )}
            <span className="flex-1">{title}</span>
            <ChevronDown className={`nb-muted h-5 w-5 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
        </h3>
        {/* Kept in the page while closed, so nothing that was entered is lost. */}
        <div id={`${id}-body`} hidden={!open} className="px-4 pb-4">
          {aside && <div className="mb-4 flex flex-wrap items-center gap-2">{aside}</div>}
          {children}
        </div>
      </section>
    );

  return (
    <section data-rise="" className={`nb-card p-4 sm:p-5 ${className}`} aria-labelledby={title ? id : undefined}>
      {title && (
        <div className="mb-4 flex min-h-9 flex-wrap items-center justify-between gap-2">
          <h3 id={id} className="flex items-center gap-3 text-base font-semibold tracking-[-0.01em]">
            {Icon && (
              <span className="nb-icon">
                <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
            )}
            {title}
          </h3>
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

/** Says what is missing and what to do about it. */
export function EmptyState({ icon: Icon, title, children, action }: { icon: Icon; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
      <span className="nb-icon nb-icon-large nb-tone-idle mb-2">
        <Icon className="h-6 w-6" strokeWidth={1.6} aria-hidden="true" />
      </span>
      <p className="text-[0.9375rem] font-semibold">{title}</p>
      {children && <p className="nb-muted max-w-[46ch] text-sm leading-relaxed">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
  describedBy,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<readonly [T, string]>;
  onChange: (value: T) => void;
  disabled?: boolean;
  /** Id of a text that explains it, for example why it is disabled. */
  describedBy?: string;
}) {
  const ref = useGlide<HTMLDivElement>(`${value}|${options.map((o) => o[1]).join('|')}`, '[aria-pressed="true"]');
  return (
    <div
      ref={ref}
      role="group"
      aria-label={label}
      aria-describedby={describedBy}
      className={`relative inline-flex max-w-full flex-wrap gap-1 rounded-xl p-1 ${options.length === 4 ? 'max-sm:grid max-sm:grid-cols-2' : 'max-sm:flex'}`}
      style={{ background: 'var(--nb-sunken)', border: '1px solid var(--nb-line)' }}
    >
      <span data-glide aria-hidden="true" className="rounded-lg" style={{ background: 'var(--nb-accent-soft)', boxShadow: 'inset 0 0 0 1.5px var(--nb-accent)', opacity: 0 }} />
      {options.map(([id, text]) => (
        <button
          key={id}
          type="button"
          aria-pressed={value === id}
          disabled={disabled}
          onClick={() => onChange(id)}
          className="relative min-h-[max(38px,var(--nb-target))] min-w-[var(--nb-target)] rounded-lg px-3.5 text-sm font-semibold transition-colors disabled:opacity-50 hover:text-[var(--nb-ink)] max-sm:flex-auto max-sm:px-2.5"
          style={{ color: value === id ? 'var(--nb-accent-ink)' : 'var(--nb-muted)' }}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/** Four bars that move while the voice speaks. The words beside them say so too. */
export function VoiceBars() {
  return (
    <span className="nb-voice" aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}

/**
 * Three quiet waves for a place where the voice speaks. They show that it speaks, not how it
 * sounds: the browser does not hand out the sound. Only shown after the voice has reported its start.
 */
export function VoiceWave() {
  return (
    <span className="nb-wave" aria-hidden="true">
      {[14, 9, 5].map((height, i) => (
        <svg key={height} viewBox="0 0 400 40" preserveAspectRatio="none">
          <path
            d={`M0 20${Array.from({ length: 8 }, (_, k) => `Q${k * 50 + 25} ${20 + (k % 2 ? height : -height) * 1.3} ${(k + 1) * 50} 20`).join('')}`}
            fill="none"
            stroke={i === 1 ? 'var(--nb-channel-v)' : 'var(--nb-channel-h)'}
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      ))}
    </span>
  );
}

/** Time that runs out, as a ring. The time itself is measured elsewhere, this only shows it. Restart it with `key`. */
export function TimeRing({ ms, className = 'h-10 w-10', color = 'var(--nb-accent-ink)', children }: { ms: number | null; className?: string; color?: string; children?: ReactNode }) {
  return (
    <span aria-hidden="true" className={`relative inline-flex shrink-0 items-center justify-center ${className}`}>
      <svg viewBox="0 0 40 40" className="absolute inset-0 h-full w-full -rotate-90">
        <circle cx="20" cy="20" r="17" fill="none" stroke="var(--nb-control-line)" strokeWidth="3.5" />
        {ms !== null && <circle className="nb-ring" cx="20" cy="20" r="17" pathLength={1} fill="none" stroke={color} strokeWidth="3.5" strokeLinecap="round" style={{ animationDuration: `${ms}ms` }} />}
      </svg>
      {children}
    </span>
  );
}

/** Where a short procedure stands: done, now, still to come. Decoration beside words that say the same. */
export function Stepper({ steps, at, className = '' }: { steps: readonly string[]; at: number; className?: string }) {
  return (
    <ol aria-hidden="true" className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold ${className}`}>
      {steps.map((step, i) => (
        <li key={step} className="flex items-center gap-2 transition-colors duration-200" style={{ color: i === at ? 'var(--nb-accent-ink)' : 'var(--nb-muted)' }}>
          {i > 0 && <span className="h-px w-4" style={{ background: 'var(--nb-line-strong)' }} />}
          <span
            className="flex h-5 w-5 items-center justify-center rounded-full border font-mono transition-colors duration-200"
            style={
              i < at
                ? { background: 'var(--nb-ok-soft)', borderColor: 'var(--nb-ok)', color: 'var(--nb-ok)' }
                : i === at
                  ? { background: 'var(--nb-accent)', borderColor: 'var(--nb-accent)', color: 'var(--nb-on-accent)' }
                  : { borderColor: 'var(--nb-line-strong)' }
            }
          >
            {i < at ? <Check className="h-3 w-3" strokeWidth={3} /> : i + 1}
          </span>
          {step}
        </li>
      ))}
    </ol>
  );
}

export function Switch({ label, ariaLabel, checked, disabled, describedBy, onChange }: { label: string; ariaLabel?: string; checked: boolean; disabled?: boolean; describedBy?: string; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={ariaLabel ?? label}
      aria-checked={checked}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="inline-flex min-h-[44px] items-center gap-2.5 rounded-lg px-2 text-sm font-semibold disabled:opacity-50"
    >
      <span
        aria-hidden="true"
        className="relative h-6 w-11 shrink-0 rounded-full border-2 transition-colors duration-200"
        style={{
          background: checked ? 'var(--nb-accent)' : 'var(--nb-sunken)',
          borderColor: checked ? 'var(--nb-accent)' : 'var(--nb-line-strong)',
        }}
      >
        <span
          className="absolute top-1/2 left-0.5 flex h-4 w-4 items-center justify-center rounded-full transition-transform duration-200 ease-[cubic-bezier(0.2,0.8,0.2,1)]"
          style={{
            background: checked ? 'var(--nb-on-accent)' : 'var(--nb-line-strong)',
            transform: `translate(${checked ? '20px' : '0'}, -50%)`,
          }}
        >
          <Check className="h-3 w-3 transition-opacity" strokeWidth={3.5} style={{ color: 'var(--nb-accent)', opacity: checked ? 1 : 0 }} />
        </span>
      </span>
      {label}
      <span className="nb-muted w-6 text-left text-xs font-medium">{checked ? 'On' : 'Off'}</span>
    </button>
  );
}

/** A slider whose track is filled up to its value. */
export function Range({ className = '', ...input }: InputHTMLAttributes<HTMLInputElement> & { min: number; max: number; value: number }) {
  const fill = ((input.value - input.min) / (input.max - input.min)) * 100;
  return <input {...input} type="range" className={`nb-range ${className}`} style={{ '--fill': `${fill}%` } as CSSProperties} />;
}

export function RangeField({
  label,
  value,
  display,
  min,
  max,
  step,
  hint,
  onChange,
}: {
  label: string;
  value: number;
  display: string;
  min: number;
  max: number;
  step: number;
  hint?: string;
  onChange: (value: number) => void;
}) {
  const id = useId();
  return (
    <div>
      <div className="flex items-center justify-between gap-3 text-sm">
        <label htmlFor={id} className="font-medium">
          {label}
        </label>
        <output htmlFor={id} className="nb-muted font-mono text-xs tabular-nums">
          {display}
        </output>
      </div>
      <Range
        id={id}
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={display}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      {hint && <p className="nb-muted mt-0.5 text-xs leading-relaxed">{hint}</p>}
    </div>
  );
}

const NOTICE = {
  info: { icon: Info, line: 'var(--nb-accent-ink)' },
  ok: { icon: CircleCheck, line: 'var(--nb-ok)' },
  warn: { icon: TriangleAlert, line: 'var(--nb-warn)' },
  bad: { icon: CircleAlert, line: 'var(--nb-bad)' },
} as const;

export function Notice({ tone = 'info', live, children, action }: { tone?: keyof typeof NOTICE; live?: 'polite' | 'assertive'; children: ReactNode; action?: ReactNode }) {
  const { icon: Icon, line } = NOTICE[tone];
  return (
    <div
      role={live === 'assertive' ? 'alert' : live === 'polite' ? 'status' : undefined}
      data-tone={tone}
      className="nb-notice nb-rise flex flex-wrap items-start justify-between gap-3 py-3 pr-4 pl-[1.125rem]"
      style={{ '--tone': line } as CSSProperties}
    >
      <div className={`flex min-w-0 flex-1 items-start gap-3 ${action ? 'basis-60' : ''}`}>
        <span className="nb-notice-icon" aria-hidden="true">
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0">{children}</div>
      </div>
      {action}
    </div>
  );
}

/** Why the mains filter cannot be changed now. */
export function MainsFilterLocked({ id }: { id: string }) {
  return (
    <div id={id} className="my-3">
      <Notice tone="info" live="polite">
        <strong>Locked while recording.</strong> The mains filter cannot be changed until the recording is stopped, so that all of it is filtered the same way.
      </Notice>
    </div>
  );
}

export const SOURCE_ICON: Record<SourceKind, Icon> = { SIMULATED: FlaskConical, RECORDED: History, LIVE: Radio, DISCONNECTED: Unplug };
export const SOURCE_TEXT: Record<SourceKind, string> = {
  SIMULATED: 'Simulated',
  RECORDED: 'Recording',
  LIVE: 'Live device',
  DISCONNECTED: 'No source',
};

/** The one place that names a signal source, so the wording is the same everywhere. */
export function SourceBadge({ kind }: { kind: SourceKind }) {
  const tone =
    kind === 'LIVE'
      ? { background: 'var(--nb-ok-soft)', color: 'var(--nb-ok)', borderColor: 'var(--nb-ok)' }
      : kind === 'SIMULATED'
        ? { background: 'var(--nb-warn-soft)', color: 'var(--nb-warn)', borderColor: 'var(--nb-warn)' }
        : { background: 'var(--nb-sunken)', color: 'var(--nb-ink)', borderColor: 'var(--nb-line-strong)' };
  const Icon = SOURCE_ICON[kind];
  return (
    <span
      data-testid="source-badge"
      data-source={kind}
      className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition-colors duration-200"
      style={tone}
    >
      <Icon key={kind} className="nb-pop h-3.5 w-3.5" aria-hidden="true" />
      {SOURCE_TEXT[kind]}
    </span>
  );
}

/** What a recording was made from. */
export const ORIGIN_TEXT = { SIMULATED: 'from the simulator', LIVE: 'from a device', UNKNOWN: 'origin unknown' } as const;

const TONE: Record<ConnectionTone, string> = {
  idle: 'var(--nb-line-strong)',
  busy: 'var(--nb-warn)',
  ok: 'var(--nb-ok)',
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

const QUALITY_TEXT: Record<QualityTier, string> = { good: 'Good signal', fair: 'Fair signal', poor: 'Poor signal', none: 'No signal' };

/**
 * `silent`: the device is connected but sends nothing, which is worse than a signal that cannot be judged yet.
 * `bench`: a board without electrodes. Its noise can pass every check, but nothing in it is a good eye signal.
 */
export function QualityBadge({ tier, silent = false, bench = false }: { tier: QualityTier; silent?: boolean; bench?: boolean }) {
  if (bench && tier === 'good')
    return (
      <span className="nb-muted inline-flex items-center gap-1.5 text-sm font-semibold whitespace-nowrap">
        <CircuitBoard className="h-4 w-4" aria-hidden="true" />
        Bench signal
      </span>
    );
  const Icon = tier === 'good' ? CircleCheck : tier === 'fair' ? TriangleAlert : CircleX;
  const color = tier === 'good' ? 'var(--nb-ok)' : tier === 'fair' ? 'var(--nb-warn)' : tier === 'poor' || silent ? 'var(--nb-bad)' : 'var(--nb-muted)';
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-semibold whitespace-nowrap transition-colors duration-200" style={{ color }}>
      <Icon className="h-4 w-4" aria-hidden="true" />
      {silent ? 'No data' : QUALITY_TEXT[tier]}
    </span>
  );
}

/** Native modal dialog: focus stays inside, Escape closes, the page behind is inert. */
export function Dialog({ title, onClose, children, top }: { title: string; onClose: () => void; children: ReactNode; /** Held at the top, for a dialog whose height changes while it is used. */ top?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const el = ref.current;
    const before = document.activeElement as HTMLElement | null;
    if (el && !el.open) el.showModal();
    return () => {
      if (el) fadeOutCopy(el);
      el?.close();
      before?.focus?.();
    };
  }, []);
  // Not where it is used: there it would be the last item of the column. The item before it would get the
  // gap between two items, and at the end of a screen everything would jump when it opens and closes.
  return createPortal(
    <dialog
      ref={ref}
      className={`nb-dialog ${top ? 'nb-dialog-top' : ''}`}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        // Only a click beside the dialog closes it, not one on its own margin.
        // A button pressed by keyboard reports position 0, 0, which is no click beside it.
        if (e.target !== e.currentTarget) return;
        const r = e.currentTarget.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) onClose();
      }}
    >
      <h3 id={id} className="text-2xl leading-tight font-bold tracking-[-0.022em]">
        {title}
      </h3>
      {children}
    </dialog>,
    document.body
  );
}

export function Stat({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return (
    <div className="nb-stat">
      <dt className="nb-muted text-xs font-medium">{label}</dt>
      <dd className="mt-1 font-mono text-[1.0625rem] font-medium break-words tabular-nums">{value}</dd>
      {note && <dd className="nb-muted text-xs">{note}</dd>}
    </div>
  );
}

export function downloadText(fileName: string, content: string, type = 'text/csv;charset=utf-8'): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoking at once can cancel the download in some browsers.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * For the button that says yes. The second tap of a quick double tap is ignored: it was
 * meant for what lay under the finger before the question appeared there.
 */
export const deliberate = (run: () => void) => (e: { detail: number }) => {
  if (e.detail < 2) run();
};

/** Asks before something that cannot be undone. Cancel has the focus. */
export function ConfirmDialog({ title, action, onConfirm, onCancel, children }: { title: string; action: string; onConfirm: () => void; onCancel: () => void; children: ReactNode }) {
  return (
    <Dialog title={title} onClose={onCancel}>
      <div className="my-4 leading-relaxed">{children}</div>
      <div className="nb-answers">
        <button type="button" className="nb-btn" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="nb-btn nb-btn-danger" onClick={deliberate(onConfirm)}>
          {action}
        </button>
      </div>
    </Dialog>
  );
}

/** One part of the picture that can be shown or hidden. The line has the look it has in the chart. */
export function Trace({ checked, onChange, color, dashed, children }: { checked: boolean; onChange: (on: boolean) => void; color?: string; dashed?: boolean; children: ReactNode }) {
  return (
    <label className="nb-toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {/* On a phone there is no room beside the words, so the line goes below them. */}
      <span className="flex min-w-0 items-center gap-2 max-sm:flex-col-reverse max-sm:items-start max-sm:gap-1">
        {color && (
          <svg width="16" height="4" aria-hidden="true" className="shrink-0">
            <line x1="0" x2="16" y1="2" y2="2" stroke={color} strokeWidth="2.5" strokeDasharray={dashed ? '4 2' : undefined} />
          </svg>
        )}
        <span>{children}</span>
      </span>
    </label>
  );
}

/** One fact in the head of the instrument. */
export function Fact({ label, children, tone }: { label: string; children: ReactNode; tone?: string }) {
  return (
    <div>
      <dt className="nb-muted text-xs font-medium">{label}</dt>
      <dd className="mt-0.5 flex items-center gap-2 font-mono text-sm font-medium tabular-nums" style={{ color: tone }}>
        {children}
      </dd>
    </div>
  );
}

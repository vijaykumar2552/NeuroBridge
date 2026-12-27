import { CSSProperties, InputHTMLAttributes, ReactNode, createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Check, ChevronDown, CircleAlert, CircleCheck, CircleX, FlaskConical, History, Info, LucideIcon, Radio, TriangleAlert, Unplug } from 'lucide-react';
import { GestureCommand, QualityTier, SourceKind } from '../engine/types';
import { fadeOutCopy, useGlide } from '../motion';
import { GestureHints } from './EyeGlyph';

type Icon = LucideIcon;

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
  return (
    <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0 space-y-2">
        <h2 className="text-[1.625rem] leading-tight font-bold tracking-[-0.02em] sm:text-[1.875rem]">{title}</h2>
        {description && <p className="nb-muted max-w-[68ch] text-[0.9375rem] leading-relaxed">{description}</p>}
        {hints && <GestureHints hints={hints} />}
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
          <button type="button" aria-expanded={open} aria-controls={`${id}-body`} onClick={() => setOpen((v) => !v)} className="flex min-h-14 w-full items-center gap-2.5 px-4 text-left">
            {Icon && (
              <span style={{ color: 'var(--nb-accent-ink)' }}>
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
    <section className={`nb-card p-4 sm:p-5 ${className}`} aria-labelledby={title ? id : undefined}>
      {title && (
        <div className="mb-4 flex min-h-9 flex-wrap items-center justify-between gap-2">
          <h3 id={id} className="flex items-center gap-2.5 text-[0.9375rem] font-semibold">
            {Icon && (
              <span style={{ color: 'var(--nb-accent-ink)' }}>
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
      <Icon className="nb-muted mb-1 h-7 w-7" strokeWidth={1.5} aria-hidden="true" />
      <p className="text-[0.9375rem] font-semibold">{title}</p>
      {children && <p className="nb-muted max-w-[46ch] text-sm leading-relaxed">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/** Shapes of the coming screen, shown while its code loads. */
export function ScreenSkeleton() {
  return (
    <div>
      <div role="status">
        <span className="sr-only">Loading…</span>
        <div aria-hidden="true" className="space-y-6">
          <div className="nb-skeleton h-9 w-56" />
          <div className="nb-skeleton h-72" />
          <div className="grid gap-6 md:grid-cols-2">
            <div className="nb-skeleton h-44" />
            <div className="nb-skeleton h-44" />
          </div>
        </div>
      </div>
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
      className="relative inline-flex max-w-full flex-wrap gap-1 rounded-[10px] p-1 max-sm:flex"
      style={{ background: 'var(--nb-sunken)', border: '1px solid var(--nb-line)' }}
    >
      <span data-glide aria-hidden="true" className="rounded-[7px]" style={{ background: 'var(--nb-surface)', boxShadow: '0 0 0 1.5px var(--nb-accent)', opacity: 0 }} />
      {options.map(([id, text]) => (
        <button
          key={id}
          type="button"
          aria-pressed={value === id}
          disabled={disabled}
          onClick={() => onChange(id)}
          className="relative min-h-[max(38px,var(--nb-target))] min-w-[var(--nb-target)] rounded-[7px] px-3.5 text-sm font-semibold transition-colors disabled:opacity-50 hover:text-[var(--nb-ink)] max-sm:flex-auto max-sm:px-2.5"
          style={{ color: value === id ? 'var(--nb-accent-ink)' : 'var(--nb-muted)' }}
        >
          {text}
        </button>
      ))}
    </div>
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
  info: { icon: Info, ink: 'var(--nb-ink)', soft: 'var(--nb-sunken)', line: 'var(--nb-line-strong)' },
  ok: { icon: CircleCheck, ink: 'var(--nb-accent-ink)', soft: 'var(--nb-accent-soft)', line: 'var(--nb-accent)' },
  warn: { icon: TriangleAlert, ink: 'var(--nb-warn)', soft: 'var(--nb-warn-soft)', line: 'var(--nb-warn)' },
  bad: { icon: CircleAlert, ink: 'var(--nb-bad)', soft: 'var(--nb-bad-soft)', line: 'var(--nb-bad)' },
} as const;

export function Notice({ tone = 'info', live, children, action }: { tone?: keyof typeof NOTICE; live?: 'polite' | 'assertive'; children: ReactNode; action?: ReactNode }) {
  const { icon: Icon, ink, soft, line } = NOTICE[tone];
  return (
    <div
      role={live === 'assertive' ? 'alert' : live === 'polite' ? 'status' : undefined}
      className="nb-rise flex flex-wrap items-start justify-between gap-3 rounded-[10px] border px-4 py-3 text-sm leading-relaxed"
      style={{ color: ink, background: soft, borderColor: line }}
    >
      <div className={`flex min-w-0 flex-1 items-start gap-2.5 ${action ? 'basis-60' : ''}`}>
        <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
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

const SOURCE_ICON: Record<SourceKind, Icon> = { SIMULATED: FlaskConical, RECORDED: History, LIVE: Radio, DISCONNECTED: Unplug };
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
      ? { background: 'var(--nb-accent)', color: 'var(--nb-on-accent)', borderColor: 'var(--nb-accent)' }
      : kind === 'SIMULATED'
        ? { background: 'var(--nb-warn-soft)', color: 'var(--nb-warn)', borderColor: 'var(--nb-warn)' }
        : { background: 'var(--nb-sunken)', color: 'var(--nb-ink)', borderColor: 'var(--nb-line-strong)' };
  const Icon = SOURCE_ICON[kind];
  return (
    <span
      data-testid="source-badge"
      data-source={kind}
      className="inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-semibold whitespace-nowrap transition-colors duration-200"
      style={tone}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {SOURCE_TEXT[kind]}
    </span>
  );
}

const QUALITY_TEXT: Record<QualityTier, string> = { good: 'Good signal', fair: 'Fair signal', poor: 'Poor signal', none: 'No signal' };

/** `silent`: the device is connected but sends nothing, which is worse than a signal that cannot be judged yet. */
export function QualityBadge({ tier, silent = false }: { tier: QualityTier; silent?: boolean }) {
  const Icon = tier === 'good' ? CircleCheck : tier === 'fair' ? TriangleAlert : CircleX;
  const color = tier === 'good' ? 'var(--nb-accent-ink)' : tier === 'fair' ? 'var(--nb-warn)' : tier === 'poor' || silent ? 'var(--nb-bad)' : 'var(--nb-muted)';
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-semibold whitespace-nowrap transition-colors duration-200" style={{ color }}>
      <Icon className="h-4 w-4" aria-hidden="true" />
      {silent ? 'No data' : QUALITY_TEXT[tier]}
    </span>
  );
}

/** Native modal dialog: focus stays inside, Escape closes, the page behind is inert. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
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
  return (
    <dialog
      ref={ref}
      className="nb-dialog"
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
      <h3 id={id} className="text-2xl leading-tight font-bold tracking-[-0.015em]">
        {title}
      </h3>
      {children}
    </dialog>
  );
}

export function Stat({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return (
    <div className="min-w-0">
      <dt className="nb-muted text-xs font-medium">{label}</dt>
      <dd className="mt-1 font-mono text-[1.0625rem] font-medium tabular-nums">{value}</dd>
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

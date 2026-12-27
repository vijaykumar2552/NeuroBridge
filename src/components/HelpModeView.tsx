import { useEffect, useMemo, useState } from 'react';
import { Armchair, HeartHandshake, LucideIcon, Plus, Siren, Trash2, Volume2 } from 'lucide-react';
import { useGestureCommands } from '../engine/react';
import { useScanHistory } from '../hooks/useScanHistory';
import { SpeechController } from '../hooks/useSpeech';
import { LogSession } from '../types';
import { AppSettings, HelpPhrase } from '../utils/storage';
import { useKeepInView, useScanningPage } from '../motion';
import { GestureHints } from './EyeGlyph';
import { SimulatePad } from './SignalBar';
import { CATEGORIES, Category, HEADINGS, HelpPhraseForm } from './HelpPhraseForm';
import { ConfirmDialog, Dialog, Notice, PageHeader, Segmented, deliberate } from './ui';

interface HelpModeViewProps {
  phrases: HelpPhrase[];
  settings: AppSettings;
  onAddPhrase: (phrase: HelpPhrase) => void;
  onDeletePhrase: (id: string) => void;
  speech: SpeechController;
  onLogSession: LogSession;
}

const ICONS: Record<Category, LucideIcon> = { Urgent: Siren, Care: HeartHandshake, Comfort: Armchair };

interface Cursor {
  index: number | null;
  moving: boolean;
  loops: number;
}
const NO_CURSOR: Cursor = { index: null, moving: false, loops: 0 };

export function HelpModeView({ phrases, settings, onAddPhrase, onDeletePhrase, speech, onLogSession }: HelpModeViewProps) {
  const { scanIntervalMs, scanRounds, helpTimeoutS, announceScan } = settings;
  const [filter, setFilter] = useState<'All' | Category>('All');
  const [cursor, setCursor] = useState<Cursor>(() => (settings.autoScan ? { index: 0, moving: true, loops: 0 } : NO_CURSOR));
  const [pending, setPending] = useState<HelpPhrase | null>(null);
  const [expired, setExpired] = useState(false);
  const [last, setLast] = useState<{ phrase: HelpPhrase; at: string; requested: boolean; finished: boolean } | null>(null);
  const [deleting, setDeleting] = useState<HelpPhrase | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const groups = useMemo(
    () =>
      CATEGORIES.filter((c) => filter === 'All' || c === filter)
        .map((category) => ({ category, items: phrases.filter((p) => p.category === category) }))
        .filter((g) => g.items.length > 0),
    [filter, phrases]
  );
  const order = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const cursorAt = useScanHistory(cursor);

  useEffect(() => {
    if (!cursor.moving || pending || order.length === 0) return;
    const first = cursor.index === 0;
    const id = window.setTimeout(
      () =>
        setCursor((c) => {
          if (c.index === null) return c;
          const index = (c.index + 1) % order.length;
          const loops = c.loops + (index === 0 ? 1 : 0);
          return loops >= scanRounds ? NO_CURSOR : { index, moving: true, loops };
        }),
      scanIntervalMs * (first ? 1.5 : 1)
    );
    return () => window.clearTimeout(id);
  }, [cursor, order.length, pending, scanIntervalMs, scanRounds]);

  // An unanswered question ends as “no”. Time alone must never speak.
  useEffect(() => {
    if (!pending) return;
    setExpired(false);
    if (helpTimeoutS === 0) return;
    const id = window.setTimeout(() => {
      setPending(null);
      setExpired(true);
    }, helpTimeoutS * 1000);
    return () => window.clearTimeout(id);
  }, [helpTimeoutS, pending]);

  const marked = cursor.index === null ? null : order[Math.min(cursor.index, order.length - 1)];
  useKeepInView(marked?.id ?? '', marked ? `[data-help-id="${CSS.escape(marked.id)}"]` : null);
  useScanningPage(marked !== null);

  /** Counts as spoken only once the browser reports the end of the sentence. */
  const say = (phrase: HelpPhrase): boolean => {
    const at = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const requested = speech.speak(phrase.message, () => setLast({ phrase, at, requested: true, finished: true }));
    setLast({ phrase, at, requested, finished: false });
    return requested;
  };

  const confirm = () => {
    if (!pending) return;
    const requested = say(pending);
    onLogSession({
      type: 'help',
      title: `Help: ${pending.label}`,
      summary: `“${pending.message}”`,
      detail: requested ? 'Sent to the voice of this computer. Nobody else was notified.' : 'Shown on screen only. Speech was not available.',
    });
    setPending(null);
    setCursor(NO_CURSOR);
  };

  useGestureCommands((command, { ageMs }) => {
    if (pending) {
      if (command === 'double_blink') confirm();
      else if (command === 'left') setPending(null);
      return;
    }
    if (command === 'double_blink') {
      if (cursor.index === null) return false;
      setCursor(NO_CURSOR);
    } else if (command === 'blink') {
      if (cursor.index === null) setCursor({ index: 0, moving: true, loops: 0 });
      else {
        const at = cursorAt(ageMs).index ?? cursor.index;
        setCursor({ index: at, moving: false, loops: 0 });
        setPending(order[at] ?? null);
      }
    } else {
      const step = command === 'right' ? 1 : -1;
      setCursor((c) => ({
        index: c.index === null ? (step > 0 ? 0 : order.length - 1) : (c.index + step + order.length) % order.length,
        moving: false,
        loops: 0,
      }));
    }
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Help"
        description="Choose a request. Nothing is spoken until you confirm it."
        hints={[
          ['blink', cursor.index === null ? 'to start' : 'to choose'],
          ['look', 'to move'],
          ['double_blink', cursor.index === null ? 'to the dashboard' : 'to stop'],
        ]}
        actions={
          <button type="button" className="nb-btn" aria-expanded={formOpen} onClick={() => setFormOpen((v) => !v)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add your own
          </button>
        }
      />

      <Notice tone="warn">
        Requests are spoken on this computer only. They do not call or message anyone. Someone must be close enough to hear them.
      </Notice>

      {speech.lastError && (
        <Notice tone="bad" live="assertive">
          {speech.lastError}
        </Notice>
      )}

      {expired && (
        <Notice tone="warn" live="polite">
          The question was closed because there was no answer. Nothing was spoken.
        </Notice>
      )}

      {announceScan && (
        <p aria-live="polite" className="sr-only">
          {marked && !pending ? marked.label : ''}
        </p>
      )}

      {last && (
        <Notice
          tone={last.finished ? 'ok' : speech.isSpeaking ? 'info' : 'warn'}
          live="polite"
          action={
            <button type="button" className="nb-btn" onClick={() => say(last.phrase)}>
              <Volume2 className="h-4 w-4" aria-hidden="true" />
              Say again
            </button>
          }
        >
          <p className="font-semibold">
            {last.finished
              ? `Spoken at ${last.at}`
              : speech.isSpeaking
                ? speech.hasStarted
                  ? 'Speaking now'
                  : 'Waiting for the voice to start'
                : last.requested && !speech.lastError
                  ? 'Stopped before the end'
                  : `Not spoken at ${last.at}`}
          </p>
          <p className="text-xl leading-snug font-semibold">“{last.phrase.message}”</p>
        </Notice>
      )}

      {formOpen && (
        <HelpPhraseForm onAdd={onAddPhrase} onClose={() => setFormOpen(false)} />
      )}

      <Segmented
        label="Show group"
        value={filter}
        onChange={(f) => {
          setFilter(f);
          setCursor(NO_CURSOR);
        }}
        options={[
          ['All', 'All'],
          ['Urgent', 'Urgent'],
          ['Care', 'Care'],
          ['Comfort', 'Comfort'],
        ]}
      />

      {groups.map(({ category, items }) => {
        const Icon = ICONS[category];
        const isUrgent = category === 'Urgent';
        return (
        <section key={category} aria-labelledby={`help-${category}`}>
          <h3 id={`help-${category}`} className="mb-3 flex items-center gap-2.5 text-[0.9375rem] font-semibold" style={{ color: isUrgent ? 'var(--nb-bad)' : undefined }}>
            <Icon className="h-[18px] w-[18px]" style={{ color: isUrgent ? 'var(--nb-bad)' : 'var(--nb-accent-ink)' }} aria-hidden="true" />
            {HEADINGS[category]}
          </h3>
          <ul className="grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
            {items.map((phrase) => (
              <li key={phrase.id} className="relative">
                <button
                  type="button"
                  data-help-id={phrase.id}
                  aria-current={marked === phrase ? 'true' : undefined}
                  onClick={() => setPending(phrase)}
                  className={`nb-card nb-card-action flex h-full w-full flex-col justify-start p-4 sm:p-5 text-left ${isUrgent ? 'min-h-32' : 'min-h-24'} ${marked === phrase ? 'nb-scan-row' : ''}`}
                  style={isUrgent ? { borderColor: 'var(--nb-bad)', borderWidth: 2, background: marked === phrase ? undefined : 'var(--nb-bad-soft)' } : undefined}
                >
                  <span className={`font-bold tracking-[-0.01em] ${isUrgent ? 'text-[1.375rem]' : 'text-lg'}`} style={isUrgent ? { color: 'var(--nb-bad)' } : undefined}>
                    {phrase.label}
                  </span>
                  <span className={`nb-muted mt-1 text-sm leading-relaxed ${phrase.id.startsWith('custom-help-') ? 'pr-10' : ''}`}>{phrase.message}</span>
                </button>
                {phrase.id.startsWith('custom-help-') && (
                  <button
                    type="button"
                    aria-label={`Delete ${phrase.label}`}
                    onClick={() => setDeleting(phrase)}
                    className="nb-btn nb-btn-quiet absolute right-2 bottom-2 !px-3"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
        );
      })}

      {deleting && (
        <ConfirmDialog
          title="Delete this phrase?"
          action="Delete phrase"
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            onDeletePhrase(deleting.id);
            setDeleting(null);
          }}
        >
          “{deleting.message}” is removed from the Help screen. This cannot be undone.
        </ConfirmDialog>
      )}

      {pending && (
        <Dialog title={pending.label} onClose={() => setPending(null)}>
          <p className="nb-muted mt-1 text-sm">
            This will be spoken on this computer.{helpTimeoutS > 0 && ` Without an answer, this closes after ${helpTimeoutS} seconds and nothing is spoken.`}
          </p>
          <p className="my-5 rounded-[10px] border-l-4 p-5 text-[1.5rem] leading-snug font-semibold" style={{ background: 'var(--nb-sunken)', borderColor: pending.category === 'Urgent' ? 'var(--nb-bad)' : 'var(--nb-accent)' }}>
            “{pending.message}”
          </p>
          <div className="flex flex-col-reverse gap-3 sm:flex-row">
            {/* First in the page order, so an accidental Enter cancels. */}
            <button type="button" className="nb-btn min-h-14 flex-1 text-base" onClick={() => setPending(null)}>
              Cancel
            </button>
            <button type="button" className="nb-btn nb-btn-primary min-h-14 flex-1 text-base" onClick={deliberate(confirm)}>
              <Volume2 className="h-5 w-5" aria-hidden="true" />
              Speak now
            </button>
          </div>
          <div className="mt-5">
            <GestureHints hints={[['left', 'to cancel'], ['double_blink', 'to speak']]} />
          </div>
          <div className="mt-4 border-t pt-4" style={{ borderColor: 'var(--nb-line)' }}>
            <SimulatePad />
          </div>
        </Dialog>
      )}
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { Armchair, HeartHandshake, LucideIcon, Plus, Siren, Trash2, Volume2 } from 'lucide-react';
import { useGestureCommands } from '../engine/react';
import { NO_CURSOR, SCAN_START, useScan } from '../hooks/useScan';
import { SpeechController } from '../hooks/useSpeech';
import { LogSession } from '../types';
import { AppSettings, HelpPhrase } from '../utils/storage';
import { useKeepInView, useScanningPage } from '../motion';
import { GestureHints } from './EyeGlyph';
import { SimulatePad } from './SignalBar';
import { SpokenNotice } from './SpokenNotice';
import { HelpSymbol, helpColumns } from './HelpSymbol';
import { CATEGORIES, Category, HEADINGS, HelpPhraseForm } from './HelpPhraseForm';
import { Reveal } from './Motion';
import { ConfirmDialog, Dialog, Notice, PageHeader, Segmented, Stepper, TimeRing, deliberate } from './ui';

interface HelpModeViewProps {
  phrases: HelpPhrase[];
  settings: AppSettings;
  onAddPhrase: (phrase: HelpPhrase) => void;
  onDeletePhrase: (id: string) => void;
  speech: SpeechController;
  onLogSession: LogSession;
}

const STEPS = ['Choose', 'Confirm', 'Spoken'];
const ICONS: Record<Category, LucideIcon> = { Urgent: Siren, Care: HeartHandshake, Comfort: Armchair };

export function HelpModeView({ phrases, settings, onAddPhrase, onDeletePhrase, speech, onLogSession }: HelpModeViewProps) {
  const { helpTimeoutS, announceScan } = settings;
  const [filter, setFilter] = useState<'All' | Category>('All');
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
  const { cursor, setCursor, cursorAt, step } = useScan(order.length, settings, pending !== null);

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
      if (cursor.index === null) setCursor(SCAN_START);
      else {
        const at = cursorAt(ageMs).index ?? cursor.index;
        setCursor({ index: at, moving: false, loops: 0 });
        setPending(order[at] ?? null);
      }
    } else step(command === 'right' ? 1 : -1);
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
        <SpokenNotice last={{ ...last, text: last.phrase.message }} speech={speech} onAgain={() => say(last.phrase)} />
      )}

      <Reveal id={formOpen ? 'form' : null}>
        <HelpPhraseForm onAdd={onAddPhrase} onClose={() => setFormOpen(false)} />
      </Reveal>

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
          <h3 id={`help-${category}`} className="mb-3 flex items-center gap-3 text-base font-semibold tracking-[-0.01em]" style={{ color: isUrgent ? 'var(--nb-bad)' : undefined }}>
            <span className={`nb-icon ${isUrgent ? 'nb-tone-bad' : ''}`}>
              <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            {HEADINGS[category]}
          </h3>
          <ul className={`grid gap-3 sm:grid-cols-2 sm:gap-4 ${helpColumns(items.length)}`}>
            {items.map((phrase) => (
              <li key={phrase.id} className="relative">
                <button
                  type="button"
                  data-help-id={phrase.id}
                  aria-current={marked === phrase ? 'true' : undefined}
                  onClick={() => setPending(phrase)}
                  className={`nb-card nb-card-action nb-help-card ${isUrgent ? 'nb-help-urgent' : 'sm:flex-col'} ${marked === phrase ? 'nb-scan-row' : ''}`}
                >
                  <HelpSymbol id={phrase.id} />
                  <span className="nb-help-words">
                    <span className={`block font-bold tracking-[-0.01em] ${isUrgent ? 'text-[1.375rem]' : 'text-lg'}`} style={isUrgent ? { color: 'var(--nb-bad)' } : undefined}>
                      {phrase.label}
                    </span>
                    <span className={`nb-muted mt-1 block text-sm leading-relaxed ${phrase.id.startsWith('custom-help-') ? 'pr-10' : ''}`}>{phrase.message}</span>
                  </span>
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
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 max-sm:hidden [@media(max-height:640px)]:hidden">
            <Stepper steps={STEPS} at={1} />
            <span className="flex items-center gap-3">
              <span className="nb-pill" style={{ color: 'var(--nb-warn)' }}>Not spoken yet</span>
              {helpTimeoutS > 0 && <TimeRing ms={helpTimeoutS * 1000} className="h-8 w-8" color="var(--nb-warn)" />}
            </span>
          </div>
          <p className="nb-muted mt-2 text-sm">
            This will be spoken on this computer.{helpTimeoutS > 0 && ` Without an answer, this closes after ${helpTimeoutS} seconds and nothing is spoken.`}
          </p>
          <div className={`nb-ask mt-4 mb-5 flex items-center gap-5 rounded-2xl border p-5 ${pending.category === 'Urgent' ? 'nb-help-urgent' : ''}`} style={{ background: 'var(--nb-sunken)', borderColor: pending.category === 'Urgent' ? 'var(--nb-bad)' : 'var(--nb-control-line)' }}>
            <HelpSymbol id={pending.id} className="max-sm:hidden" />
            <p className="min-w-0 text-[1.5rem] leading-snug font-semibold">“{pending.message}”</p>
          </div>
          {helpTimeoutS > 0 && (
            <div aria-hidden="true" className="-mt-2 mb-4 h-1 overflow-hidden rounded-full" style={{ background: 'var(--nb-control-line)' }}>
              <div className="nb-countdown h-full" style={{ background: 'var(--nb-warn)', animationDuration: `${helpTimeoutS}s` }} />
            </div>
          )}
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

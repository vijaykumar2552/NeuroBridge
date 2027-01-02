import { useMemo, useState } from 'react';
import { Blocks, LibraryBig, LifeBuoy, LucideIcon, MessageSquareText, PenLine, Plus, Search, Trash2, Volume2, Save } from 'lucide-react';
import { useGestureCommands } from '../engine/react';
import type { SpeechController } from '../hooks/useSpeech';
import type { LogSession } from '../types';
import type { SavedMessage } from '../utils/communications';
import { asSentence, phraseGroups } from '../utils/phraseBoard';
import type { AppSettings, HelpPhrase } from '../utils/storage';
import { CATEGORIES, HEADINGS, HelpPhraseForm } from './HelpPhraseForm';
import { Reveal } from './Motion';
import { SayQuestion } from './SayQuestion';
import { Spoken, SpokenNotice } from './SpokenNotice';
import { toast } from './Toaster';
import { Card, ConfirmDialog, EmptyState, Notice, PageHeader, Segmented, deliberate } from './ui';

type Kind = 'phrase' | 'message' | 'request';
interface Entry {
  id: string;
  kind: Kind;
  /** What is spoken. */
  text: string;
  /** What is put into the message. Ready phrases keep the spelling in which their use is counted. */
  write: string;
  title?: string;
  /** Heading it stands under. Empty: none. */
  group: string;
  note?: string;
  remove?: () => void;
}

const ICON: Record<Kind, LucideIcon> = { phrase: MessageSquareText, message: Save, request: LifeBuoy };
const KIND_TEXT: Record<Kind, string> = { phrase: 'Ready phrase', message: 'Saved message', request: 'Help request' };

/** Everything that can be said without writing it, in one place: for somebody who prepares it with mouse, touch or keyboard. */
export function PhraseLibraryView({ speech, settings, usage, savedMessages, helpPhrases, onCompose, onUsed, onDeleteMessage, onAddRequest, onDeleteRequest, onLogSession, onQuickNeeds }: {
  speech: SpeechController;
  settings: AppSettings;
  usage: Record<string, number>;
  savedMessages: SavedMessage[];
  helpPhrases: HelpPhrase[];
  /** `ready`: one of the ready phrases, whose use is counted. */
  onCompose: (text: string, ready: boolean) => void;
  onUsed: (phrase: string) => void;
  onDeleteMessage: (id: string) => void;
  onAddRequest: (phrase: HelpPhrase) => void;
  onDeleteRequest: (id: string) => void;
  onLogSession: LogSession;
  onQuickNeeds: () => void;
}) {
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<'all' | Kind>('all');
  const [adding, setAdding] = useState(false);
  const [asking, setAsking] = useState<Entry | null>(null);
  const [deleting, setDeleting] = useState<Entry | null>(null);
  const [last, setLast] = useState<Spoken | null>(null);

  const entries = useMemo<Entry[]>(
    () => [
      ...phraseGroups({}).flatMap((g) => g.phrases.map((p): Entry => ({ id: `phrase-${p}`, kind: 'phrase', text: asSentence(p), write: p, group: g.title, note: usage[p] ? `Used ${usage[p]} ${usage[p] === 1 ? 'time' : 'times'}` : undefined }))),
      ...savedMessages.map((m): Entry => ({ id: m.id, kind: 'message', text: m.text, write: m.text, group: '', note: `Saved ${new Date(m.savedAt).toLocaleDateString([], { dateStyle: 'medium' })}`, remove: () => onDeleteMessage(m.id) })),
      ...CATEGORIES.flatMap((c) => helpPhrases.filter((p) => p.category === c)).map((p): Entry => ({ id: p.id, kind: 'request', text: p.message, write: p.message, title: p.label, group: HEADINGS[p.category], remove: p.id.startsWith('custom-help-') ? () => onDeleteRequest(p.id) : undefined })),
    ],
    [helpPhrases, onDeleteMessage, onDeleteRequest, savedMessages, usage]
  );
  const counts = { phrase: 0, message: 0, request: 0 };
  for (const e of entries) counts[e.kind] += 1;
  const words = query.trim().toLowerCase();
  const shown = entries.filter((e) => (kind === 'all' || e.kind === kind) && (!words || `${e.title ?? ''} ${e.text} ${e.group}`.toLowerCase().includes(words)));
  const groups = (['phrase', 'message', 'request'] as const).map((k) => [k, shown.filter((e) => e.kind === k)] as const).filter(([, list]) => list.length > 0);

  const speak = (text: string) => {
    const at = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const requested = speech.speak(text, () => setLast({ text, at, requested: true, finished: true }));
    setLast({ text, at, requested, finished: false });
    return requested;
  };
  const say = (e: Entry) => {
    const requested = speak(e.text);
    if (e.kind === 'phrase') onUsed(e.write);
    onLogSession({
      type: e.kind === 'request' ? 'help' : 'read',
      title: e.kind === 'request' ? `Help: ${e.title}` : requested ? 'Phrase sent to the voice' : 'Phrase shown',
      summary: `“${e.text}”`,
      ...(requested ? {} : { detail: 'Shown on screen only. Speech was not available.' }),
    });
    setAsking(null);
  };

  // The library itself is not scanned. Its question is answered by eye like every other one.
  useGestureCommands((command) => {
    if (!asking) return false;
    if (command === 'double_blink') say(asking);
    else if (command === 'left') setAsking(null);
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Phrase Library"
        description="Every ready sentence, saved message and help request in one place. To choose sentences by eye, open Quick Needs."
        actions={
          <>
            <button type="button" className="nb-btn" aria-expanded={adding} onClick={() => setAdding((v) => !v)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add a request
            </button>
            <button type="button" className="nb-btn nb-btn-primary" onClick={onQuickNeeds}>
              <Blocks className="h-4 w-4" aria-hidden="true" />
              Open Quick Needs
            </button>
          </>
        }
      />

      {speech.lastError && (
        <Notice tone="bad" live="assertive">
          {speech.lastError}
        </Notice>
      )}
      {last && <SpokenNotice last={last} speech={speech} onAgain={() => speak(last.text)} />}
      <Reveal id={adding ? 'form' : null}>
        <HelpPhraseForm onAdd={onAddRequest} onClose={() => setAdding(false)} />
      </Reveal>

      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          label="Kind"
          value={kind}
          onChange={setKind}
          options={[['all', `All ${entries.length}`], ['phrase', `Phrases ${counts.phrase}`], ['message', `Messages ${counts.message}`], ['request', `Requests ${counts.request}`]]}
        />
        <label className="relative min-w-56 flex-1">
          <span className="sr-only">Search the library</span>
          <Search className="nb-muted absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" aria-hidden="true" />
          <input type="search" className="nb-field !pl-9" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <p role="status" className="nb-muted text-sm tabular-nums">{shown.length} of {entries.length}</p>
      </div>

      {groups.length === 0 ? (
        <Card>
          <EmptyState icon={words ? Search : LibraryBig} title={words ? 'No sentence matches' : 'No saved messages yet'}>
            {words ? 'Try another word or show all kinds.' : 'Save a message under Write, and it appears here.'}
          </EmptyState>
        </Card>
      ) : (
        groups.map(([k, list]) => {
          const Icon = ICON[k];
          const titles = [...new Set(list.map((e) => e.group))];
          return (
            <section key={k} aria-label={`${KIND_TEXT[k]}s`} data-testid={`library-${k}`}>
              <h3 className="mb-3 flex items-center gap-3 text-base font-semibold tracking-[-0.01em]">
                <span className={`nb-icon ${k === 'request' ? 'nb-tone-bad' : k === 'message' ? 'nb-tone-violet' : ''}`}>
                  <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                {KIND_TEXT[k]}s
                <span className="nb-muted text-sm font-medium tabular-nums">{list.length}</span>
              </h3>
              <div className="nb-columns">
                {titles.map((title) => (
                  <div key={title} className="nb-card px-4 py-2">
                    {title && <h4 className="nb-muted pt-2 pb-1 text-xs font-semibold">{title}</h4>}
                    <ul className="nb-settings">
                      {list.filter((e) => e.group === title).map((e) => (
                        <li key={e.id} className="flex flex-wrap items-center gap-x-2 gap-y-1.5 py-2">
                          <div className="min-w-0 flex-1 basis-44">
                            <p className="leading-snug font-semibold break-words">{e.title ?? e.text}</p>
                            {(e.title || e.note) && <p className="nb-muted mt-0.5 text-[0.8125rem] leading-relaxed">{e.title ? e.text : e.note}</p>}
                          </div>
                          <div className="flex items-center gap-1">
                            <button type="button" className="nb-btn nb-btn-small" aria-label={`Say: ${e.text}`} onClick={deliberate(() => (k === 'request' || settings.confirmMode !== 'off' ? setAsking(e) : say(e)))}>
                              <Volume2 className="h-4 w-4" aria-hidden="true" />
                              Say
                            </button>
                            <button type="button" className="nb-btn nb-btn-quiet nb-btn-icon" data-tip="Put into the message" data-tip-side="left" aria-label={`Put into the message: ${e.text}`} onClick={() => onCompose(e.write, k === 'phrase')}>
                              <PenLine className="h-4 w-4" aria-hidden="true" />
                            </button>
                            {e.remove && (
                              <button type="button" className="nb-btn nb-btn-quiet nb-btn-icon" data-tip="Delete" data-tip-side="left" aria-label={`Delete: ${e.title ?? e.text}`} onClick={() => setDeleting(e)}>
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          );
        })
      )}
      <p className="nb-muted text-sm leading-relaxed">The voice comes from this computer. Nobody is called or sent a message.</p>

      {asking && <SayQuestion text={asking.text} onCancel={() => setAsking(null)} onSay={() => say(asking)} />}
      {deleting && (
        <ConfirmDialog
          title={deleting.kind === 'message' ? 'Delete this message?' : 'Delete this request?'}
          action="Delete"
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            deleting.remove?.();
            setDeleting(null);
            toast('Deleted.');
          }}
        >
          “{deleting.text}” is removed from {deleting.kind === 'message' ? 'Write' : 'Help'} too. This cannot be undone.
        </ConfirmDialog>
      )}
    </div>
  );
}

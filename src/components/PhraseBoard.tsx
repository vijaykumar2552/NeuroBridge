import { useMemo, useState } from 'react';
import { ArrowLeft, Armchair, BookOpen, CircleQuestionMark, Hand, HeartHandshake, History, LucideIcon, MessageSquareText, Smile, ThumbsUp } from 'lucide-react';
import { useGestureCommands } from '../engine/react';
import { NO_CURSOR, SCAN_START, useScan } from '../hooks/useScan';
import { SpeechController } from '../hooks/useSpeech';
import { useKeepInView, useScanningPage } from '../motion';
import { LogSession } from '../types';
import { GroupId, asSentence, phraseGroups } from '../utils/phraseBoard';
import { AppSettings, ReadTab } from '../utils/storage';
import { helpColumns } from './HelpSymbol';
import { ReadTabs } from './ReadTabs';
import { SayQuestion } from './SayQuestion';
import { Spoken, SpokenNotice } from './SpokenNotice';
import { Notice, PageHeader, deliberate } from './ui';

const ICONS: Record<GroupId, LucideIcon> = {
  answers: ThumbsUp,
  used: History,
  essentials: MessageSquareText,
  feelings: Smile,
  comfort: Armchair,
  care: HeartHandshake,
  questions: CircleQuestionMark,
  social: Hand,
};

interface Tile {
  id: string;
  title: string;
  words?: string;
  icon?: LucideIcon;
  /** By eye a phrase is asked for first, a group opens at once. */
  phrase?: string;
  run: () => void;
}

/** Whole sentences on large tiles, in two steps: a group, then a sentence. Nothing has to be typed. */
export function PhraseBoard({ speech, settings, usage, onUsed, onLogSession, onTab }: {
  speech: SpeechController;
  settings: AppSettings;
  usage: Record<string, number>;
  onUsed: (phrase: string) => void;
  onLogSession: LogSession;
  onTab: (tab: ReadTab) => void;
}) {
  const [open, setOpen] = useState<GroupId | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [last, setLast] = useState<Spoken | null>(null);
  // The order must not change under the eyes of somebody who is choosing.
  const groups = useMemo(() => phraseGroups(usage), [open === null]); // eslint-disable-line react-hooks/exhaustive-deps
  const group = groups.find((g) => g.id === open) ?? null;

  const speak = (text: string) => {
    const at = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const requested = speech.speak(text, () => setLast({ text, at, requested: true, finished: true }));
    setLast({ text, at, requested, finished: false });
    return requested;
  };
  const say = (phrase: string) => {
    const text = asSentence(phrase);
    const requested = speak(text);
    onUsed(phrase);
    onLogSession({
      type: 'read',
      title: 'Phrase sent to the voice',
      summary: `“${text}”`,
      ...(requested ? {} : { title: 'Phrase shown', detail: 'Shown on screen only. Speech was not available.' }),
    });
    setPending(null);
    setCursor(NO_CURSOR);
  };
  const enter = (id: GroupId | null) => {
    setOpen(id);
    // It goes on the way it came: by itself, or by looking.
    setCursor((c) => (c.index === null ? NO_CURSOR : c.moving ? SCAN_START : { index: 0, moving: false, loops: 0 }));
  };

  const tiles: Tile[] = group
    ? [
        ...group.phrases.map((phrase) => ({ id: phrase, title: asSentence(phrase).replace(/\.$/, ''), phrase, run: () => say(phrase) })),
        { id: 'back', title: 'Back', words: 'To the groups', icon: ArrowLeft, run: () => enter(null) },
      ]
    : [
        ...groups.map((g) => ({
          id: g.id,
          title: g.title,
          words: g.phrases.slice(0, 2).map((p) => asSentence(p).replace(/\.$/, '')).join(' · ') + (g.phrases.length > 2 ? ` · ${g.phrases.length - 2} more` : ''),
          icon: ICONS[g.id],
          run: () => enter(g.id),
        })),
        { id: 'texts', title: 'Texts', words: 'Have a longer text read aloud', icon: BookOpen, run: () => onTab('texts') },
      ];

  const { cursor, setCursor, cursorAt, step } = useScan(tiles.length, settings, pending !== null);
  const marked = cursor.index === null ? null : tiles[Math.min(cursor.index, tiles.length - 1)];
  const key = marked && `${open ?? 'groups'}:${marked.id}`;
  useKeepInView(key ?? '', key && `[data-tile="${CSS.escape(key)}"]`);
  useScanningPage(marked !== null);

  useGestureCommands((command, { ageMs }) => {
    if (pending) {
      if (command === 'double_blink') say(pending);
      else if (command === 'left') setPending(null);
      return;
    }
    if (command === 'double_blink') {
      if (cursor.index !== null) return setCursor(NO_CURSOR);
      if (!group) return false;
      return setOpen(null);
    }
    if (command !== 'blink') return step(command === 'right' ? 1 : -1);
    if (cursor.index === null) return setCursor(SCAN_START);
    const at = Math.min(cursorAt(ageMs).index ?? cursor.index, tiles.length - 1);
    const tile = tiles[at];
    if (tile.phrase && settings.confirmMode !== 'off') {
      setCursor({ index: at, moving: false, loops: 0 });
      setPending(tile.phrase);
    } else tile.run();
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Read"
        description="Choose a sentence and this computer says it for you."
        hints={[
          ['blink', cursor.index === null ? 'to start' : 'to choose'],
          ['look', 'to move'],
          ['double_blink', cursor.index !== null ? 'to stop' : group ? 'to the groups' : 'to the dashboard'],
        ]}
        actions={<ReadTabs value="phrases" onChange={onTab} />}
      />

      {speech.lastError && (
        <Notice tone="bad" live="assertive">
          {speech.lastError}
        </Notice>
      )}
      {settings.announceScan && (
        <p aria-live="polite" className="sr-only">
          {marked && !pending ? marked.title : ''}
        </p>
      )}
      {last && <SpokenNotice last={last} speech={speech} onAgain={() => speak(last.text)} />}

      <section key={open ?? 'groups'} aria-label={group ? group.title : 'Groups of sentences'} className="nb-fade" data-testid="phrase-board" data-group={open ?? ''}>
        <h3 className="mb-3 text-base font-semibold tracking-[-0.01em]">{group ? group.title : 'What is it about?'}</h3>
        <ul className={`grid gap-3 sm:grid-cols-2 sm:gap-4 ${helpColumns(tiles.length)}`}>
          {tiles.map(({ icon: Icon, ...t }) => (
            <li key={t.id}>
              <button
                type="button"
                data-tile={`${open ?? 'groups'}:${t.id}`}
                aria-current={marked?.id === t.id ? 'true' : undefined}
                onClick={t.phrase ? deliberate(t.run) : t.run}
                className={`nb-card nb-card-action nb-help-card !content-center !items-center ${marked?.id === t.id ? 'nb-scan-row' : ''}`}
              >
                {Icon && (
                  <span className="nb-help-symbol" aria-hidden="true">
                    <Icon strokeWidth={1.75} />
                  </span>
                )}
                <span className="nb-help-words">
                  <span className={`block font-bold tracking-[-0.01em] ${t.phrase ? 'text-[1.5rem] leading-tight' : 'text-xl'}`}>{t.title}</span>
                  {t.words && <span className="nb-muted mt-1 block text-sm leading-relaxed">{t.words}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <p className="nb-muted text-sm leading-relaxed">The voice comes from this computer. Nobody is called or sent a message.</p>

      {pending && <SayQuestion text={asSentence(pending)} onCancel={() => setPending(null)} onSay={() => say(pending)} />}
    </div>
  );
}

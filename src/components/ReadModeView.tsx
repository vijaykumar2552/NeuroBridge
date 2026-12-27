import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, ClipboardPaste, FileUp, RotateCcw, Square, Volume2 } from 'lucide-react';
import { ReadingDocument } from '../data/documents';
import { useGestureCommands } from '../engine/react';
import { SpeechController } from '../hooks/useSpeech';
import { LogSession } from '../types';
import { splitIntoSentences } from '../utils/communications';
import { AppSettings, SETTING_RANGE } from '../utils/storage';
import { useGlide } from '../motion';
import { Card, Notice, PageHeader, Segmented } from './ui';

interface Place {
  docId: string;
  index: number;
}

interface ReadModeViewProps {
  speech: SpeechController;
  documents: ReadingDocument[];
  onAddDocument: (doc: ReadingDocument) => void;
  place: Place;
  onPlace: (place: Place) => void;
  onLogSession: LogSession;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
}

const MAX_FILE_BYTES = 2 * 1024 * 1024;

export function ReadModeView({ speech, documents, onAddDocument, place, onPlace, onLogSession, settings, onUpdateSettings }: ReadModeViewProps) {
  const fontSize = settings.readFontSize;
  const { min: smallest, max: largest, step: sizeStep } = SETTING_RANGE.readFontSize;
  const [relaxed, setRelaxed] = useState(true);
  const [layout, setLayout] = useState<'sentences' | 'passage'>('sentences');
  const [pasteOpen, setPasteOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const currentRef = useRef<HTMLButtonElement>(null);

  const doc = documents.find((d) => d.id === place.docId) ?? documents[0];
  const sentences = useMemo(() => splitIntoSentences(doc.content), [doc.content]);
  const index = Math.min(place.index, sentences.length - 1);
  const words = useMemo(() => doc.content.trim().split(/\s+/).filter(Boolean).length, [doc.content]);

  // Speech must not go on after the reader is closed.
  const stopSpeech = useRef(speech.stop);
  useEffect(() => () => stopSpeech.current(), []);

  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: 'nearest' });
  }, [index, doc.id, layout]);

  const speakFrom = (at: number, onwards: boolean): boolean => {
    onPlace({ docId: doc.id, index: at });
    return speech.speak(sentences[at], () => {
      if (!onwards) return;
      if (at + 1 < sentences.length) speakFrom(at + 1, true);
      else setNote('Finished reading.');
    });
  };

  const toggleReading = () => {
    if (speech.isSpeaking) return speech.stop();
    setNote(null);
    if (!speakFrom(index, true)) return;
    onLogSession({
      type: 'read',
      title: `Read: ${doc.title}`,
      summary: `Read aloud from sentence ${index + 1} of ${sentences.length}.`,
    });
  };

  const goTo = (at: number, docId = doc.id) => {
    speech.stop();
    setNote(null);
    onPlace({ docId, index: at });
    if (!settings.autoReadSentence) return;
    const target = documents.find((d) => d.id === docId);
    if (target) speech.speak(splitIntoSentences(target.content)[at]);
  };

  const openDocument = (d: ReadingDocument, message: string) => {
    onAddDocument(d);
    goTo(0, d.id);
    setNote(message);
    onLogSession({ type: 'read', title: `Opened: ${d.title}`, summary: `${splitIntoSentences(d.content).length} sentences.` });
  };

  useGestureCommands((command) => {
    if (command === 'double_blink') return false;
    if (command === 'blink') return void toggleReading();
    const step = command === 'right' ? 1 : -1;
    const next = index + step;
    if (next >= 0 && next < sentences.length) return goTo(next);
    // At the end of a text, looking further moves to the neighbouring text.
    const neighbour = documents[(documents.indexOf(doc) + step + documents.length) % documents.length];
    goTo(step > 0 ? 0 : splitIntoSentences(neighbour.content).length - 1, neighbour.id);
    setNote(`Now reading “${neighbour.title}”.`);
  });

  const handleFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) return setNote('This file is larger than 2 MB. Choose a shorter text.');
    try {
      const text = await file.text();
      if (!text.trim()) return setNote('This file is empty.');
      openDocument(
        { id: `doc-${Date.now()}`, title: file.name.replace(/\.(txt|md)$/i, ''), category: 'Your file', content: text },
        `Opened “${file.name}”. It stays on this computer.`
      );
    } catch {
      setNote('This file could not be read. Try another text file.');
    }
  };

  const handlePaste = (e: FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return setNote('Enter some text first.');
    openDocument({ id: `doc-${Date.now()}`, title: title.trim() || 'Pasted text', category: 'Your text', content: body.trim() }, 'Text opened.');
    setTitle('');
    setBody('');
    setPasteOpen(false);
  };

  const busy = speech.isSpeaking;
  const listRef = useGlide<HTMLUListElement>(`${doc.id}-${documents.length}`, '[aria-current="true"]');
  const textRef = useGlide<HTMLDivElement>(`${doc.id}-${index}-${layout}`, '[aria-current="true"]');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Read"
        hints={[
          ['look', 'to change the sentence'],
          ['blink', speech.isSpeaking ? 'to stop' : 'to read aloud'],
          ['double_blink', 'to the dashboard'],
        ]}
        actions={
          <>
            <input ref={fileInput} type="file" accept=".txt,.md,text/plain" onChange={handleFile} className="hidden" aria-label="Choose a text file" />
            <button type="button" className="nb-btn" onClick={() => fileInput.current?.click()}>
              <FileUp className="h-4 w-4" aria-hidden="true" />
              Open text file
            </button>
            <button type="button" className="nb-btn" aria-expanded={pasteOpen} onClick={() => setPasteOpen((v) => !v)}>
              <ClipboardPaste className="h-4 w-4" aria-hidden="true" />
              Paste text
            </button>
          </>
        }
      />

      {pasteOpen && (
        <form onSubmit={handlePaste} className="nb-rise nb-card space-y-4 p-5">
          <label className="block text-sm font-medium">
            Title (optional)
            <input className="nb-field mt-1" value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className="block text-sm font-medium">
            Text
            <textarea className="nb-field mt-1" rows={5} value={body} onChange={(e) => setBody(e.target.value)} />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" className="nb-btn" onClick={() => setPasteOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="nb-btn nb-btn-primary">
              Open text
            </button>
          </div>
        </form>
      )}

      {speech.lastError && (
        <Notice tone="bad" live="assertive">
          {speech.lastError}
        </Notice>
      )}

      <div className="grid items-start gap-6 xl:grid-cols-[17rem_minmax(0,1fr)]">
        <Card title="Texts" icon={BookOpen} className="order-last xl:order-first">
          <ul ref={listRef} className="relative space-y-1">
            <li data-glide aria-hidden="true" className="rounded-lg" style={{ background: 'var(--nb-accent-soft)', opacity: 0 }} />
            {documents.map((d) => (
              <li key={d.id}>
                <button
                  type="button"
                  onClick={() => goTo(0, d.id)}
                  aria-current={d.id === doc.id ? 'true' : undefined}
                  className={`relative w-full rounded-lg px-3 py-2.5 text-left transition-colors ${d.id === doc.id ? '' : 'hover:bg-[var(--nb-control)]'}`}
                  style={d.id === doc.id ? { color: 'var(--nb-accent-ink)' } : undefined}
                >
                  <span className="block text-sm font-semibold">{d.title}</span>
                  <span className="nb-muted block text-xs">{d.category}</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>

        <section aria-label="Reader" className="nb-card overflow-hidden">
          <div className="space-y-3 border-b p-4" style={{ borderColor: 'var(--nb-line)' }}>
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              <button type="button" className="nb-btn" disabled={index === 0} onClick={() => goTo(index - 1)}>
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                Previous
              </button>
              <button type="button" className="nb-btn" disabled={index >= sentences.length - 1} onClick={() => goTo(index + 1)}>
                Next
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <button type="button" className={`nb-btn ${busy ? 'nb-btn-danger' : 'nb-btn-primary'}`} onClick={toggleReading}>
                {busy ? <Square className="h-4 w-4" aria-hidden="true" /> : <Volume2 className="h-4 w-4" aria-hidden="true" />}
                {busy ? 'Stop' : 'Read aloud'}
              </button>
              <button type="button" className="nb-btn" onClick={() => speakFrom(index, false)}>
                This sentence only
              </button>
              <button type="button" className="nb-btn nb-btn-quiet" onClick={() => goTo(0)}>
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Start again
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Segmented
                label="Reading layout"
                value={layout}
                onChange={setLayout}
                options={[
                  ['sentences', 'Sentences'],
                  ['passage', 'Whole text'],
                ]}
              />
              <div role="group" aria-label="Text size" className="flex items-center gap-1">
                <button type="button" className="nb-btn !px-3" aria-label="Smaller text" disabled={fontSize <= smallest} onClick={() => onUpdateSettings({ readFontSize: fontSize - sizeStep })}>
                  A−
                </button>
                <button type="button" className="nb-btn !px-3" aria-label="Larger text" disabled={fontSize >= largest} onClick={() => onUpdateSettings({ readFontSize: fontSize + sizeStep })}>
                  A+
                </button>
              </div>
              <button type="button" className="nb-btn" aria-pressed={relaxed} onClick={() => setRelaxed((v) => !v)}>
                {relaxed ? 'Wide line spacing' : 'Normal line spacing'}
              </button>
              <p className="nb-muted ml-auto text-sm tabular-nums" data-testid="read-position">
                Sentence {index + 1} of {sentences.length} · about {Math.max(1, Math.ceil(words / 160))} min
              </p>
            </div>
            <progress className="sr-only" max={sentences.length} value={index + 1} aria-label="Reading progress" />
            <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full" style={{ background: 'var(--nb-sunken)' }}>
              <div className="h-full w-full origin-left rounded-full transition-transform duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)]" style={{ transform: `scaleX(${(index + 1) / sentences.length})`, background: 'var(--nb-accent)' }} />
            </div>
            <p role="status" className="text-sm empty:hidden" style={{ color: busy ? 'var(--nb-accent-ink)' : 'var(--nb-muted)' }}>
              {busy ? (speech.hasStarted ? 'Reading aloud.' : 'Waiting for the voice to start.') : note}
            </p>
          </div>

          <article key={doc.id} className="nb-fade p-4 sm:px-10 sm:py-9">
            <h3 className="nb-muted mb-5 text-[0.9375rem] font-semibold">{doc.title}</h3>
            <div
              ref={textRef}
              className={`relative max-w-[46rem] ${layout === 'sentences' ? 'space-y-2' : ''}`}
              style={{ fontSize, lineHeight: relaxed ? 1.75 : 1.4 }}
            >
              {layout === 'sentences' && (
                <span data-glide aria-hidden="true" className="rounded-[10px]" style={{ background: 'var(--nb-accent-soft)', boxShadow: 'inset 4px 0 0 var(--nb-accent)', opacity: 0 }} />
              )}
              {sentences.map((sentence, i) => {
                const current = i === index;
                return (
                  <button
                    key={i}
                    ref={current ? currentRef : undefined}
                    type="button"
                    onClick={() => goTo(i)}
                    aria-current={current ? 'true' : undefined}
                    className={`relative text-left transition-colors duration-200 ${
                      layout === 'sentences'
                        ? 'block w-full rounded-[10px] px-5 py-2.5'
                        : 'inline rounded px-1 decoration-2 underline-offset-8'
                    } ${current && layout === 'passage' ? 'underline' : ''}`}
                    style={{
                      background: current && layout === 'passage' ? 'var(--nb-accent-soft)' : undefined,
                      color: current ? 'var(--nb-ink)' : 'var(--nb-muted)',
                      fontWeight: current ? 600 : 400,
                    }}
                  >
                    {sentence}{' '}
                  </button>
                );
              })}
            </div>
          </article>
        </section>
      </div>
    </div>
  );
}

import { useId, useState } from 'react';
import { FileUp } from 'lucide-react';
import { FileAnswers, FileQuestion, RATE_LIMITS } from '../utils/sampleTimes';
import { Notice } from './ui';

/** Asks what a file does not say. The rate has no suggestion, because a suggested number would be taken for a fact. */
export function FileQuestionForm({ name, question, onAnswer, onCancel }: { name: string; question: FileQuestion; onAnswer: (a: FileAnswers) => void; onCancel: () => void }) {
  const id = useId();
  const [rate, setRate] = useState('');
  const [horizontal, setHorizontal] = useState(question.horizontal);
  const [vertical, setVertical] = useState(question.vertical);
  const hz = Number(rate);
  const wrong = rate !== '' && !(hz >= RATE_LIMITS.min && hz <= RATE_LIMITS.max);
  const same = horizontal === vertical;
  const column = (label: string, value: number, set: (v: number) => void) => (
    <label className="text-xs font-medium">
      <span className="mb-1.5 block">{label}</span>
      <select className="nb-field min-h-12 !w-auto text-sm" value={value} onChange={(e) => set(Number(e.target.value))}>
        {value < 0 && <option value={-1}>none</option>}
        {question.columns.map((c, i) => (
          <option key={i} value={i}>
            {c || `column ${i + 1}`}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <Notice tone="warn">
      <form
        aria-label="Missing information of the file"
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (rate !== '' && !wrong && !same) onAnswer({ sampleRateHz: hz, horizontal, vertical });
        }}
      >
        <p className="text-sm leading-relaxed">
          <strong>{name}</strong> holds {question.rows.toLocaleString('en-US')} rows, but no times. Enter how many samples per second were recorded. It is not guessed, because every time and every frequency depends on it.
        </p>
        <div className="flex flex-wrap items-end gap-4">
          <label className="text-xs font-medium">
            <span className="mb-1.5 block">Samples per second</span>
            <input className="nb-field min-h-12 !w-36 font-mono" inputMode="decimal" autoFocus value={rate} aria-invalid={wrong} aria-describedby={`${id}-rate`} onChange={(e) => setRate(e.target.value.trim())} />
          </label>
          {column('Horizontal channel', horizontal, setHorizontal)}
          {column('Vertical channel', vertical, setVertical)}
          <button type="submit" className="nb-btn nb-btn-primary" disabled={rate === '' || wrong || same}>
            <FileUp className="h-4 w-4" aria-hidden="true" />
            Open with this
          </button>
          <button type="button" className="nb-btn" onClick={onCancel}>
            Cancel
          </button>
        </div>
        <p id={`${id}-rate`} className="text-xs leading-relaxed">
          {wrong ? `A number from ${RATE_LIMITS.min} to ${RATE_LIMITS.max}.` : same ? 'Choose two different columns.' : 'Chords uses 500 for the NPG Lite and 250 for some other boards.'}
        </p>
      </form>
    </Notice>
  );
}

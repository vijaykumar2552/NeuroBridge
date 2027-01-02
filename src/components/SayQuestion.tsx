import { Volume2 } from 'lucide-react';
import { GestureHints } from './EyeGlyph';
import { SimulatePad } from './SignalBar';
import { Dialog, deliberate } from './ui';

/** Asks before a sentence is spoken. The screen that shows it answers the eye movements: left cancels, a double blink speaks. */
export function SayQuestion({ text, onCancel, onSay }: { text: string; onCancel: () => void; onSay: () => void }) {
  return (
    <Dialog title="Say this?" onClose={onCancel}>
      <p className="nb-muted mt-2 text-sm">Not spoken yet. Looking left closes this, and nothing is spoken.</p>
      <p className="nb-ask mt-4 mb-5 rounded-2xl border p-5 text-[1.75rem] leading-snug font-semibold" style={{ background: 'var(--nb-sunken)', borderColor: 'var(--nb-control-line)' }}>“{text}”</p>
      <div className="flex flex-col-reverse gap-3 sm:flex-row">
        {/* First in the page order, so an accidental Enter cancels. */}
        <button type="button" className="nb-btn min-h-14 flex-1 text-base" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="nb-btn nb-btn-primary min-h-14 flex-1 text-base" onClick={deliberate(onSay)}>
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
  );
}

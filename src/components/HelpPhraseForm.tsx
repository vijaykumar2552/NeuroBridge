import { FormEvent, useState } from 'react';
import { HelpPhrase } from '../utils/storage';
import { Notice } from './ui';

export type Category = HelpPhrase['category'];
export const CATEGORIES: Category[] = ['Urgent', 'Care', 'Comfort'];
export const HEADINGS: Record<Category, string> = { Urgent: 'Urgent', Care: 'Care and support', Comfort: 'Comfort' };

/** Adds a request to the Help screen. Used there and in the Advanced Settings. */
export function HelpPhraseForm({ onAdd, onClose }: { onAdd: (phrase: HelpPhrase) => void; onClose: () => void }) {
  const [form, setForm] = useState<{ label: string; message: string; category: Category }>({ label: '', message: '', category: 'Comfort' });
  const [formError, setFormError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!form.label.trim() || !form.message.trim()) return setFormError('Fill in both the button text and the message.');
    onAdd({ id: `custom-help-${Date.now()}`, label: form.label.trim(), message: form.message.trim(), category: form.category });
    onClose();
  };

  return (
    <form onSubmit={submit} className="nb-rise nb-card space-y-4 p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          Button text
          <input className="nb-field mt-1" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} />
        </label>
        <label className="block text-sm font-medium">
          Group
          <select className="nb-field mt-1" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as Category })}>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {HEADINGS[c]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="block text-sm font-medium">
        Message to speak
        <input className="nb-field mt-1" value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} />
      </label>
      {formError && (
        <Notice tone="bad" live="assertive">
          {formError}
        </Notice>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" className="nb-btn" onClick={() => onClose()}>
          Cancel
        </button>
        <button type="submit" className="nb-btn nb-btn-primary">
          Save request
        </button>
      </div>
    </form>
  );
}

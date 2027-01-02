import { Check } from 'lucide-react';
import type { AppSettings } from '../utils/storage';

const THEMES: ReadonlyArray<readonly [AppSettings['theme'], string]> = [
  ['light', 'Light'],
  ['dark', 'Dark'],
  ['system', 'System'],
];

/** The three themes as small pictures of the app. The picture is drawn with the colours of the theme it stands for. */
export function ThemeTiles({ value, onChange }: { value: AppSettings['theme']; onChange: (theme: AppSettings['theme']) => void }) {
  return (
    <div role="group" aria-label="Theme" className="grid grid-cols-3 gap-2 sm:gap-3">
      {THEMES.map(([id, name]) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)} className="nb-tile">
          <span className="nb-tile-picture" data-look={id} aria-hidden="true">
            <i />
            <b />
            <b />
            <svg viewBox="0 0 60 16" preserveAspectRatio="none">
              <path d="M0 9h16l3-6 4 11 4-8 2 3h31" fill="none" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
            </svg>
          </span>
          <span className="flex items-center justify-center gap-1.5 text-sm font-semibold">
            {value === id && <Check className="nb-pop h-4 w-4" aria-hidden="true" />}
            {name}
          </span>
        </button>
      ))}
    </div>
  );
}

import { BedSingle, BellRing, Cable, Frown, GlassWater, HandHelping, Lamp, LucideIcon, MessageSquareText, Pill, Thermometer, Toilet } from 'lucide-react';

/** The requests the app comes with. One a person wrote has no symbol of its own, because its meaning is not known. */
const SYMBOLS: Record<string, LucideIcon> = {
  'help-water': GlassWater,
  'help-position': BedSingle,
  'help-temp': Thermometer,
  'help-lights': Lamp,
  'help-caregiver': HandHelping,
  'help-bathroom': Toilet,
  'help-electrodes': Cable,
  'help-medication': Pill,
  'help-pain': Frown,
  'help-urgent': BellRing,
};

/** A picture for those who recognise one faster than words. The words always stand beside it. */
export function HelpSymbol({ id, className = '' }: { id: string; className?: string }) {
  const Icon = SYMBOLS[id] ?? MessageSquareText;
  return (
    <span className={`nb-help-symbol ${className}`} aria-hidden="true">
      <Icon strokeWidth={1.75} />
    </span>
  );
}

/** Columns that leave no single card alone in the last row. */
export const helpColumns = (count: number): string => (count <= 2 ? '' : count % 4 === 0 ? 'xl:grid-cols-4' : 'xl:grid-cols-3');

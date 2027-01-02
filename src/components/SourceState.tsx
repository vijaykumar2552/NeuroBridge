import { ChevronRight } from 'lucide-react';
import { useEngineSnapshot } from '../engine/react';
import { SOURCE_ICON, SOURCE_TEXT } from './ui';

const QUALITY = { good: ['Good signal', '--nb-ok'], fair: ['Fair signal', '--nb-warn'], poor: ['Poor signal', '--nb-bad'], none: ['Quality not known yet', '--nb-line-strong'] } as const;

/** Where the signal comes from and how good it is, always beside the page. */
export function SourceState({ collapsed, onOpen }: { collapsed: boolean; onOpen: () => void }) {
  const s = useEngineSnapshot();
  const { kind } = s.source;
  const none = kind === 'DISCONNECTED';
  // A board without electrodes can pass every check, but nothing in it is a good eye signal.
  const [words, tone] = none
    ? (['Nothing is connected', '--nb-line-strong'] as const)
    : s.silent
      ? (['No data arrives', '--nb-bad'] as const)
      : s.source.benchOnly && s.quality.tier === 'good'
        ? (['Bench signal', '--nb-line-strong'] as const)
        : QUALITY[s.quality.tier];
  const Icon = SOURCE_ICON[kind];
  return (
    <button type="button" data-testid="source-state" onClick={onOpen} aria-label={`Signal source: ${SOURCE_TEXT[kind]}. ${words}.`} className={`nb-source-state group ${collapsed ? 'justify-center !px-0' : ''}`}>
      <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px]" style={{ background: 'var(--nb-control)' }}>
        <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
        <span className="absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full border-2" style={{ background: `var(${tone})`, borderColor: 'var(--nb-nav)' }} aria-hidden="true" />
      </span>
      {!collapsed && (
        <>
          <span className="min-w-0 flex-1 text-left">
            <span className="block truncate text-[0.8125rem] font-semibold">{SOURCE_TEXT[kind]}</span>
            <span className="nb-muted block truncate text-xs">{words}</span>
          </span>
          <ChevronRight className="nb-muted h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
        </>
      )}
    </button>
  );
}

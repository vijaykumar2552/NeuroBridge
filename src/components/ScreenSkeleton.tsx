import type { LucideIcon } from 'lucide-react';
import { VIEW_TITLE, ViewId } from '../types';

type Shape = 'chart' | 'cards' | 'list' | 'steps';
const SHAPE: Partial<Record<ViewId, Shape>> = { control: 'chart', analytics: 'chart', monitor: 'chart', visualizer: 'chart', fft: 'chart', lab: 'chart', hardware: 'steps', calibration: 'steps', history: 'list' };

/**
 * The coming screen while its code loads: its real name and symbol, and the outline of its parts. Where a chart will
 * be there is an empty grid with a level line, so that nothing here can be taken for a signal.
 */
export function ScreenSkeleton({ view, icon: Icon }: { view: ViewId; icon?: LucideIcon }) {
  const shape = SHAPE[view] ?? 'cards';
  const block = (height: string, delay = 0) => <div className={`nb-skeleton ${height}`} style={{ animationDelay: `${delay}ms` }} />;
  return (
    <div role="status" data-testid="screen-skeleton" data-shape={shape}>
      <span className="sr-only">Loading…</span>
      <div aria-hidden="true" className="space-y-6">
        <div className="flex items-start gap-4">
          <span className="nb-icon nb-icon-solid nb-title-icon max-sm:hidden">{Icon && <Icon className="h-7 w-7" />}</span>
          <div className="min-w-0 flex-1 space-y-2.5 pt-0.5">
            <p className="text-[1.75rem] leading-[1.15] font-bold tracking-[-0.028em] sm:text-[2.125rem]">{VIEW_TITLE[view]}</p>
            <div className="nb-skeleton h-4 max-w-96" />
          </div>
        </div>
        {shape === 'chart' && (
          <div className="nb-card space-y-4 p-5">
            {block('h-14')}
            <div className="flex gap-2">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="nb-skeleton h-9 w-28 max-sm:hidden" style={{ animationDelay: `${i * 70}ms` }} />
              ))}
            </div>
            <div className="nb-skeleton nb-skeleton-chart h-80" />
          </div>
        )}
        {shape === 'steps' && (
          <div className="nb-card space-y-5 p-5">
            <div className="flex items-center gap-3">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="nb-skeleton h-9 flex-1" style={{ animationDelay: `${i * 70}ms` }} />
              ))}
            </div>
            {block('h-52', 120)}
          </div>
        )}
        {shape === 'list' ? (
          <div className="nb-card space-y-3 p-5">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="nb-skeleton h-14" style={{ animationDelay: `${i * 70}ms` }} />)}</div>
        ) : (
          <div className="grid gap-6 md:grid-cols-2">
            {[0, 1, ...(shape === 'cards' ? [2, 3] : [])].map((i) => (
              <div key={i} className="nb-card space-y-3 p-5">
                <div className="nb-skeleton h-6 w-40" />
                {block('h-28', i * 70)}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

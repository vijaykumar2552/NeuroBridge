import { ArrowRight, ListChecks, RotateCcw } from 'lucide-react';
import { useConfigurationLocked } from '../../engine/react';
import { toast } from '../Toaster';
import { Card } from '../ui';
import { SETTINGS_COUNT, changedSettings } from './changed';
import { SettingsProps, resetOf } from './parts';
import { AdvancedSection, SECTIONS, SECTION_GROUPS } from './sections';

/** The first page of the advanced settings: what differs from the standard, and the way to every section. */
export function AdvancedOverview({ settings, update, onSection }: SettingsProps & { onSection: (s: AdvancedSection) => void }) {
  const locked = useConfigurationLocked();
  const changed = changedSettings(settings);
  return (
    <>
      <Card
        title="Different from the standard"
        icon={ListChecks}
        aside={<span className="nb-muted text-sm tabular-nums" data-testid="changed-count">{changed.length} of {SETTINGS_COUNT}</span>}
      >
        {changed.length === 0 ? (
          <p className="nb-muted text-sm leading-relaxed">Every setting has its standard value. Whatever is changed appears here, with a way back.</p>
        ) : (
          <ul className="nb-settings" data-testid="changed-settings">
            {changed.map((c) => (
              <li key={c.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 py-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
                <p className="min-w-0 text-sm">
                  <span className="block font-semibold">{c.name}</span>
                  <span className="nb-muted block text-[0.8125rem]">{SECTIONS.find((s) => s.id === c.section)!.title}</span>
                </p>
                <p className="min-w-0 text-sm max-sm:col-start-1">
                  <span className="block font-semibold" style={{ color: 'var(--nb-accent-ink)' }}>{c.now}</span>
                  <span className="nb-muted block text-[0.8125rem]">Standard: {c.standard}</span>
                </p>
                <p className="flex items-center gap-1 max-sm:col-start-2 max-sm:row-span-2 max-sm:row-start-1">
                  <button type="button" className="nb-btn nb-btn-quiet nb-btn-icon" data-tip="Open the section" data-tip-side="left" aria-label={`Open the section of ${c.name}`} onClick={() => onSection(c.section)}>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="nb-btn nb-btn-quiet nb-btn-icon"
                    data-tip="Reset to standard"
                    data-tip-side="left"
                    aria-label={`Reset ${c.name} to standard`}
                    // The filter belongs to a running recording and stays as it is until that ends.
                    disabled={locked && c.key === 'notchFilterEnabled'}
                    onClick={() => {
                      resetOf({ settings, update }, c.key).run();
                      toast(`${c.name}: standard value restored.`);
                    }}
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  </button>
                </p>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {SECTION_GROUPS.map(({ heading, items }) => (
        <section key={heading} aria-label={heading}>
          <h4 className="nb-muted mb-2 text-sm font-semibold">{heading}</h4>
          <div className="grid gap-3 md:grid-cols-2">
            {items.map(({ id, title, text, icon: Icon }) => {
              const n = changed.filter((c) => c.section === id).length;
              return (
                <button key={id} type="button" className="nb-card nb-card-action flex cursor-pointer items-start gap-3.5 p-4 text-left" onClick={() => onSection(id)}>
                  <span className="nb-icon shrink-0">
                    <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-semibold">
                      {title}
                      {n > 0 && <span className="nb-changed">{n} changed</span>}
                    </span>
                    <span className="nb-muted mt-0.5 block text-[0.8125rem] leading-relaxed">{text}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </>
  );
}

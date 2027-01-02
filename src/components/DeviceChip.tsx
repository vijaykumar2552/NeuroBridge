import { LoaderCircle, Plug, TriangleAlert, Unplug } from 'lucide-react';
import { DeviceController } from '../device/useNpgLite';
import { connectionStatus } from './connectionStatus';

const TONE = {
  idle: { className: 'nb-tone-idle', icon: Unplug },
  busy: { className: 'nb-tone-warn', icon: LoaderCircle },
  ok: { className: 'nb-tone-ok', icon: Plug },
  warn: { className: 'nb-tone-warn', icon: TriangleAlert },
  bad: { className: 'nb-tone-bad', icon: TriangleAlert },
} as const;

/**
 * State of the real device, on every screen. It says nothing about the simulator, whose
 * signal is named in the line below. Narrow windows show the symbol alone.
 */
export function DeviceChip({ device, onOpen }: { device: DeviceController; onOpen: () => void }) {
  const { title, tone } = connectionStatus(device);
  const { className, icon: Icon } = TONE[tone];
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Device: ${title}`}
      data-tip={`Device: ${title}`}
      data-tip-side="below"
      className={`flex min-h-[var(--nb-target)] min-w-[var(--nb-target)] shrink-0 items-center justify-center gap-2 rounded-full border border-current/25 text-[0.8125rem] font-semibold whitespace-nowrap transition-colors duration-200 max-sm:hidden xl:px-3.5 ${className}`}
    >
      <Icon className={`h-4 w-4 ${tone === 'busy' ? 'nb-spin' : ''}`} aria-hidden="true" />
      <span className="max-xl:hidden">{tone === 'idle' ? 'No device' : title}</span>
      {tone === 'ok' && <span className="nb-live-dot max-xl:hidden" aria-hidden="true" />}
    </button>
  );
}

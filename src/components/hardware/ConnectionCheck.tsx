import { useState } from 'react';
import { ArrowRight, ListChecks, RefreshCw, RotateCcw, Unplug, Usb, X } from 'lucide-react';
import { isUsbSupported } from '../../device/npgLiteConnection';
import type { DeviceController } from '../../device/useNpgLite';
import type { Step, StepId } from '../../hardware/connectionSteps';
import { Reveal } from '../Motion';
import { Card, Notice } from '../ui';
import { StepIcon, StepWord, stepWord } from './parts';
import { Hardware, discovery } from './useHardware';

/** What each step looks at, for someone who meets it for the first time. */
const ABOUT: Record<StepId, string> = {
  socket: 'A USB socket notices by itself when something is plugged in, before any driver is involved.',
  number: 'Every USB device gives a number for its maker and its kind. A damaged cable often lets it start, but not say its number.',
  interface: 'Windows chooses a driver for the serial part of the board. The driver belongs to Windows; nothing has to be installed.',
  port: 'The driver makes a COM port, through which programs talk to the board.',
  access: 'Only one program can hold a serial port. The browser asks you which port this page may use.',
  protocol: 'NeuroBridge sends STOP and WHORU, and the board has to answer with its name. Nothing is written to its memory.',
  packets: 'After START the board sends packets with a counter and one value for every input.',
  steady: 'The counter shows whether packets are missing. Ten seconds in one piece count as steady.',
};

export function ConnectionCheck({ hw, device }: { hw: Hardware; device: DeviceController }) {
  const { steps } = hw;
  // Where something happens or went wrong. Without that, the next thing that can be done, before what nobody can look at.
  const current = (['failed', 'running', 'pending', 'blocked'] as const).map((state) => steps.find((s) => s.state === state)).find((s) => s !== undefined) ?? steps[steps.length - 1];
  const [chosen, setChosen] = useState<StepId | null>(null);
  const step = steps.find((s) => s.id === chosen) ?? current;
  const passed = steps.filter((s) => s.state === 'passed').length;

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <Card title="From the socket to a steady signal" icon={ListChecks} aside={<span className="nb-muted font-mono text-xs tabular-nums" data-testid="hw-passed">{passed} of {steps.length} passed</span>}>
        <p role="status" className="sr-only">
          {current.name}: {stepWord(current.state)}. {current.text}
        </p>
        <ol className="nb-way" aria-label="Connection check">
          {steps.map((s, i) => (
            <li key={s.id} data-state={s.state} data-step={s.id}>
              <button type="button" aria-pressed={s.id === step.id} onClick={() => setChosen(s.id === current.id ? null : s.id)}>
                <span className="nb-way-mark" aria-hidden="true">
                  <StepIcon state={s.state} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="font-semibold">
                      <span className="nb-muted font-mono font-normal">{i + 1}</span> {s.name}
                    </span>
                    <StepWord state={s.state} />
                  </span>
                  <span className="nb-muted block text-[0.8125rem] leading-snug">{s.text}</span>
                  {s.progress !== undefined && (
                    <span className="mt-2 block h-1.5 overflow-hidden rounded-full" style={{ background: 'var(--nb-control-line)' }}>
                      <span className="block h-full origin-left rounded-full transition-transform duration-500" style={{ background: 'var(--nb-accent)', transform: `scaleX(${s.progress})` }} />
                    </span>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ol>
      </Card>

      <div className="space-y-6">
        <Card>
          <Reveal id={step.id}>
            <StepDetail step={step} number={steps.indexOf(step) + 1} />
          </Reveal>
        </Card>
        <Connect hw={hw} device={device} />
      </div>
    </div>
  );
}

function StepDetail({ step, number }: { step: Step; number: number }) {
  return (
    <div data-testid="hw-step" data-step={step.id} data-state={step.state}>
      <p className="nb-muted flex items-center gap-2 text-xs font-medium">
        Step {number} <StepIcon state={step.state} /> <StepWord state={step.state} />
      </p>
      <h3 className="mt-1 text-xl font-bold tracking-[-0.015em]">{step.name}</h3>
      <p className="mt-3 text-[0.9375rem] font-medium">{step.text}</p>
      {step.next && (
        <div className="mt-4">
          <Notice tone={step.state === 'failed' ? 'warn' : 'info'}>
            <strong>What to do: </strong>
            {step.next}
          </Notice>
        </div>
      )}
      {step.evidence.length > 0 && (
        <>
          <p className="nb-muted mt-5 text-xs font-medium">Evidence</p>
          <ul className="mt-1.5 space-y-1.5 text-sm">
            {step.evidence.map((e) => (
              <li key={e} className="border-l-2 pl-3" style={{ borderColor: 'var(--nb-control-line)' }}>
                {e}
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="nb-muted mt-5 border-t pt-4 text-[0.8125rem] leading-relaxed" style={{ borderColor: 'var(--nb-line)' }}>
        {ABOUT[step.id]}
      </p>
    </div>
  );
}

function Connect({ hw, device }: { hw: Hardware; device: DeviceController }) {
  const [confirmed, setConfirmed] = useState(false);
  const { phase, known } = device;
  const busy = phase === 'choosing' || phase === 'connecting' || phase === 'reconnecting';
  return (
    <Card title="Connect by USB" icon={Usb}>
      {device.hint && (
        <div className="mb-4">
          <Notice live="polite">{device.hint}</Notice>
        </div>
      )}
      {phase === 'idle' && (
        <>
          <label className="nb-check text-sm leading-relaxed">
            <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
            No electrodes are attached to a person, and no electrode cables are in the board.
          </label>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="nb-btn nb-btn-primary" disabled={!confirmed || !isUsbSupported()} onClick={() => void device.connect('usb')}>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
              Choose port and connect
            </button>
            {known?.transport === 'usb' && (
              <button type="button" className="nb-btn" disabled={!confirmed} onClick={() => void device.reconnect()}>
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Reconnect
              </button>
            )}
            <button type="button" className="nb-btn" disabled={hw.discovery.helper === 'starting'} onClick={discovery.start}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Check USB again
            </button>
          </div>
        </>
      )}
      {busy && (
        <button type="button" className="nb-btn" onClick={device.cancel}>
          <X className="h-4 w-4" aria-hidden="true" />
          Cancel
        </button>
      )}
      {phase === 'streaming' && (
        <button type="button" className="nb-btn" onClick={() => void device.disconnect()}>
          <Unplug className="h-4 w-4" aria-hidden="true" />
          Disconnect
        </button>
      )}
      <p className="nb-muted mt-4 text-[0.8125rem] leading-relaxed">This check never flashes firmware, resets the board or changes anything electrical. By USB the board may only be used on a bench, never with a person.</p>
    </Card>
  );
}

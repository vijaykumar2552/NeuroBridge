import { useRef } from 'react';
import { Activity, AudioWaveform, Filter, HeartPulse, Layers2, ListChecks, Waves } from 'lucide-react';
import { useEngineSnapshot } from '../engine/react';
import type { ViewId } from '../types';
import { formatDurationMs } from '../utils/eogSimulator';
import { Reveal } from './Motion';
import { Card, EmptyState, Fact, Notice, PageHeader } from './ui';
import { unitText } from './visualizer/canvasKit';
import { ClearButton, FullScreenButton, InputSwitches, PictureFacts, ScaleControls, SnapshotButton, Transport, useFullScreen, useInputCount } from './visualizer/Controls';
import { FilterPanel } from './visualizer/FilterPanel';
import { HistoryStrip } from './visualizer/HistoryStrip';
import { MeasureButton, MeasurePanel } from './visualizer/MeasurePanel';
import { HealthPanel } from './visualizer/HealthPanel';
import { useSignalView } from './visualizer/useSignalView';
import { SourceWord } from './visualizer/SourceWord';
import { ScopeKind, WaveScope } from './visualizer/WaveScope';

/** Every input of the source as it was received, and filtered beside it. */
export function SignalVisualizerView({ theme, onNavigate }: { theme: string; onNavigate: (view: ViewId) => void }) {
  const [view, state] = useSignalView();
  const s = useEngineSnapshot();
  const count = useInputCount();
  const { source } = view.look();
  const inputs = Array.from({ length: count }, (_, i) => i).filter((i) => !state.hidden.includes(i));
  const { kind } = source;
  const none = kind === 'DISCONNECTED';
  const unit = unitText(source.unit);
  const where = kind === 'SIMULATED' ? 'Simulated values, not measured' : kind === 'LIVE' ? 'Samples of the connected device' : kind === 'RECORDED' ? 'Samples of a recording' : 'No source';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Signal Visualizer"
        description="Every input of the source, sample by sample. Pausing or moving the picture never stops the device, eye control or a recording."
        actions={
          <button type="button" className="nb-btn" onClick={() => onNavigate('fft')}>
            <Waves className="h-4 w-4" aria-hidden="true" />
            FFT Visualizer
          </button>
        }
      />

      <Card className="space-y-5">
        <dl className="nb-readout">
          <Fact label="Source" tone={kind === 'SIMULATED' || none ? 'var(--nb-warn)' : undefined}>
            {kind === 'SIMULATED' ? 'SIMULATED' : kind === 'LIVE' ? 'Device' : kind === 'RECORDED' ? 'Recording' : 'None'}
          </Fact>
          <Fact label="Inputs">{count || '–'}</Fact>
          <Fact label="Unit">{none ? '–' : unit}</Fact>
          <Fact label="Picture" tone={state.paused ? 'var(--nb-warn)' : undefined}>{state.paused ? 'Stopped' : none ? '–' : s.silent ? 'No data' : 'Live'}</Fact>
          <Fact label="Recording" tone={s.recording ? 'var(--nb-bad)' : undefined}>
            {s.recording && <span className="nb-live-dot" aria-hidden="true" />}
            {s.recording ? formatDurationMs(s.recording.elapsedMs) : 'Off'}
          </Fact>
        </dl>
        {source.unit === 'counts' && !none && (
          <p className="nb-muted text-[0.8125rem]">The board sends converter counts. Its amplification is not reported, so they are not turned into microvolts.</p>
        )}
        {state.paused && (kind !== s.source.kind || source.label !== s.source.label) && (
          <Notice tone="warn">
            The stopped picture belongs to an earlier source: {source.label}. {s.source.kind === 'DISCONNECTED' ? 'Nothing is connected now.' : `Now in use: ${s.source.label}.`}
          </Notice>
        )}
        <ScaleControls />
        {count > 0 && <InputSwitches count={count} />}
      </Card>

      {count === 0 ? (
        <Card>
          <EmptyState icon={Activity} title={none ? 'No source' : 'Waiting for the first samples'}>
            {none ? 'Connect a device, play a recording or choose the simulator under Device.' : 'Inputs appear here as soon as the source sends something that can be read.'}
          </EmptyState>
        </Card>
      ) : inputs.length === 0 ? (
        <Card>
          <EmptyState icon={ListChecks} title="No input is selected">
            Choose at least one input above. The source goes on meanwhile.
          </EmptyState>
        </Card>
      ) : (
        // The first picture stays where it is and changes over to what is chosen. Only the second one comes and goes.
        <>
          <ScopeCard kind={state.shown === 'both' ? 'raw' : state.shown} inputs={inputs} theme={theme} where={where} first paused={state.paused} />
          <Reveal id={state.shown === 'both' ? 'filtered' : null}>
            {state.shown === 'both' && <ScopeCard kind="filtered" inputs={inputs} theme={theme} where={where} first={false} paused={state.paused} />}
          </Reveal>
        </>
      )}

      <Card title="Filters of the picture" icon={Filter}>
        <FilterPanel count={Math.max(1, count)} />
      </Card>
      <Card title="Signal check" icon={HeartPulse}>
        <HealthPanel />
      </Card>
      <p className="nb-muted text-[0.8125rem] leading-relaxed">
        The last 60 seconds of every input are kept for looking back. Recordings and their files hold the two eye channels, received and filtered, as before. “Save this window” writes every input of the part on show into a plain table; a missing sample is a row with NaN, which means “no number”.
      </p>
    </div>
  );
}

const SCOPE = {
  raw: { name: 'Raw waveform', icon: Activity, says: 'Drawn exactly as received.' },
  filtered: { name: 'Filtered waveform', icon: AudioWaveform, says: 'Drawn after the filters listed below.' },
  combined: { name: 'Raw and filtered waveform', icon: Layers2, says: 'The grey line is the signal as received, the coloured one is the same signal after the filters listed below. The grey line is moved up or down as a whole; the number is written in the picture.' },
} as const;

function ScopeCard({ kind, inputs, theme, where, first, paused }: { kind: ScopeKind; inputs: number[]; theme: string; where: string; first: boolean; paused: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const screen = useFullScreen(box);
  const { name, icon, says } = SCOPE[kind];
  return (
    <div ref={box} className={screen.on ? 'nb-full' : undefined}>
      <Card
        className={screen.on ? 'nb-full-card' : ''}
        title={name}
        icon={icon}
        aside={
          <span className="flex flex-wrap items-center gap-2">
            <SourceWord />
            {kind !== 'filtered' && (
              <span className="nb-kind" data-kind="raw">
                RAW
              </span>
            )}
            {kind !== 'raw' && (
              <span className="nb-kind" data-kind="filtered">
                FILTERED
              </span>
            )}
            <FullScreenButton screen={screen} name={name} />
          </span>
        }
      >
        <div className={screen.on ? 'flex min-h-0 flex-1 flex-col gap-4' : 'space-y-4'}>
          {(first || screen.on) && (
            <Transport>
              <MeasureButton />
              <SnapshotButton />
              <ClearButton />
            </Transport>
          )}
          <WaveScope kind={kind} inputs={inputs} theme={theme} fill={screen.on} height={340} testId={`scope-${kind}`} label={`${name} of ${inputs.length} ${inputs.length === 1 ? 'input' : 'inputs'}. ${where}.`} />
          {(first || screen.on) && <HistoryStrip inputs={inputs} theme={theme} />}
          {(first || screen.on) && <MeasurePanel inputs={inputs} />}
          {(first || screen.on) && <PictureFacts />}
          <p className="nb-muted text-xs">{where}. {says} Point at the picture, or use the arrow keys on it, to read values. {paused ? 'Drag it to move through the last minute.' : first || screen.on ? 'The strip below it holds the last minute.' : ''}</p>
        </div>
      </Card>
    </div>
  );
}

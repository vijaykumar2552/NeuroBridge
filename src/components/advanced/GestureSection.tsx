import { useState } from 'react';
import { HeartHandshake, ListTree, Play, Square, Target } from 'lucide-react';
import { BENCH_ONLY_TEXT, canControl } from '../../engine/commandGate';
import { useEngine, useEngineSnapshot, useGestureCommands } from '../../engine/react';
import { GestureCommand } from '../../engine/types';
import { EyeGlyph } from '../EyeGlyph';
import { GESTURE_TEXT, SimulatePad, asCommand } from '../SignalBar';
import { Card, Notice, SourceBadge, Switch, useFolding } from '../ui';
import { unitText } from '../visualizer/canvasKit';
import { Facts, Tag, millis } from './parts';
import type { AdvancedSection } from './sections';

const ORDER: GestureCommand[] = ['left', 'right', 'blink', 'double_blink'];
const glyph = (gesture: GestureCommand) => ({ className }: { className?: string }) => <EyeGlyph gesture={gesture} className={className} />;
const GLYPHS = { left: glyph('left'), right: glyph('right'), blink: glyph('blink'), double_blink: glyph('double_blink') };

/** What the screens do with each movement. The same in every version of the user guide. */
const ACTIONS: Record<GestureCommand, Array<[string, string]>> = {
  left: [
    ['Dashboard, Help', 'Previous item'],
    ['Read', 'Previous sentence'],
    ['Write', 'Move back, pauses scanning'],
    ['Questions', 'Cancel'],
  ],
  right: [
    ['Dashboard, Help', 'Next item'],
    ['Read', 'Next sentence'],
    ['Write', 'Move on, pauses scanning'],
  ],
  blink: [
    ['Dashboard', 'Open the marked item'],
    ['Read', 'Start or stop reading aloud'],
    ['Write, Help', 'Start scanning, then choose'],
  ],
  double_blink: [
    ['Questions', 'Confirm'],
    ['Write', 'One step back'],
    ['Elsewhere', 'Back to the dashboard'],
  ],
};

/** What NeuroBridge can still do when somebody cannot make one of the movements, and the setting that helps. */
const WITHOUT: Record<GestureCommand, { text: string; setting?: [name: string, section: AdvancedSection] }> = {
  left: {
    text: 'It cancels questions. In Help, a time limit can end a question as “no” instead. For Write and Quick Needs, see “Ask before” below.',
    setting: ['Time to answer in Help', 'timing'],
  },
  right: { text: 'Scanning and reading aloud move on by themselves, and on the Dashboard looking left reaches every item too.' },
  blink: { text: 'Nothing can be chosen by eye without it. In Write, a switch that works as the Space key can choose while scanning runs.', setting: ['Start scanning automatically', 'timing'] },
  double_blink: {
    text: 'It confirms questions. Set “Ask before” to “Nothing”, and Write and Quick Needs speak after one blink, also after one that was not meant. Help always asks; somebody else can press the button there.',
    setting: ['Ask before', 'communication'],
  },
};

const CONFIRMS: Record<GestureCommand, string> = {
  left: 'Acts at once',
  right: 'Acts at once',
  blink: 'Waits until a second blink is ruled out',
  double_blink: 'Acts at once',
};

export function GestureSection({ cooldownMs, onSection }: { cooldownMs: number; onSection: (s: AdvancedSection) => void }) {
  const engine = useEngine();
  const folding = useFolding();
  const s = useEngineSnapshot();
  const [testFrom, setTestFrom] = useState<number | null>(null);
  const testing = testFrom !== null;
  const t = s.calibration.thresholds;
  const unit = unitText(s.source.unit);
  const { kind } = s.source;

  // During a test the movements stop here and control nothing.
  useGestureCommands(() => (testing ? undefined : false));

  const detection: Record<GestureCommand, string> = {
    left: `Below ${t.horizontalLeftThresholdUv} ${unit}, horizontal`,
    right: `Above ${t.horizontalRightThresholdUv} ${unit}, horizontal`,
    blink: `Above ${t.blinkThresholdUv} ${unit}, vertical`,
    double_blink: `Two blinks, ${Math.round(t.doubleBlinkMinGapMs)} to ${Math.round(t.doubleBlinkMaxGapMs)} ms apart`,
  };
  const results = testing ? s.log.filter((e) => e.wallTime >= testFrom) : [];

  return (
    <>
      <section aria-label="Eye control" className="nb-card flex flex-wrap items-center gap-x-5 gap-y-2 p-5">
        <p className="min-w-0 flex-1 basis-60 text-sm">
          <span className="block font-semibold">Eye control</span>
          <span className="nb-muted">{s.source.benchOnly ? BENCH_ONLY_TEXT : 'Switches all four movements on or off together.'} Mouse, touch and keyboard always work.</span>
        </p>
        <Switch label="" ariaLabel="Eye control for all movements" checked={s.armed} disabled={!canControl(s.source)} onChange={(on) => engine.setArmed(on)} />
      </section>

      <div className="grid gap-5 md:grid-cols-2">
        {ORDER.map((g) => {
          const seen = s.log.filter((e) => e.gesture === g);
          const facts = (
              <Facts
                rows={[
                  ...ACTIONS[g],
                  ['Detected when', detection[g]],
                  ['Pause afterwards', millis(cooldownMs)],
                  ['Confirmation', CONFIRMS[g]],
                  ['Seen recently', seen.length === 0 ? 'Not yet' : `${seen.length}, last at ${new Date(seen[0].wallTime).toLocaleTimeString()}`],
                ]}
              />
          );
          if (folding)
            return (
              <Card key={g} title={GESTURE_TEXT[g]} icon={GLYPHS[g]} aside={<span className="text-sm font-semibold">{s.armed ? 'Enabled' : 'Off with eye control'}</span>}>
                {facts}
              </Card>
            );
          return (
            <section key={g} aria-label={GESTURE_TEXT[g]} className="nb-card p-5">
              <div className="mb-3 flex items-center gap-3">
                <span className="nb-icon nb-icon-large">
                  <EyeGlyph gesture={g} className="h-6 w-6" />
                </span>
                <h3 className="flex-1 font-bold">{GESTURE_TEXT[g]}</h3>
                <span className="text-xs font-semibold" style={{ color: s.armed ? 'var(--nb-ok)' : 'var(--nb-muted)' }}>
                  {s.armed ? 'Enabled' : 'Off with eye control'}
                </span>
              </div>
              {facts}
            </section>
          );
        })}
      </div>

      <Card title="Changing the movements" icon={ListTree} aside={<Tag kind="fixed" />}>
        <p className="nb-muted max-w-[72ch] text-sm leading-relaxed">
          What each movement does is the same everywhere and cannot be changed. Each screen needs all four: without a blink nothing could be chosen, and
          without “left” a question could not be cancelled. For the same reason single movements cannot be switched off.
        </p>
      </Card>

      <Card title="If a movement is hard to make" icon={HeartHandshake}>
        <p className="nb-muted max-w-[72ch] text-sm leading-relaxed">People differ in which eye movements they can make. This is what still works without one of them. It has not been tried with people.</p>
        <ul className="nb-settings mt-2" data-testid="without">
          {ORDER.map((g) => (
            <li key={g} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <span className="nb-icon shrink-0">
                <EyeGlyph gesture={g} className="h-5 w-5" />
              </span>
              <p className="min-w-0 flex-1 basis-60 text-sm leading-relaxed">
                <span className="block font-semibold">Without “{GESTURE_TEXT[g].toLowerCase()}”</span>
                <span className="nb-muted">{WITHOUT[g].text}</span>
              </p>
              {WITHOUT[g].setting && (
                <button type="button" className="nb-btn nb-btn-small" onClick={() => onSection(WITHOUT[g].setting![1])}>
                  {WITHOUT[g].setting![0]}
                </button>
              )}
            </li>
          ))}
        </ul>
      </Card>

      <Card
        title="Try the movements"
        icon={Target}
        aside={
          <span className="flex items-center gap-3">
            <SourceBadge kind={kind} />
            <button type="button" className={`nb-btn nb-btn-small ${testing ? '' : 'nb-btn-primary'}`} disabled={kind === 'DISCONNECTED'} onClick={() => setTestFrom(testing ? null : Date.now())}>
              {testing ? <Square className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
              {testing ? 'End test' : 'Start test'}
            </button>
          </span>
        }
      >
        <div className="space-y-4" data-testid="gesture-test" data-origin={kind}>
          <Notice tone={kind === 'LIVE' ? 'ok' : kind === 'DISCONNECTED' ? 'bad' : 'warn'}>
            {kind === 'SIMULATED' && 'Input comes from the simulator. A result here says nothing about real eyes.'}
            {kind === 'RECORDED' && 'Input comes from a recording.'}
            {kind === 'LIVE' && 'Input comes from the connected device.'}
            {kind === 'DISCONNECTED' && 'There is no signal to test.'}
          </Notice>
          {!testing ? (
            <p className="nb-muted text-sm">During the test, movements are only shown here and control nothing.</p>
          ) : (
            <>
              <SimulatePad />
              <ul aria-live="polite" aria-label="Recognised in this test" className="nb-settings text-sm">
                {results.length === 0 && <li className="nb-muted py-2">Waiting for a movement.</li>}
                {results.slice(0, 8).map((e) => {
                  const g = asCommand(e.gesture);
                  return (
                    <li key={e.id} className="nb-rise flex flex-wrap items-center gap-x-3 gap-y-0.5 py-2.5">
                      {g && <EyeGlyph gesture={g} />}
                      <span className="font-semibold">{GESTURE_TEXT[e.gesture]}</span>
                      <span className="nb-muted min-w-0 flex-1">{e.allowed ? 'Recognised' : e.note}</span>
                      <span className="nb-muted font-mono text-xs tabular-nums">
                        {e.confidence.toFixed(2)} · {new Date(e.wallTime).toLocaleTimeString()}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </Card>
    </>
  );
}

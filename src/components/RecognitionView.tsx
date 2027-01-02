import { ReactNode, useState } from 'react';
import { ChartNoAxesColumn, CircleSlash, FlaskConical, Gauge, Grid3x3, ListChecks, ListX, Ruler, ScanEye, ScanSearch, SlidersHorizontal, SquareActivity, Target } from 'lucide-react';
import { answersOf, scoreSoFar } from '../engine/insight';
import { useEngine, useEngineSnapshot } from '../engine/react';
import type { RecognitionTab } from '../navigation';
import type { ViewId } from '../types';
import { COMMANDS, Given, WEIGHTS, confidenceSpread, confusionOf, f1, reasonsNotUsed } from '../utils/recognitionReport';
import { MovementDetail, MovementList } from './control/MovementDetail';
import { RecognitionPanel } from './control/RecognitionPanel';
import { MIN_CONFIDENCE, PARTS, barLength, percent } from './control/words';
import { ScoreTable } from './SessionAnalyticsView';
import { GESTURE_TEXT } from './SignalBar';
import { Card, EmptyState, Fact, Notice, PageHeader, Segmented } from './ui';

const TABS: Array<[RecognitionTab, string]> = [['overview', 'Overview'], ['confidence', 'Confidence'], ['evaluation', 'Errors & evaluation'], ['method', 'Method & model']];
const KINDS = ['left', 'right', 'blink', 'double_blink', 'uncertain', 'no_event'] as const;

/** What the recognition answered, how sure it was, and what is and is not known about its errors. */
export function RecognitionView({ theme, tab, onTab, onNavigate, onGestures }: { theme: string; tab: RecognitionTab; onTab: (tab: RecognitionTab) => void; onNavigate: (view: ViewId) => void; onGestures: () => void }) {
  const s = useEngineSnapshot();
  const { kind } = s.source;
  return (
    <div className="space-y-6">
      <PageHeader
        title="Recognition"
        description="What was recognised in the eye signal, how sure the rules were, and where they went wrong."
        actions={
          <button type="button" className="nb-btn" onClick={() => onNavigate('control')}>
            <ScanEye className="h-4 w-4" aria-hidden="true" />
            EOG Control Centre
          </button>
        }
      />
      <Notice tone="info">
        <p className="font-semibold">There is no trained AI model in NeuroBridge.</p>
        <p className="text-sm leading-relaxed">
          Movements are recognised by fixed rules with limits from the calibration. {kind === 'SIMULATED' ? 'The signal is simulated now, so every number here describes the simulator and no person.' : 'Confidence is a sum by these rules. It is no measured accuracy.'}
        </p>
      </Notice>
      <Segmented label="Part" value={tab} onChange={onTab} options={TABS} />
      <div key={tab} className="nb-fade @container space-y-6" data-testid="recognition" data-tab={tab}>
        {tab === 'overview' && <Overview theme={theme} />}
        {tab === 'confidence' && <Confidence />}
        {tab === 'evaluation' && <Evaluation onNavigate={onNavigate} />}
        {tab === 'method' && <Method onNavigate={onNavigate} onGestures={onGestures} />}
      </div>
    </div>
  );
}

function Overview({ theme }: { theme: string }) {
  const engine = useEngine();
  const s = useEngineSnapshot();
  const [chosen, setChosen] = useState<number | null>(null);
  const { movements, counts } = engine.insight;
  const newest = movements[movements.length - 1] ?? null;
  const selected = movements.find((m) => m.id === chosen) ?? newest;
  const unit = { uV: 'µV', counts: 'counts', unknown: '' }[s.source.unit];
  const most = Math.max(1, ...KINDS.map((k) => counts[k].used + counts[k].held));
  return (
    <>
      <div className="grid items-stretch gap-6 @[58rem]:grid-cols-[22rem_minmax(0,1fr)]">
        <Card title="Now" icon={SquareActivity}>
          <RecognitionPanel last={s.silent ? null : newest} onOpen={() => setChosen(null)} />
        </Card>
        <Card title="Since the source began" icon={ChartNoAxesColumn} aside={<Key />} className="flex flex-col">
          <ul className="flex flex-1 flex-col justify-around gap-4" data-testid="recognition-counts">
            {KINDS.map((k) => {
              const { used, held } = counts[k];
              return (
                <li key={k} className="grid grid-cols-[8.5rem_minmax(0,1fr)_auto] items-center gap-3 text-sm max-sm:grid-cols-[minmax(0,1fr)_auto]">
                  <span className="font-medium">{GESTURE_TEXT[k]}</span>
                  <span aria-hidden="true" className="flex h-3.5 gap-0.5 max-sm:order-last max-sm:col-span-2">
                    {used > 0 && <span className="rounded-r-[4px] transition-[width] duration-300" style={{ width: `${(used / most) * 100}%`, background: 'var(--nb-accent)' }} />}
                    {held > 0 && <span className="rounded-r-[4px] transition-[width] duration-300" style={{ width: `${(held / most) * 100}%`, background: 'var(--nb-line-strong)' }} />}
                    {used + held === 0 && <span className="w-full self-center border-t border-dashed" style={{ borderColor: 'var(--nb-control-line)' }} />}
                  </span>
                  <span className="nb-muted min-w-32 text-right font-mono text-xs tabular-nums">{used} used, {held} not</span>
                </li>
              );
            })}
          </ul>
          <p className="nb-muted mt-5 text-[0.8125rem] leading-relaxed">“Unclear” and “small” movements are never used. Nothing uncertain becomes a command.</p>
        </Card>
      </div>
      <div className="grid items-start gap-6 @[58rem]:grid-cols-[22rem_minmax(0,1fr)]">
        <Card title="History" icon={ListChecks}>
          <MovementList movements={movements} selected={selected?.id ?? null} onSelect={(m) => setChosen(m.id)} />
        </Card>
        <MovementDetail movement={selected} unit={unit} theme={theme} />
      </div>
    </>
  );
}

function Key() {
  return (
    <span className="flex items-center gap-4 text-xs font-medium">
      <span className="flex items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-[3px]" style={{ background: 'var(--nb-accent)' }} />Used</span>
      <span className="flex items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-[3px]" style={{ background: 'var(--nb-line-strong)' }} />Not used</span>
    </span>
  );
}

function Confidence() {
  const engine = useEngine();
  useEngineSnapshot();
  const { movements } = engine.insight;
  const { bins, calculated, without, middle } = confidenceSpread(movements);
  const top = Math.max(1, ...bins.map((b) => b.used + b.held));
  const judged = movements.filter((m) => m.confidence > 0);
  const range = (b: (typeof bins)[number]) => `${Math.round(b.from * 100)} to ${Math.round(b.to * 100)} %`;
  return (
    <>
      <Card title="How sure the rules were" icon={Gauge} aside={<Key />}>
        {calculated === 0 ? (
          <EmptyState icon={Gauge} title="No movement to show yet">One bar grows here with every movement whose confidence was calculated.</EmptyState>
        ) : (
          <div data-testid="confidence-spread" data-calculated={calculated}>
            <div className="relative flex h-60 items-end gap-[2px] border-b pt-6" style={{ borderColor: 'var(--nb-line-strong)' }}>
              {bins.map((b) => (
                <div key={b.from} tabIndex={0} role="img" aria-label={`${range(b)}: ${b.used} used, ${b.held} not used`} data-tip={`${range(b)}: ${b.used} used, ${b.held} not`} className="relative flex h-full flex-1 flex-col justify-end">
                  {b.used + b.held > 0 && <span aria-hidden="true" className="nb-muted mb-1 text-center font-mono text-xs tabular-nums">{b.used + b.held}</span>}
                  {b.held > 0 && <span aria-hidden="true" className="block rounded-t-[4px] transition-[height] duration-300" style={{ height: `${(b.held / top) * 82}%`, background: 'var(--nb-line-strong)' }} />}
                  {b.used > 0 && <span aria-hidden="true" className={`block transition-[height] duration-300 ${b.held ? 'mt-[2px]' : 'rounded-t-[4px]'}`} style={{ height: `${(b.used / top) * 82}%`, background: 'var(--nb-accent)' }} />}
                </div>
              ))}
              <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 border-l-2 border-dashed" style={{ left: barLength(MIN_CONFIDENCE), borderColor: 'var(--nb-warn)' }} />
              <span aria-hidden="true" className="absolute top-0 pr-2 text-xs font-semibold whitespace-nowrap" style={{ right: `${(1 - MIN_CONFIDENCE) * 100}%`, color: 'var(--nb-warn)' }}>Limit {percent(MIN_CONFIDENCE)}</span>
            </div>
            <p aria-hidden="true" className="nb-muted mt-1.5 flex justify-between font-mono text-xs tabular-nums"><span>0 %</span><span>50 %</span><span>100 %</span></p>
            <dl className="nb-readout mt-5">
              <Fact label="Movements with a confidence">{calculated}</Fact>
              <Fact label="Turned down without one">{without}</Fact>
              <Fact label="Middle value">{middle === null ? '–' : percent(middle)}</Fact>
            </dl>
          </div>
        )}
        <p className="nb-muted mt-4 max-w-[80ch] text-[0.8125rem] leading-relaxed">
          Below the limit a movement is “unclear” and is never used. Above it, one can still be held back, for example because eye control is off or the signal is poor. A high confidence says that a movement fits the rules well. Whether the person meant it, no number here can say.
        </p>
      </Card>
      <Card title="What the confidence was made of" icon={SlidersHorizontal}>
        {judged.length === 0 ? (
          <p className="nb-muted text-sm">No movement yet.</p>
        ) : (
          <ul className="grid gap-5 sm:grid-cols-2">
            {PARTS.map(([id, name, says]) => {
              const values = judged.flatMap((m) => (m.parts[id] === undefined ? [] : [m.parts[id] as number]));
              if (values.length === 0) return null;
              const mean = values.reduce((n, v) => n + v, 0) / values.length;
              return (
                <li key={id} className="text-sm">
                  <span className="flex items-baseline justify-between gap-3"><span className="font-semibold">{name}</span><span className="font-mono tabular-nums">{percent(mean)}</span></span>
                  <span aria-hidden="true" className="mt-1.5 block h-2 overflow-hidden rounded-full" style={{ background: 'var(--nb-control-line)' }}><span className="block h-full rounded-full" style={{ width: barLength(mean), background: 'var(--nb-accent)' }} /></span>
                  <span className="nb-muted mt-1 block text-xs">{says}. Mean of {values.length}.</span>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}

const SHORT: Record<Given, string> = { left: 'Left', right: 'Right', blink: 'Blink', double_blink: 'Double blink', nothing: 'Nothing' };

function Evaluation({ onNavigate }: { onNavigate: (view: ViewId) => void }) {
  const engine = useEngine();
  const s = useEngineSnapshot();
  const { insight } = engine;
  const reasons = reasonsNotUsed(insight.movements);
  const simulated = s.source.kind === 'SIMULATED';
  const score = simulated ? scoreSoFar(insight) : null;
  const scored = score && score.intended + score.falseAnswers > 0 ? score : null;
  const table = scored && confusionOf(answersOf(insight.movements, 'used'), insight.intended, insight.lastMs);
  const all: Given[] = [...COMMANDS, 'nothing'];
  const most = table ? Math.max(1, ...all.flatMap((r) => all.map((c) => table[r][c]))) : 1;
  return (
    <>
      <Card title="Why movements were not used" icon={ListX}>
        {reasons.length === 0 ? (
          <EmptyState icon={ListX} title="None so far">Every movement that was held back is counted here with its reason.</EmptyState>
        ) : (
          <ol className="space-y-3" data-testid="reasons">
            {reasons.slice(0, 8).map((r) => (
              <li key={r.reason} className="text-sm">
                <span className="flex items-baseline justify-between gap-4"><span className="leading-snug">{r.reason}</span><span className="font-mono font-medium tabular-nums">{r.times}</span></span>
                <span aria-hidden="true" className="mt-1.5 block h-2 rounded-r-[4px]" style={{ width: `${(r.times / reasons[0].times) * 100}%`, background: 'var(--nb-line-strong)' }} />
              </li>
            ))}
          </ol>
        )}
      </Card>
      {scored && table ? (
        <>
          <Notice tone="warn">
            <p className="text-sm leading-relaxed"><strong>Simulator only.</strong> It knows which movements it was asked for, so right and wrong can be counted. These numbers say nothing about a person.</p>
          </Notice>
          <Card title="Meant and given" icon={Grid3x3}>
            <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Table of what was meant and what was given">
              <table className="w-full min-w-[36rem] table-fixed border-separate border-spacing-[2px] text-sm" data-testid="confusion">
                <thead>
                  <tr>
                    <th scope="col" className="nb-muted w-32 pb-2 pl-1 text-left text-xs font-medium">Meant, given →</th>
                    {all.map((c) => <th key={c} scope="col" className="nb-muted pb-2 text-center text-xs font-medium">{SHORT[c]}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {all.map((r) => (
                    <tr key={r}>
                      <th scope="row" className="py-1 pr-3 pl-1 text-left font-medium">{SHORT[r]}</th>
                      {all.map((c) => {
                        const n = table[r][c];
                        const empty = r === 'nothing' && c === 'nothing';
                        // The darkest step stays light enough for dark words on it, and dark enough for light ones in the dark theme.
                        return (
                          <td key={c} className="h-12 rounded-[6px] text-center font-mono tabular-nums" style={{ background: empty || n === 0 ? 'var(--nb-sunken)' : `color-mix(in srgb, var(--nb-accent) ${Math.round(10 + (n / most) * 28)}%, var(--nb-surface))`, fontWeight: r === c ? 600 : 400, boxShadow: r === c && !empty ? 'inset 0 0 0 1.5px var(--nb-accent)' : undefined }}>
                            {empty ? '–' : n}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="nb-muted mt-3 text-[0.8125rem] leading-relaxed">Framed: right. Column “Nothing”: missed. Row “Nothing”: a command that nobody asked for, which matters most for somebody who cannot take it back easily.</p>
          </Card>
          <Card title="Precision, recall and F1" icon={Target}>
            <ScoreTable title="Since the simulator began" says="Commands that were really given." score={scored} durationMs={insight.lastMs - (insight.firstMs ?? 0)} testId="recognition-score" />
            <dl className="nb-readout mt-5" data-testid="f1">
              {COMMANDS.map((c) => {
                const v = f1(scored.of[c].precision, scored.of[c].recall);
                return <Fact key={c} label={`F1, ${SHORT[c].toLowerCase()}`}>{v === null ? 'no case' : percent(v)}</Fact>;
              })}
            </dl>
          </Card>
        </>
      ) : (
        <Card title="Precision, recall and errors" icon={Target}>
          <div data-testid="evaluation-none">
            <EmptyState
              icon={simulated ? FlaskConical : CircleSlash}
              title={simulated ? 'Nothing to count yet' : 'Not measured'}
              action={simulated ? undefined : <button type="button" className="nb-btn" onClick={() => onNavigate('analytics')}>Open Session Analytics</button>}
            >
              {simulated
                ? 'Use “Look left”, “Blink” and the others in the bar at the top. A second later the answers are compared with them.'
                : 'Precision, recall and false commands need a list of what the person meant to do. This source has none, so no number is shown.'}
            </EmptyState>
          </div>
        </Card>
      )}
    </>
  );
}

function Method({ onNavigate, onGestures }: { onNavigate: (view: ViewId) => void; onGestures: () => void }) {
  const s = useEngineSnapshot();
  const t = s.calibration.thresholds;
  const unit = { uV: 'µV', counts: 'counts', unknown: '' }[s.source.unit];
  const v = (n: number) => `${n.toFixed(1)} ${unit}`;
  return (
    <div className="grid items-start gap-6 @[58rem]:grid-cols-2">
      <Card title="Method in use" icon={ScanSearch}>
        <dl className="space-y-4 text-sm" data-testid="method">
          <Row name="Kind">Fixed rules. The same signal always gives the same answer.</Row>
          <Row name="Trained model">None. So there is no version, no training data and no training accuracy to show.</Row>
          <Row name="Movements">Look left, look right, blink, double blink.</Row>
          <Row name="Confidence">
            <ul className="space-y-1">
              {PARTS.slice(0, 3).map(([id, name]) => <li key={id} className="flex justify-between gap-4"><span>{name}</span><span className="font-mono tabular-nums">{percent(WEIGHTS[id as keyof typeof WEIGHTS])}</span></li>)}
            </ul>
            <span className="nb-muted mt-1 block text-xs">For a double blink its rhythm counts {percent(WEIGHTS.timingMatch)}, and the three above together the rest.</span>
          </Row>
          <Row name="Used from">{percent(MIN_CONFIDENCE)}</Row>
        </dl>
      </Card>
      <Card title="Limits in use" icon={Ruler}>
        <p className="mb-4 text-sm">From “{s.calibration.name}”.{s.calibrationProblems[0] ? ` ${s.calibrationProblems[0]}` : ''}</p>
        <dl className="nb-readout">
          <Fact label="Left">{v(t.horizontalLeftThresholdUv)}</Fact>
          <Fact label="Right">{v(t.horizontalRightThresholdUv)}</Fact>
          <Fact label="Blink">{v(t.blinkThresholdUv)}</Fact>
          <Fact label="Gap of a double blink">{t.doubleBlinkMinGapMs} to {t.doubleBlinkMaxGapMs} ms</Fact>
          <Fact label="Deliberate blink from">{t.minBlinkWidthMs ? `${Math.round(t.minBlinkWidthMs)} ms` : 'not measured'}</Fact>
        </dl>
        <p className="nb-muted mt-4 text-[0.8125rem] leading-relaxed">They are measured for one person by the calibration. There is no free slider, because a wrong limit could give commands nobody meant.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className="nb-btn" onClick={() => onNavigate('calibration')}>Calibrate</button>
          <button type="button" className="nb-btn" onClick={onGestures}>What each movement does</button>
        </div>
      </Card>
      <Card title="Planned, not there yet" icon={CircleSlash} className="@[58rem]:col-span-2">
        <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed">
          <li>A trained model. It needs recordings of real eye movements with a label for what was meant. None exist, and recording people is blocked until the maker of the board has confirmed that it is safe.</li>
          <li>Accuracy for people. It can only be measured with such labelled recordings, of people the method was not adjusted to.</li>
        </ul>
      </Card>
    </div>
  );
}

function Row({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-4">
      <dt className="nb-muted">{name}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}

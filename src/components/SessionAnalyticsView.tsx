import { ReactNode, useEffect, useState } from 'react';
import { ChartSpline, CircleCheck, Columns2, Download, FileCheck2, FlaskConical, Info, ListChecks, Microscope, TriangleAlert, Workflow } from 'lucide-react';
import { RecordingAnalysis, analysing, falseRate } from '../engine/analysis';
import type { ActiveCalibration } from '../engine/calibration';
import { MeantScore, scoreSoFar } from '../engine/insight';
import { useEngine, useEngineSnapshot } from '../engine/react';
import type { SignalRecording } from '../engine/recording';
import type { RecordingEntry } from '../hooks/useRecordings';
import type { ViewId } from '../types';
import { formatDurationMs } from '../utils/eogSimulator';
import { recordingFileName } from '../utils/recordingExport';
import { SessionFacts, available, factsOf, filterWords, findingsOf, middleOf, qualityShare, reportJson, unitWord } from '../utils/sessionReport';
import { TrendChart } from './control/TrendChart';
import { CLASS, TIER_COLOR, barLength, percent } from './control/words';
import { GESTURE_TEXT } from './SignalBar';
import { Card, EmptyState, Fact, Notice, ORIGIN_TEXT, PageHeader, downloadText } from './ui';
import { numberText } from './visualizer/canvasKit';

const NOW = 'now';
const KINDS = ['left', 'right', 'blink', 'double_blink', 'uncertain', 'no_event'] as const;
const CLASSES = ['left', 'right', 'blink', 'double_blink'] as const;

const held = new WeakMap<SignalRecording, { calibration: ActiveCalibration; result: RecordingAnalysis }>();

/** Runs a recording through the pipeline in small steps, and keeps the result while the recording is there. */
function useAnalysed(recording: SignalRecording | null, calibration: ActiveCalibration): RecordingAnalysis | null {
  const [, again] = useState(0);
  const kept = recording && held.get(recording);
  const result = kept && kept.calibration === calibration ? kept.result : null;
  useEffect(() => {
    if (!recording || result) return;
    const work = analysing(recording, calibration);
    let id = 0;
    const go = () => {
      const step = work.next();
      if (!step.done) id = window.setTimeout(go);
      else {
        held.set(recording, { calibration, result: step.value });
        again((n) => n + 1);
      }
    };
    id = window.setTimeout(go);
    return () => window.clearTimeout(id);
  }, [calibration, recording, result]);
  return result;
}

export function SessionAnalyticsView({ theme, recordings, onNavigate }: { theme: string; recordings: RecordingEntry[]; onNavigate: (view: ViewId) => void }) {
  const engine = useEngine();
  const s = useEngineSnapshot();
  const { kind } = s.source;
  const running = kind === 'SIMULATED' || kind === 'LIVE';
  const [first, setFirst] = useState<string>(running ? NOW : recordings[0]?.recording.id ?? NOW);
  const [second, setSecond] = useState<string>('');

  const find = (id: string) => recordings.find((e) => e.recording.id === id)?.recording ?? null;
  const a = find(first);
  const b = second !== first ? find(second) : null;
  const analysedA = useAnalysed(a, s.calibration);
  const analysedB = useAnalysed(b, s.calibration);

  const now = (): SessionFacts | null => {
    const { insight } = engine;
    if (!running || insight.firstMs === null) return null;
    return {
      name: kind === 'LIVE' ? 'Device, running now' : 'Simulator, running now',
      origin: kind === 'LIVE' ? 'LIVE' : 'SIMULATED',
      running: true,
      unit: unitWord(s.source.unit),
      durationMs: insight.lastMs - insight.firstMs,
      samples: insight.samples,
      missing: insight.missing,
      interruptions: insight.trend.filter((p) => p.missing + p.pauses > 0).length,
      nominalHz: s.source.sampleRateHz,
      timedHz: s.measuredRateHz,
      filters: engine.filters,
      filtersAssumed: false,
      calibration: s.calibration.name,
      insight,
      then: insight.counts,
      again: null,
      meant: kind === 'SIMULATED' ? { then: scoreSoFar(insight), again: null } : null,
    };
  };
  const one = a ? analysedA && factsOf(a, analysedA, s.calibration.name) : first === NOW ? now() : null;
  const two = b && analysedB ? factsOf(b, analysedB, s.calibration.name) : null;
  const notes = a ? analysedA?.notes.notes ?? [] : engine.notes;
  const choices: Array<[string, string]> = [...(running ? [[NOW, kind === 'LIVE' ? 'Device, running now' : 'Simulator, running now'] as [string, string]] : []), ...recordings.map((e) => [e.recording.id, e.recording.name] as [string, string])];
  const known = choices.some(([id]) => id === first);

  return (
    <div className="space-y-6">
      <PageHeader title="Session Analytics" description="What a session held: its samples, its quality, and what was recognised in it. Everything is calculated in this browser." />

      <Card>
        <div className="flex flex-wrap items-end gap-4">
          <label className="min-w-0 flex-1 basis-64 text-sm font-medium">
            Session
            <select className="nb-field mt-1" value={known ? first : ''} onChange={(e) => setFirst(e.target.value)}>
              {!known && <option value="">Choose a session</option>}
              {choices.map(([id, name]) => (
                <option key={id} value={id}>{name}</option>
              ))}
            </select>
          </label>
          <label className="min-w-0 flex-1 basis-64 text-sm font-medium">
            Compare with
            <select className="nb-field mt-1" value={b ? second : ''} onChange={(e) => setSecond(e.target.value)}>
              <option value="">No other session</option>
              {recordings.filter((e) => e.recording.id !== first).map((e) => (
                <option key={e.recording.id} value={e.recording.id}>{e.recording.name}</option>
              ))}
            </select>
          </label>
          <button type="button" className="nb-btn" onClick={() => onNavigate('recordings')}>
            Manage recordings
          </button>
        </div>
      </Card>

      {!one ? (
        <Card>
          {a ? (
            <div role="status" className="space-y-3" data-testid="analysing">
              <p className="font-semibold">Calculating…</p>
              <div aria-hidden="true" className="nb-skeleton nb-skeleton-chart h-64" />
            </div>
          ) : (
            <EmptyState icon={ChartSpline} title="No session to show">
              Record the signal with “Record signal” at the top, or open one under Recordings.
            </EmptyState>
          )}
        </Card>
      ) : (
        <div key={first} className="nb-fade space-y-6" data-testid="session" data-origin={one.origin}>
          <Session facts={one} notes={notes} theme={theme} problems={analysedA && a ? analysedA.problems : []} />
          {b && !two && <Card><p role="status" className="font-semibold">Calculating the second session…</p></Card>}
          {two && <Comparison a={one} b={two} theme={theme} />}
        </div>
      )}
    </div>
  );
}

const textOf = (v: number | null, of: (v: number) => string) => (v === null ? 'Not measured' : of(v));

function Session({ facts: f, notes, theme, problems }: { facts: SessionFacts; notes: ReadonlyArray<{ timeMs: number; label: string }>; theme: string; problems: string[] }) {
  const share = qualityShare(f);
  const channels = available(f);
  const scored = (m: MeantScore | null | undefined) => (m && m.intended + m.falseAnswers > 0 ? m : null);
  const [then, again] = [scored(f.meant?.then), scored(f.meant?.again)];
  return (
    <>
      <Card title={f.name} icon={ChartSpline} aside={<span className="nb-pill" style={{ color: f.origin === 'SIMULATED' ? 'var(--nb-warn)' : undefined }}>{f.origin === 'SIMULATED' ? 'SIMULATED' : f.origin === 'LIVE' ? 'From a device' : ORIGIN_TEXT[f.origin]}</span>}>
        <dl className="nb-readout sm:grid-cols-4!" data-testid="session-facts">
          <Fact label="Length">{formatDurationMs(f.durationMs)}</Fact>
          <Fact label="Samples">{f.samples.toLocaleString('en-US')}</Fact>
          <Fact label="Missing" tone={f.missing > 0 ? 'var(--nb-warn)' : undefined}>{f.missing.toLocaleString('en-US')}</Fact>
          <Fact label="Interruptions" tone={f.interruptions > 0 ? 'var(--nb-warn)' : undefined}>{f.interruptions}</Fact>
          <Fact label="Rate">{f.nominalHz} Hz</Fact>
          <Fact label={f.running ? 'Rate, measured' : 'Rate, by its times'}>{textOf(f.timedHz, (v) => `${v.toFixed(1)} Hz`)}</Fact>
          <Fact label="Horizontal changing">{textOf(channels.h, percent)}</Fact>
          <Fact label="Vertical changing">{textOf(channels.v, percent)}</Fact>
        </dl>
        <p className="nb-muted mt-2 mb-5 text-xs">“Changing” is the part of the seconds in which the channel delivered changing values. It does not say whether an electrode was attached.</p>
        {f.insight.trend.length < 3 ? (
          <p className="nb-muted text-sm">Too short for a picture over time.</p>
        ) : (
          <TrendChart insight={f.insight} unit={f.unit} theme={theme} spanS="all" complete={!f.running} marks={notes} testId="session-trend" label={`${f.name}: quality, size, noise and movements, second by second.`} />
        )}
        {notes.length > 0 && (
          <p className="nb-muted mt-2 text-[0.8125rem] leading-relaxed">
            Marked by a person: {notes.map((n) => `“${n.label}” at ${formatDurationMs(n.timeMs)}`).join(', ')}.
          </p>
        )}
      </Card>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card
          title="Quality of the recording"
          icon={FileCheck2}
          aside={
            <button type="button" className="nb-btn nb-btn-small" onClick={() => downloadText(`${recordingFileName({ name: f.name } as SignalRecording)}-quality.json`, reportJson(f), 'application/json')}>
              <Download className="h-4 w-4" aria-hidden="true" />
              Report
            </button>
          }
        >
          {share.measured > 0 && (
            <div className="mb-4">
              <div aria-hidden="true" className="flex h-3.5 gap-0.5 overflow-hidden rounded-full" data-testid="quality-bar">
                {(['good', 'fair', 'poor'] as const).map((t) => share.of[t]! > 0 && <span key={t} className="nb-fill origin-left" style={{ width: barLength(share.of[t]!), background: `var(${TIER_COLOR[t]})` }} />)}
              </div>
              <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[0.8125rem]">
                {(['good', 'fair', 'poor'] as const).map((t) => (
                  <li key={t} className="flex items-center gap-2">
                    <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ background: `var(${TIER_COLOR[t]})` }} />
                    {{ good: 'Good', fair: 'Fair', poor: 'Poor' }[t]} <span className="nb-muted font-mono tabular-nums">{percent(share.of[t]!)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <ul className="space-y-2.5 text-sm" data-testid="findings">
            {findingsOf(f).map((x) => {
              const Icon = { ok: CircleCheck, warn: TriangleAlert, info: Info }[x.tone];
              return (
                <li key={x.text} className="flex items-start gap-2.5 leading-relaxed">
                  <Icon className="mt-0.5 h-[18px] w-[18px] shrink-0" style={{ color: { ok: 'var(--nb-ok)', warn: 'var(--nb-warn)', info: 'var(--nb-muted)' }[x.tone] }} aria-hidden="true" />
                  {x.text}
                </li>
              );
            })}
          </ul>
          <p className="nb-muted mt-4 text-xs leading-relaxed">There is no overall mark, because no such mark was ever checked against people.</p>
        </Card>

        <Card title="Movements" icon={ListChecks}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm" data-testid="session-movements">
              <thead>
                <tr className="nb-muted text-xs">
                  <th scope="col" className="pb-2 font-medium">Movement</th>
                  {f.then && <th scope="col" className="pb-2 text-right font-medium">Used</th>}
                  {f.then && <th scope="col" className="pb-2 text-right font-medium">Not used</th>}
                  {f.again && <th scope="col" className="pb-2 text-right font-medium">Found again now</th>}
                </tr>
              </thead>
              <tbody>
                {KINDS.map((k) => (
                  <tr key={k} className="border-t" style={{ borderColor: 'var(--nb-line)' }}>
                    <th scope="row" className="py-2 font-medium">{GESTURE_TEXT[k]} <span className="nb-muted font-mono text-xs font-normal">{CLASS[k]}</span></th>
                    {f.then && <td className="py-2 text-right font-mono tabular-nums">{k === 'uncertain' || k === 'no_event' ? '–' : f.then[k].used}</td>}
                    {f.then && <td className="py-2 text-right font-mono tabular-nums">{f.then[k].held}</td>}
                    {f.again && <td className="py-2 text-right font-mono tabular-nums">{f.again[k].held}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!f.then && <p className="nb-muted mt-3 text-[0.8125rem]">The file holds no notes about movements that were used at the time.</p>}
          {f.again && <p className="nb-muted mt-3 text-[0.8125rem] leading-relaxed">“Found again now” uses “{f.calibration}”. It can differ from the time of the recording if another calibration was in use then.</p>}
          {problems.length > 0 && (
            <div className="mt-3">
              <Notice tone="warn">{problems.join(' ')} The movements found again may be wrong.</Notice>
            </div>
          )}
        </Card>
      </div>

      <Card title="Compared with what was meant" icon={Microscope}>
        {then || again ? (
          <div className="space-y-6">
            <p className="nb-muted max-w-[75ch] text-sm leading-relaxed">The simulator knows which movements it was asked for, so right and wrong can be counted. These numbers describe the generator and say nothing about a person.</p>
            {then && <ScoreTable title="Measured while it ran" says="Commands that were really given." score={then} durationMs={f.durationMs} testId="score-then" />}
            {again && <ScoreTable title="Calculated afterwards" says={`The stored signal, recognised again with “${f.calibration}”. Nothing is held back by the quality or by switched-off eye control.`} score={again} durationMs={f.durationMs} testId="score-again" />}
          </div>
        ) : (
          <div data-testid="score-none">
            <EmptyState icon={Microscope} title="Not measured">
              {f.origin === 'SIMULATED'
                ? 'No movement that was asked for can be counted in this session. One in its last second is left out, because its decision could still be open.'
                : 'Precision, recall, missed movements and false commands need a list of what the person meant to do. This session has none, so no number is shown.'}
            </EmptyState>
          </div>
        )}
      </Card>

      <Card title="Which numbers these are" icon={Workflow}>
        <dl className="grid gap-4 text-sm sm:grid-cols-3">
          <Kind name="From training" icon={<FlaskConical className="h-4 w-4" aria-hidden="true" />}>None exist. Movements are recognised by fixed rules with limits from the calibration, not by a trained model.</Kind>
          <Kind name="From stored signals" icon={<Microscope className="h-4 w-4" aria-hidden="true" />}>“Found again now” and “Calculated afterwards”. They were not measured while somebody used the app.</Kind>
          <Kind name="From the running session" icon={<ChartSpline className="h-4 w-4" aria-hidden="true" />}>“Used”, “Not used” and “Measured while it ran”. They count what really happened.</Kind>
        </dl>
        <p className="nb-muted mt-5 border-t pt-4 text-[0.8125rem] leading-relaxed" style={{ borderColor: 'var(--nb-line)' }} data-testid="processing-words">
          Processing: {filterWords(f.filters)}{f.filtersAssumed ? ' (assumed)' : ''}. Calibration: {f.calibration}. Recordings do not hold the version of NeuroBridge they were made with.
        </p>
      </Card>
    </>
  );
}

function Kind({ name, icon, children }: { name: string; icon: ReactNode; children: ReactNode }) {
  return (
    <div className="nb-well p-4">
      <dt className="mb-1.5 flex items-center gap-2 font-semibold">{icon}{name}</dt>
      <dd className="nb-muted text-[0.8125rem] leading-relaxed">{children}</dd>
    </div>
  );
}

export function ScoreTable({ title, says, score, durationMs, testId }: { title: string; says: string; score: MeantScore; durationMs: number; testId: string }) {
  const rate = falseRate(score.falseAnswers, durationMs);
  const part = (v: number | null) => (v === null ? 'no case' : percent(v));
  return (
    <section data-testid={testId}>
      <h4 className="font-semibold">{title}</h4>
      <p className="nb-muted mb-3 text-[0.8125rem]">{says}</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[34rem] text-left text-sm">
          <thead>
            <tr className="nb-muted text-xs">
              {['Movement', 'Asked for', 'Right', 'Wrong', 'Missed', 'Precision', 'Recall'].map((t, i) => (
                <th key={t} scope="col" className={`pb-2 font-medium ${i ? 'text-right' : ''}`}>{t}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {CLASSES.map((c) => {
              const r = score.of[c];
              return (
                <tr key={c} className="border-t" style={{ borderColor: 'var(--nb-line)' }}>
                  <th scope="row" className="py-2 font-medium">{GESTURE_TEXT[c]}</th>
                  {[r.intended, r.correct, r.wrong, r.missed, part(r.precision), part(r.recall)].map((v, i) => (
                    <td key={i} className="py-2 text-right font-mono tabular-nums">{v}</td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="nb-muted mt-3 text-[0.8125rem] leading-relaxed">
        {score.falseAnswers} without a movement that was asked for, in {rate.minutes.toFixed(1)} minutes.{' '}
        {rate.perHour === null ? 'For a rate per hour the session is too short.' : `That is ${rate.perHour.toFixed(1)} per hour.`}{' '}
        {score.intended < 30 && `With only ${score.intended} asked-for movements the percentages are very uncertain.`}
      </p>
    </section>
  );
}

function Comparison({ a, b, theme }: { a: SessionFacts; b: SessionFacts; theme: string }) {
  const sum = (f: SessionFacts, which: 'used' | 'held') => (f.then ? Object.values(f.then).reduce((n, c) => n + c[which], 0) : null);
  const rows: Array<[string, (f: SessionFacts) => string]> = [
    ['Length', (f) => formatDurationMs(f.durationMs)],
    ['Samples', (f) => f.samples.toLocaleString('en-US')],
    ['Missing samples', (f) => f.missing.toLocaleString('en-US')],
    ['Interruptions', (f) => String(f.interruptions)],
    ['Quality good', (f) => textOf(qualityShare(f).of.good, percent)],
    ['Quality poor', (f) => textOf(qualityShare(f).of.poor, percent)],
    ['Fast noise, middle second', (f) => textOf(middleOf(f, (p) => p.noise), (v) => `${numberText(v)} ${f.unit}`)],
    ['Size horizontal, middle second', (f) => textOf(middleOf(f, (p) => p.hHi - p.hLo), (v) => `${numberText(v)} ${f.unit}`)],
    ['Size vertical, middle second', (f) => textOf(middleOf(f, (p) => p.vHi - p.vLo), (v) => `${numberText(v)} ${f.unit}`)],
    ['Movements used', (f) => textOf(sum(f, 'used'), String)],
    ['Movements not used', (f) => textOf(sum(f, 'held'), String)],
    ['Used as meant', (f) => (f.meant?.then && f.meant.then.intended > 0 ? `${f.meant.then.correct} of ${f.meant.then.intended}` : 'Not measured')],
  ];
  const sameUnit = a.unit === b.unit;
  return (
    <Card title="Two sessions side by side" icon={Columns2}>
      {(!sameUnit || a.origin !== b.origin) && (
        <div className="mb-4">
          <Notice tone="warn">{!sameUnit ? 'The two sessions have different units, so their sizes and noise cannot be compared.' : 'The two sessions come from different kinds of sources. A difference between them may come from that alone.'}</Notice>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[30rem] text-left text-sm" data-testid="comparison">
          <thead>
            <tr>
              <th scope="col" className="sr-only">Value</th>
              {[a, b].map((f, i) => (
                <th key={i} scope="col" className="max-w-56 pb-3 pl-4 text-right font-semibold">{f.name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([name, of]) => (
              <tr key={name} className="border-t" style={{ borderColor: 'var(--nb-line)' }}>
                <th scope="row" className="nb-muted py-2 font-medium">{name}</th>
                {[a, b].map((f, i) => (
                  <td key={i} className="py-2 pl-4 text-right font-mono tabular-nums">{of(f)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {b.insight.trend.length >= 3 && (
        <div className="mt-6">
          <h4 className="mb-2 text-sm font-semibold">{b.name}</h4>
          <TrendChart insight={b.insight} unit={b.unit} theme={theme} spanS="all" complete testId="second-trend" label={`${b.name}: quality, size, noise and movements, second by second.`} />
        </div>
      )}
      <p className="nb-muted mt-4 text-[0.8125rem] leading-relaxed">“Middle second”: half of the seconds have a smaller value, half a larger one.</p>
    </Card>
  );
}

/**
 * Synthetic benchmark. Every number comes from the built-in simulator with fixed
 * seeds that were not used while developing the rules. It shows how the software
 * behaves on this model of a signal. It says nothing about accuracy with people.
 *
 *   npm run bench            prints the tables and writes docs/research/benchmark-results.json
 */
import { fork } from 'node:child_process';
import { cpus } from 'node:os';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ActiveCalibration } from '../src/engine/calibration';
import { StreamingBiquad } from '../src/engine/filters';
import { SignalPipeline } from '../src/engine/pipeline';
import { SIMULATOR_SOURCE, Scenario, ScenarioScore, buildScenario, calibrateOnSimulator, filtersFor, mergeScores, runScenario } from '../src/engine/scenarios';
import { GestureCommand } from '../src/engine/types';
import { designLowPassBiquad } from '../src/utils/eogSignalProcessing';
import { LAYOUT_ROWS, averageScanSteps } from '../src/utils/communications';
import { DEFAULT_SIMULATION_CONFIG, EogEventType, SignalCondition, generateEogSample } from '../src/utils/eogSimulator';

const SEEDS = [7001, 7002, 7003, 7004, 7005];
const CONDITIONS: SignalCondition[] = ['stable', 'drift', 'artifact'];
const DISTRACTORS: Record<string, EogEventType[]> = {
  none: [],
  'natural blinks': ['natural_blink'],
  'looks up and down': ['look_up', 'look_down'],
  'head movement': ['motion_artifact'],
  'muscle noise': ['artifact_burst'],
};

/**
 * Comparison method: a level that adapts to the last 5 s (mean + 2 SD) on a
 * 10 Hz low-passed signal. Written from the idea of adaptive levels in published
 * EOG software, not copied from any project. No calibration, no safety checks.
 */
function runAdaptiveLevel(scenario: Scenario): ScenarioScore {
  const fs = SIMULATOR_SOURCE.sampleRateHz;
  const lp = [0, 1].map(() => new StreamingBiquad(designLowPassBiquad(fs, 10)));
  const n = fs * 5;
  const buf = [new Float64Array(n), new Float64Array(n)];
  const sum = [0, 0];
  const sq = [0, 0];
  const above = [0, 0];
  const score = mergeScores([{ expected: 0, correct: 0, wrong: 0, missed: 0, falseCommands: 0, minutes: scenario.durationMs / 60000, latenciesMs: [], perGesture: { left: { expected: 0, correct: 0 }, right: { expected: 0, correct: 0 }, blink: { expected: 0, correct: 0 }, double_blink: { expected: 0, correct: 0 } } }]);
  scenario.events.forEach((e) => {
    if (e.expected) (score.expected++, score.perGesture[e.expected].expected++);
  });
  const answered = new Set<unknown>();
  let blinkAt: number | null = null;
  let quietUntil = 2000;
  const emit = (command: GestureCommand, from: number, at: number) => {
    const truth = scenario.events.find((e) => from < e.endMs + 150 && at > e.startMs && from > e.startMs - 100);
    if (truth?.expected && !answered.has(truth)) {
      answered.add(truth);
      if (truth.expected === command) (score.correct++, score.perGesture[command].correct++, score.latenciesMs.push(at - truth.endMs));
      else score.wrong++;
    } else score.falseCommands++;
  };
  let first = 0;
  for (let i = 0; i / fs <= scenario.durationMs / 1000; i++) {
    const t = (i * 1000) / fs;
    while (first < scenario.events.length && scenario.events[first].endMs < t) first++;
    const e = scenario.events[first];
    const s = generateEogSample({ timeMs: t, config: scenario.config, activePulses: e && e.startMs <= t ? [{ id: first, type: e.type, startTimeMs: e.startMs, durationMs: e.endMs - e.startMs }] : [] });
    const x = [lp[0].process(s.rawHorizontalUv), lp[1].process(s.rawVerticalUv)];
    const count = Math.min(i, n);
    const sign = [0, 1].map((c) => {
      const mean = sum[c] / Math.max(1, count);
      const sd = Math.sqrt(Math.max(0, sq[c] / Math.max(1, count) - mean * mean));
      const old = buf[c][i % n];
      if (i >= n) (sum[c] -= old, sq[c] -= old * old);
      buf[c][i % n] = x[c];
      sum[c] += x[c];
      sq[c] += x[c] * x[c];
      return x[c] > mean + 2 * sd ? 1 : x[c] < mean - 2 * sd ? -1 : 0;
    });
    if (blinkAt !== null && t - blinkAt > 600) {
      emit('blink', blinkAt, t);
      blinkAt = null;
    }
    if (t > 2000) {
      if (sign[1] === 1 && above[1] !== 1) {
        if (blinkAt !== null && t - blinkAt > 100) {
          emit('double_blink', blinkAt, t);
          blinkAt = null;
          quietUntil = t + 300;
        } else if (blinkAt === null && t > quietUntil) blinkAt = t;
      }
      if (sign[0] !== 0 && above[0] === 0 && t > quietUntil && blinkAt === null) {
        emit(sign[0] > 0 ? 'right' : 'left', t, t);
        quietUntil = t + 600;
      }
    }
    above[0] = sign[0];
    above[1] = sign[1];
  }
  score.missed = score.expected - score.correct - score.wrong;
  return score;
}

interface Job {
  group: string;
  name: string;
  method: 'neurobridge' | 'adaptive';
  scenario: Parameters<typeof buildScenario>[0];
}

const jobs: Job[] = [];
for (const method of ['neurobridge', 'adaptive'] as const)
  for (const condition of CONDITIONS)
    for (const seed of SEEDS) jobs.push({ group: `method:${method}`, name: condition, method, scenario: { name: '', seed, condition } });
for (const condition of CONDITIONS)
  for (const [name, distractors] of Object.entries(DISTRACTORS))
    if (distractors.length) for (const seed of SEEDS) jobs.push({ group: `distractors:${condition}`, name, method: 'neurobridge', scenario: { name: '', seed, condition, distractors } });
for (const amplitudeScale of [0.6, 0.8, 1.2, 1.5])
  for (const seed of SEEDS) jobs.push({ group: 'amplitude', name: `${Math.round(amplitudeScale * 100)} %`, method: 'neurobridge', scenario: { name: '', seed, condition: 'stable', amplitudeScale } });

const calibration: ActiveCalibration = calibrateOnSimulator(DEFAULT_SIMULATION_CONFIG);

if (process.send) {
  const [index, of] = process.argv.slice(2).map(Number);
  const out = jobs.map((j, i) => (i % of === index ? { i, score: j.method === 'adaptive' ? runAdaptiveLevel(buildScenario(j.scenario)) : runScenario(buildScenario(j.scenario), calibration) } : null)).filter(Boolean);
  process.send(out, () => process.exit(0));
} else {
  const workers = Math.max(1, Math.min(6, cpus().length - 2));
  const scores: ScenarioScore[] = [];
  await Promise.all(
    Array.from({ length: workers }, (_, w) => new Promise<void>((resolve, reject) => {
      const child = fork(fileURLToPath(import.meta.url), [String(w), String(workers)], { execArgv: process.execArgv });
      let answered = false;
      child.on('message', (m) => {
        answered = true;
        for (const { i, score } of m as Array<{ i: number; score: ScenarioScore }>) scores[i] = score;
      });
      child.on('exit', () => (answered ? resolve() : reject(new Error(`Worker ${w} failed.`))));
    }))
  );
  const rows = [...new Set(jobs.map((j) => `${j.group}|${j.name}`))].map((key) => {
    const s = mergeScores(scores.filter((_, i) => `${jobs[i].group}|${jobs[i].name}` === key));
    const lat = [...s.latenciesMs].sort((a, b) => a - b);
    const [group, name] = key.split('|');
    return {
      group, name, intended: s.expected, correct: s.correct, wrong: s.wrong, missed: s.missed, falseCommands: s.falseCommands,
      minutes: Number(s.minutes.toFixed(1)), correctPct: Number(((100 * s.correct) / s.expected).toFixed(1)),
      latencyMedianMs: Math.round(lat[lat.length >> 1] ?? NaN), latencyP95Ms: Math.round(lat[Math.floor(lat.length * 0.95)] ?? NaN),
    };
  });
  for (const group of new Set(rows.map((r) => r.group))) {
    console.log(`\n${group}`);
    console.table(rows.filter((r) => r.group === group).map(({ group: _, ...r }) => r));
  }

  const pipeline = new SignalPipeline({ source: SIMULATOR_SOURCE, filters: filtersFor(DEFAULT_SIMULATION_CONFIG), calibration });
  const signal = Array.from({ length: 60 * 250 }, (_, i) => generateEogSample({ timeMs: i * 4, config: DEFAULT_SIMULATION_CONFIG, activePulses: [] }));
  const started = performance.now();
  for (const s of signal) pipeline.push({ timeMs: s.timeMs, h: s.rawHorizontalUv, v: s.rawVerticalUv });
  const microseconds = ((performance.now() - started) * 1000) / signal.length;
  console.log(`\nPipeline: ${microseconds.toFixed(1)} µs per sample (${((microseconds * 250) / 1e4).toFixed(2)} % of one core at 250 Hz)`);

  const text = 'PLEASE HELP ME SIT UP. I WOULD LIKE A GLASS OF WATER AND THEN I WANT TO REST FOR A WHILE. THANK YOU FOR ASKING. CAN YOU OPEN THE WINDOW';
  const steps = Object.fromEntries((['qwerty', 'alpha', 'scan'] as const).map((id) => [id, Number(averageScanSteps(LAYOUT_ROWS[id], text).toFixed(2))]));
  console.log('Average scan steps per letter, without word suggestions:', steps);

  writeFileSync(
    new URL('../docs/research/benchmark-results.json', import.meta.url),
    JSON.stringify({ note: 'Synthetic data only. Not measured on people.', seeds: SEEDS, node: process.version, rows, microsecondsPerSample: Number(microseconds.toFixed(1)), scanSteps: steps }, null, 1) + '\n'
  );
}

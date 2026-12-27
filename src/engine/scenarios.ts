/**
 * Deterministic synthetic scenarios with known ground truth, and the scoring
 * used by the tests and by `npm run bench`.
 *
 * Results describe the built-in generator only. They say nothing about accuracy
 * with people or with real electrodes.
 */
import {
  ActiveEogPulse,
  CONDITION_PRESETS,
  DEFAULT_SIMULATION_CONFIG,
  EVENT_DURATIONS_MS,
  EogEventType,
  EogSample,
  SIMULATED_SAMPLE_RATE_HZ,
  SignalCondition,
  SimulationConfig,
  createSeededRng,
  generateEogSample,
} from '../utils/eogSimulator';
import {
  CalibrationStageCapture,
  CalibrationStageId,
  analyzeStageCapture,
  estimateExperimentalThresholds,
} from '../utils/gestureCalibration';
import { ActiveCalibration } from './calibration';
import { GatedEvent, SignalPipeline } from './pipeline';
import { DEFAULT_FILTER_SETTINGS, FilterSettings, GestureCommand, SourceDescriptor } from './types';

export const SIMULATOR_SOURCE: SourceDescriptor = {
  kind: 'SIMULATED',
  label: 'Built-in simulator',
  unit: 'uV',
  sampleRateHz: SIMULATED_SAMPLE_RATE_HZ,
  offset: 0,
  rails: null,
};

export function filtersFor(config: SimulationConfig): FilterSettings {
  return {
    ...DEFAULT_FILTER_SETTINGS,
    notchEnabled: config.notchFilterEnabled,
    notchHz: config.powerlineHz,
  };
}

export const STAGE_ORDER: CalibrationStageId[] = ['baseline', 'noise', 'look_left', 'look_right', 'blink', 'repeated'];

export const STAGE_EVENT: Partial<Record<CalibrationStageId, EogEventType>> = {
  look_left: 'look_left',
  look_right: 'look_right',
  blink: 'blink',
  repeated: 'double_blink',
};

/** Runs all calibration stages through the real pipeline without any user interface. */
export function calibrateOnSimulator(config: SimulationConfig): ActiveCalibration {
  const filters = filtersFor(config);
  const captures: Partial<Record<CalibrationStageId, CalibrationStageCapture>> = {};
  const pipeline = new SignalPipeline({ source: SIMULATOR_SOURCE, filters });
  const step = 1000 / SIMULATED_SAMPLE_RATE_HZ;
  let t = 0;
  const run = (ms: number, pulses: ActiveEogPulse[]): EogSample[] => {
    const out: EogSample[] = [];
    for (const end = t + ms; t < end; t += step) {
      const s = generateEogSample({ timeMs: t, config, activePulses: pulses });
      pipeline.push({ timeMs: t, h: s.rawHorizontalUv, v: s.rawVerticalUv });
      const p = pipeline.buffer.last()!;
      out.push({ ...s, horizontalUv: p.h, verticalUv: p.v });
    }
    return out;
  };
  run(1500, []);
  for (const stage of STAGE_ORDER) {
    const type = STAGE_EVENT[stage];
    const pulses: ActiveEogPulse[] = type
      ? [{ id: 1, type, startTimeMs: t + 400, durationMs: EVENT_DURATIONS_MS[type] }]
      : [];
    const samples = run(2000, pulses);
    captures[stage] = analyzeStageCapture(
      stage,
      samples,
      'SIMULATED',
      '1970-01-01T00:00:00.000Z',
      captures.baseline?.meanVerticalUv ?? 0,
      captures.baseline?.meanHorizontalUv ?? 0
    );
  }
  return {
    name: 'Benchmark calibration',
    origin: 'SIMULATED',
    thresholds: estimateExperimentalThresholds(captures).thresholds,
    conditions: { sampleRateHz: SIMULATED_SAMPLE_RATE_HZ, unit: 'uV', filters },
  };
}

const TRUTH: Partial<Record<EogEventType, GestureCommand>> = {
  look_left: 'left',
  look_right: 'right',
  blink: 'blink',
  double_blink: 'double_blink',
};

export interface ScheduledEvent {
  type: EogEventType;
  startMs: number;
  endMs: number;
  /** The command a user would expect, or null when nothing should happen. */
  expected: GestureCommand | null;
}

export interface Scenario {
  name: string;
  config: SimulationConfig;
  events: ScheduledEvent[];
  durationMs: number;
}

export function buildScenario(options: {
  name: string;
  seed: number;
  condition: SignalCondition;
  gestures?: number;
  /** Unintended events mixed in between the gestures. */
  distractors?: EogEventType[];
  amplitudeScale?: number;
  /** Spread of each gesture's duration, e.g. 0.2 for +/-20 %. */
  durationJitter?: number;
}): Scenario {
  const rng = createSeededRng(options.seed);
  const gestures: EogEventType[] = ['look_left', 'look_right', 'blink', 'double_blink'];
  const distractors = options.distractors ?? [];
  const jitter = options.durationJitter ?? 0.2;
  const events: ScheduledEvent[] = [];
  let t = 2500;
  const add = (type: EogEventType) => {
    const duration = EVENT_DURATIONS_MS[type] * (1 + (rng() * 2 - 1) * jitter);
    events.push({ type, startMs: t, endMs: t + duration, expected: TRUTH[type] ?? null });
    t += duration + 1400 + rng() * 1400;
  };
  const count = options.gestures ?? 24;
  for (let i = 0; i < count; i++) {
    if (count > 0) add(gestures[Math.floor(rng() * gestures.length)]);
    if (distractors.length > 0) add(distractors[Math.floor(rng() * distractors.length)]);
  }
  return {
    name: options.name,
    config: {
      ...DEFAULT_SIMULATION_CONFIG,
      ...CONDITION_PRESETS[options.condition],
      seed: options.seed,
      amplitudeScale: options.amplitudeScale ?? 1,
    },
    events,
    durationMs: t + 1500,
  };
}

export interface ScenarioScore {
  expected: number;
  correct: number;
  /** A different command than the one intended. */
  wrong: number;
  /** An intended gesture that produced no command (the safe kind of failure). */
  missed: number;
  /** Commands with no intended gesture behind them. */
  falseCommands: number;
  minutes: number;
  latenciesMs: number[];
  perGesture: Record<GestureCommand, { expected: number; correct: number }>;
}

export function runScenario(
  scenario: Scenario,
  calibration: ActiveCalibration,
  onEvent?: (event: GatedEvent, truth: ScheduledEvent | null) => void
): ScenarioScore {
  const pipeline = new SignalPipeline({
    source: SIMULATOR_SOURCE,
    filters: filtersFor(scenario.config),
    calibration,
  });
  const score: ScenarioScore = {
    expected: 0,
    correct: 0,
    wrong: 0,
    missed: 0,
    falseCommands: 0,
    minutes: scenario.durationMs / 60000,
    latenciesMs: [],
    perGesture: {
      left: { expected: 0, correct: 0 },
      right: { expected: 0, correct: 0 },
      blink: { expected: 0, correct: 0 },
      double_blink: { expected: 0, correct: 0 },
    },
  };
  for (const e of scenario.events) {
    if (e.expected) {
      score.expected += 1;
      score.perGesture[e.expected].expected += 1;
    }
  }

  const answered = new Set<ScheduledEvent>();
  const pulses = scenario.events.map<ActiveEogPulse>((e, i) => ({
    id: i + 1,
    type: e.type,
    startTimeMs: e.startMs,
    durationMs: e.endMs - e.startMs,
  }));
  const step = 1000 / SIMULATED_SAMPLE_RATE_HZ;
  let first = 0;
  for (let i = 0; i * step <= scenario.durationMs; i++) {
    const t = i * step;
    while (first < pulses.length && pulses[first].startTimeMs + pulses[first].durationMs < t) first++;
    const active = first < pulses.length && pulses[first].startTimeMs <= t ? [pulses[first]] : [];
    const s = generateEogSample({ timeMs: t, config: scenario.config, activePulses: active });
    const event = pipeline.push({ timeMs: t, h: s.rawHorizontalUv, v: s.rawVerticalUv });
    if (!event) continue;
    const truth =
      scenario.events.find((e) => event.startMs < e.endMs && event.endMs > e.startMs) ?? null;
    onEvent?.(event, truth);
    if (!event.decision.allowed) continue;
    if (truth?.expected && !answered.has(truth)) {
      answered.add(truth);
      if (truth.expected === event.decision.command) {
        score.correct += 1;
        score.perGesture[truth.expected].correct += 1;
        score.latenciesMs.push(event.endMs - truth.endMs);
      } else {
        score.wrong += 1;
      }
    } else {
      score.falseCommands += 1;
    }
  }
  score.missed = score.expected - score.correct - score.wrong;
  return score;
}

export function mergeScores(scores: ScenarioScore[]): ScenarioScore {
  const total = scores.reduce((a, b) => ({
    expected: a.expected + b.expected,
    correct: a.correct + b.correct,
    wrong: a.wrong + b.wrong,
    missed: a.missed + b.missed,
    falseCommands: a.falseCommands + b.falseCommands,
    minutes: a.minutes + b.minutes,
    latenciesMs: [...a.latenciesMs, ...b.latenciesMs],
    perGesture: {
      left: add(a.perGesture.left, b.perGesture.left),
      right: add(a.perGesture.right, b.perGesture.right),
      blink: add(a.perGesture.blink, b.perGesture.blink),
      double_blink: add(a.perGesture.double_blink, b.perGesture.double_blink),
    },
  }));
  return total;
}

function add(a: { expected: number; correct: number }, b: { expected: number; correct: number }) {
  return { expected: a.expected + b.expected, correct: a.correct + b.correct };
}

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assessQuality, QUALITY_LIMITS } from '../engine/quality';
import type { PipelineSample, SourceDescriptor } from '../engine/types';
import { qualityGauges, smallestLimit } from './qualityGauge';

const FS = 250;
const thresholds = {
  baselineHorizontalUv: 10,
  baselineVerticalUv: -5,
  horizontalLeftThresholdUv: -90,
  horizontalRightThresholdUv: 105,
  blinkThresholdUv: 175,
} as Parameters<typeof smallestLimit>[0];
const source: SourceDescriptor = { kind: 'SIMULATED', label: 'Test', unit: 'uV', sampleRateHz: FS, offset: 0, rails: { min: -1000, max: 1000 } };

const report = (o: { noise?: number; drift?: number; hum?: number; unrest?: number; loss?: number }) => {
  const samples = Array.from({ length: FS * 2 }, (_, i) => {
    const hum = (o.hum ?? 0) * Math.sin((2 * Math.PI * 50 * i) / FS + 0.4);
    const rest = 0.5 * Math.sin((2 * Math.PI * i) / FS);
    const base = ((o.drift ?? 0) * i) / (FS * 2 - 1);
    return { timeMs: (i * 1000) / FS, rawH: rest + hum, rawV: rest + hum, h: rest + hum, v: rest + hum, baseH: base, baseV: 0 } as PipelineSample;
  });
  let odd = 1;
  const afterNotch = samples.map(() => [((odd = -odd) * (o.noise ?? 0)) / 2, 0] as [number, number]);
  return assessQuality({ samples, afterNotch, unrest: o.unrest ?? 0, source, mainsHz: 50, referenceAmplitude: smallestLimit(thresholds), lossRatio: o.loss ?? 0 });
};

test('the smallest limit is measured from the resting level', () => {
  assert.equal(smallestLimit(thresholds), 95);
});

test('gauges carry the values and the limits of the engine', () => {
  const q = report({ noise: 4, drift: 20, unrest: 3 });
  const g = qualityGauges(q, thresholds);
  assert.deepEqual(g.map((x) => x.id), ['noise', 'unrest', 'drift', 'mains', 'loss', 'saturation']);
  assert.equal(g[0].value, q.noise);
  assert.equal(g[0].fair, QUALITY_LIMITS.noise.fair * 95);
  assert.equal(g[2].poor, QUALITY_LIMITS.drift.poor * 95);
  assert.equal(g[4].fair, QUALITY_LIMITS.loss.fair);
});

test('the worst gauge always agrees with the verdict of the engine', () => {
  const tier = { fine: 'good', raised: 'fair', high: 'poor' } as const;
  const rank = { fine: 0, raised: 1, high: 2 } as const;
  const seen = new Set<string>();
  for (const noise of [0, 9, 22, 60]) for (const drift of [0, 70, 200]) for (const hum of [0, 14, 40]) for (const unrest of [0, 17, 45]) for (const loss of [0, 0.02, 0.2]) {
    const q = report({ noise, drift, hum, unrest, loss });
    const worst = qualityGauges(q, thresholds).map((g) => g.state).sort((a, b) => rank[b] - rank[a])[0];
    assert.equal(tier[worst], q.tier, JSON.stringify({ noise, drift, hum, unrest, loss, issues: q.issues }));
    seen.add(q.tier);
  }
  assert.deepEqual([...seen].sort(), ['fair', 'good', 'poor']);
});

test('without converter limits nothing is said about clipping', () => {
  const q = { ...report({}), saturation: null };
  assert.ok(!qualityGauges(q, thresholds).some((g) => g.id === 'saturation'));
});

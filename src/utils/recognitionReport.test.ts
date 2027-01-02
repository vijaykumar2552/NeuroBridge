import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Answer, IntendedMovement, SeenMovement, scoreMeant } from '../engine/insight';
import { resolveActiveCalibration } from '../engine/calibration';
import { DEFAULT_CALIBRATION_PROFILE } from './eogSimulator';
import { generateGestureTestWindow, recognizeGestureFromWindow } from './gestureCalibration';
import { COMMANDS, WEIGHTS, confidenceSpread, confusionOf, f1, reasonsNotUsed } from './recognitionReport';

const seen = (confidence: number, used: boolean, reason = '') => ({ confidence, used, reason }) as SeenMovement;
const meant = (startMs: number, command: IntendedMovement['command']): IntendedMovement => ({ startMs, endMs: startMs + 400, type: 'blink', command });
const given = (startMs: number, command: Answer['command']): Answer => ({ startMs, endMs: startMs + 100, command });

describe('recognition report', () => {
  it('counts confidences in steps of ten, and apart those that were never calculated', () => {
    const r = confidenceSpread([seen(0, false), seen(0.3, false), seen(0.58, true), seen(0.99, true), seen(1, true)]);
    assert.equal(r.without, 1);
    assert.equal(r.calculated, 4);
    assert.deepEqual([r.bins[3].held, r.bins[5].used, r.bins[9].used], [1, 1, 2]);
    assert.equal(r.bins.reduce((n, b) => n + b.used + b.held, 0), 4);
    assert.equal(r.middle, (0.58 + 0.99) / 2);
    assert.equal(confidenceSpread([]).middle, null);
  });

  it('puts reasons together that differ only in a measured number', () => {
    const r = reasonsNotUsed([seen(0, false, 'Noise (12.5 µV) above 10.0 µV.'), seen(0, false, 'Noise (-3 µV) above 9.1 µV.'), seen(0, false, 'Eye control is off.'), seen(1, true, 'Used.')]);
    assert.deepEqual(r, [{ reason: 'Noise (… µV) above … µV.', times: 2 }, { reason: 'Eye control is off.', times: 1 }]);
  });

  it('agrees with the score about right, missed and false commands', () => {
    const intended = [meant(0, 'left'), meant(1000, 'right'), meant(2000, 'blink'), meant(3000, null), meant(9500, 'left')];
    const answers = [given(50, 'left'), given(200, 'left'), given(1100, 'blink'), given(3100, 'right'), given(9600, 'left')];
    const t = confusionOf(answers, intended, 10_000);
    const s = scoreMeant(answers, intended, 10_000);
    for (const c of COMMANDS) {
      assert.equal(t[c][c], s.of[c].correct, `${c} right`);
      const row = COMMANDS.reduce((n, g) => n + t[c][g], t[c].nothing);
      assert.equal(row, s.of[c].intended, `${c} meant`);
      const wrong = COMMANDS.reduce((n, m) => n + (m === c ? 0 : t[m][c]), t.nothing[c]);
      assert.equal(wrong, s.of[c].wrong, `${c} wrong`);
    }
    assert.equal(COMMANDS.reduce((n, c) => n + t.nothing[c], 0), s.falseAnswers);
    assert.equal(t.right.blink, 1);
    assert.equal(t.blink.nothing, 1);
  });

  it('shows the weights that the recognition really uses', () => {
    const { thresholds } = resolveActiveCalibration(DEFAULT_CALIBRATION_PROFILE, []);
    let compared = 0;
    for (const scenario of ['left', 'right', 'blink', 'double_blink'] as const) {
      const { gesture, confidence, confidenceBreakdown: p } = recognizeGestureFromWindow(generateGestureTestWindow(scenario, {}), thresholds);
      const base = WEIGHTS.thresholdMargin * p.thresholdMargin + WEIGHTS.noiseSeparation * p.noiseSeparation + WEIGHTS.channelPurity * p.channelPurity;
      const wanted = gesture === 'double_blink' ? (1 - WEIGHTS.timingMatch) * base + WEIGHTS.timingMatch * p.timingMatch! : base;
      assert.ok(confidence > 0, scenario);
      assert.ok(Math.abs(confidence - wanted) < 0.02, `${scenario}: ${confidence} and ${wanted}`);
      compared += 1;
    }
    assert.equal(compared, 4);
  });

  it('gives no F1 without both numbers', () => {
    assert.equal(f1(null, 1), null);
    assert.equal(f1(0, 0), 0);
    assert.equal(f1(0.5, 1)!.toFixed(4), '0.6667');
  });
});

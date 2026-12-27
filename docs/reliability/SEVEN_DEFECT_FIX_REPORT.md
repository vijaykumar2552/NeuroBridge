# Seven-defect fix report

| | |
|---|---|
| Date | 2026-12-26 |
| Covers | Defects 1 to 7 of the [readiness report](FINAL_PRE_EOG_HARDWARE_READINESS_REPORT.md), approved by the project owner |
| Status | All seven **FIXED** in software |
| Tested with | Automated tests and artificial signals. **Not** with the physical board and not with a person |
| Electrodes on a person | Still **BLOCKED**. Electrical safety is not confirmed |

## 1. What is different now

| # | Before | Now |
|---|---|---|
| 1 | Calibration measured from the middle of the converter range. If the signal rested elsewhere, no movement was recognised | Every movement is measured from the resting level of its own step |
| 2 | Exchanged directions went unnoticed. Left acted as right | The calibration is refused, and the screen says which "Reverse direction" to switch |
| 3 | Calibration and eye control were possible by USB | By USB neither is possible. Watching and recording still work |
| 4 | Results rated "Too noisy", or without any movement, could be used | They cannot be saved or used. The screen names the step and what to do |
| 5 | "Good signal" stayed when the board fell silent | "No data" after 1.5 seconds. It goes on by itself when data returns |
| 6 | Two short natural blinks counted as a double blink | Both blinks must have at least 75 % of the measured length |
| 7 | Movements that arrived late acted as if they were new | More than 1 second late: not used, and the reason is shown. A shorter delay is added to the age the app works with |

**You will also notice:**

- **Calibrating on the simulator is stricter.** From 60 different starting moments, all 60 calibrations were accepted with the signal condition "Stable", 16 with "Noisy" and 4 with "Drifting". Use "Stable".
- **Saved simulator profiles still work**, unless they were rated "Too noisy". A profile made with a device must be measured again.
- **Very small signals are refused as a whole.** If a blink is below about 40 counts, the calibration cannot be used. Before, blinks sometimes worked and looks did not.

## 2. Causes and solutions

**1. Resting level.** The size of a movement was its distance from zero. It is now its distance from the resting level, which is taken from the start or the end of the same step. A movement that begins too early or ends too late therefore does little harm. The limits are stored as distances, because the resting level is measured continuously in use. [gestureCalibration.ts:245](../../src/utils/gestureCalibration.ts#L245)

**2 and 4. Unusable measurements.** One function now lists every reason against a measurement. The Calibration screen, the saved profiles, imported files and the last check before a command all use it. A profile that is already stored is therefore checked as well. [gestureCalibration.ts:485](../../src/utils/gestureCalibration.ts#L485)

A movement must reach 5 times the noise. In 2,400 simulated steps without a movement, plain noise reached at most 4.73 times its own level.

**3. USB.** One rule decides whether a source may control the app or be calibrated. The signal engine and all screens ask it, so no single screen can forget it. [commandGate.ts:9](../../src/engine/commandGate.ts#L9)

**5. Silence.** Signal quality was only updated when data arrived. The engine now also measures how long nothing has arrived. [engine.ts:550](../../src/engine/engine.ts#L550)

**6. Double blink.** The length was checked for single blinks only. Now the shorter blink of a pair is checked too. [streamingRecognizer.ts:337](../../src/engine/streamingRecognizer.ts#L337)

**7. Late data.** The app already knew how far the data lagged behind, because it counts samples, but did not use it. Each sample now carries its delay up to the last check. [npgLiteProtocol.ts:112](../../src/device/npgLiteProtocol.ts#L112), [commandGate.ts:35](../../src/engine/commandGate.ts#L35)

## 3. Before and after

The same programs ran with the old and the new code. All signals are artificial.

| Experiment | Before | Now |
|---|---|---|
| Resting level 100 counts above the middle | 0 of 40 movements recognised | 40 of 40 |
| Resting level 300 above, 300 below, 767 above, 796 below | 0 of 40 each | 39 of 40 each |
| Left and right exchanged | 20 of 20 looks acted the wrong way | No command, reason shown |
| Calibration without a movement, then 140 minutes of noise | 6 false commands | None |
| Two blinks of half the usual length in quick succession | 30 of 30 counted as a double blink | 0 of 30 |
| A look that arrives more than 3 seconds late | Acted as a new command | Refused |

The one missed movement in the second row was always the first one after calibrating (section 6, last point).

**Unchanged:** filters, resting level in use, segment limits, the certainty formula, all other limits, the NPG Lite protocol and the recording format.

## 4. Checks

| Check | Result |
|---|---|
| Type check | Passed, 0 errors |
| Unit tests | **157 of 157**, 0 skipped: the 146 earlier ones and 11 new |
| Chrome tests | **77 of 77** in the last complete run: the 73 earlier ones and 4 new |
| Production build | Passed. `dist` now holds the new version |
| Time per sample | Same as before |

Each defect has at least one test. I also ran the new tests with the old code: all 11 unit tests and all 4 Chrome tests fail there, as they should. No expectation of an earlier test was changed; two tests were extended.

**All four complete Chrome runs:**

| Run | Result | Reason |
|---|---|---|
| 1 | 76 of 77 | A USB test clicked beside its button. Cause found, see below |
| 2 | 77 of 77 | |
| 3 | 76 of 77 | The computer went into standby during the run. "touch: smallest phone…" failed, the test with the known timing weakness (point 14 of the readiness report) |
| 4 | 77 of 77 | No standby |

**The cause in run 1** was the test program, not the app. It ticks the USB safety line by script, the page then scrolls smoothly, and the next click was measured during that movement. I repeated only this step: 102 of 360 clicks were lost, with old and new code alike. Now the test waits until the page stands still, and 0 of 135 were lost.

## 5. Effect on the benchmark

Generated signals, 120 movements per row. The adaptive comparison method gave exactly the same results as before.

| Signal | Correct before | Correct now | Wrong or false now |
|---|---|---|---|
| Stable | 120 | 120 | 0 |
| Strong drift | 91 | 92 | 7 (before 7) |
| Artifacts | 92 | 96 | 0 |
| Artifacts and natural blinks | 87 | 82 | 10 (before 8) |
| Movements shrunk to 60 % | 28 | 22 | 0 |

The other rows changed by at most 2 correct commands. Some rows are better and some are worse, so this is **not** an improvement everywhere. All rows: [benchmarks](../research/ALGORITHM_BENCHMARKS.md).

## 6. Remaining limits

- **Nothing here was tried with your board or with real eyes.** How often a real person's calibration will be refused is unknown.
- The values 5 times the noise, 75 %, 1 second and 1.5 seconds are engineering choices. Nobody has validated them.
- Two natural blinks in quick succession that are almost as long as deliberate ones still count as a double blink.
- A constant or slowly growing delay is not noticed. The app can only compare with the steady flow.
- By Bluetooth the app cannot see whether a charger is plugged in. This rule stays with the people.
- If eye control was on when the board fell silent, it is on again when data returns.
- **New observation, not changed:** if the signal rests far from the middle, the app refuses movements for about 2.6 seconds after a calibration is taken into use. It then says "The resting level is drifting strongly", which is not true. This is harmless but confusing.

Points 8 to 18 of the readiness report are unchanged.

## 7. Files

| Part | Files |
|---|---|
| Calibration and recognition | `src/utils/gestureCalibration.ts`, `calibrationFiles.ts`; `src/engine/calibration.ts`, `scenarios.ts`, `streamingRecognizer.ts`, `filters.ts` |
| Commands and signal quality | `src/engine/commandGate.ts`, `pipeline.ts`, `engine.ts`, `quality.ts`, `types.ts` |
| Device | `src/device/npgLiteProtocol.ts`, `npgLiteConnection.ts`, `useNpgLite.ts` |
| Screens | `src/components/CalibrationView.tsx`, `SignalBar.tsx`, `DashboardView.tsx`, `SignalMonitorView.tsx`, `NpgLitePanel.tsx`, `ui.tsx`; in `advanced/`: `CalibrationSection.tsx`, `ConnectionSection.tsx`, `GestureSection.tsx`, `SignalSection.tsx` |
| Tests | New: `src/engine/deviceSafety.test.ts`. Extended: `npgLiteHardware.test.ts`, `controlCenter.test.ts`, `scripts/e2e.ts` |
| Documents | This report. Corrected: user guide, safety and limitations, architecture, algorithm comparison, benchmarks with their results file, NPG Lite setup guide and integration. Notes added: readiness report |

## 8. Backup

`backup/2026-12-26_140855-before-seven-fixes` was made before the first change. It holds `src`, `scripts`, `docs`, `dist` and both package files: 195 files, each with its SHA-256 checksum in `ORIGINAL_SHA256.txt`. I checked all of them again after the last change. The older backups are untouched.

To go back, copy these folders from the backup over the project. Then delete `src/engine/deviceSafety.test.ts` and this report.

## 9. Not done

No electrodes, no person, no test with the physical board, no change to firmware, protocol or packages, no Git operation.

## 10. Next steps

1. **You:** repeat [step A](FINAL_PRE_EOG_HARDWARE_READINESS_REPORT.md#step-a-repeat-the-usb-test-nobody-connected-you-about-20-minutes) with this version, with all electrode cables out of the board. New to check: "Eye control" at the top is grey, and the Calibration screen says that it is not possible by USB.
2. **You:** send the questions of step B to the manufacturer.
3. Until their answer confirms electrical safety, nobody wears electrodes.

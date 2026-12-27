# Gesture recognition validation report

Phase E. **No genuine eye movement has ever been recognised by NeuroBridge.** The numbers below describe a signal model and say nothing about accuracy with people.

**Environment E1:** Windows 11 Home (10.0.26300), Node 24.22.1, Chrome 159.0.8154.113 without a window, 2026-12-27.

**Data:** *synthetic* means generated signals or an artificial board. It shows what the software does, never how well it works with a real board or real eyes.

## 1. Synthetic performance

Ten random seeds (9101 to 9110) that were never used before, 240 intended movements per signal. Every intended movement is known, so the metrics can be calculated.

- **TP:** the right command. **FP:** a command that was wrong or not intended. **FN:** an intended movement without its right command.
- Precision = TP / (TP + FP). Recall = TP / (TP + FN). F1 combines both. All in percent.
- One movement read as another counts as FN for the intended command and as FP for the other.

| Signal | Command | Intended | TP | FP | FN | Precision | Recall | F1 |
|---|---|---|---|---|---|---|---|---|
| Stable | left | 66 | 66 | 0 | 0 | 100.0 | 100.0 | 100.0 |
| Stable | right | 60 | 60 | 0 | 0 | 100.0 | 100.0 | 100.0 |
| Stable | blink | 61 | 61 | 0 | 0 | 100.0 | 100.0 | 100.0 |
| Stable | double blink | 53 | 53 | 0 | 0 | 100.0 | 100.0 | 100.0 |
| Stable | **all** | 240 | 240 | 0 | 0 | 100.0 | 100.0 | 100.0 |
| Drift | left | 66 | 46 | 7 | 20 | 86.8 | 69.7 | 77.3 |
| Drift | right | 60 | 36 | 4 | 24 | 90.0 | 60.0 | 72.0 |
| Drift | blink | 61 | 53 | 0 | 8 | 100.0 | 86.9 | 93.0 |
| Drift | double blink | 53 | 46 | 0 | 7 | 100.0 | 86.8 | 92.9 |
| Drift | **all** | 240 | 181 | 11 | 59 | 94.3 | 75.4 | 83.8 |
| Artifacts | left | 66 | 41 | 1 | 25 | 97.6 | 62.1 | 75.9 |
| Artifacts | right | 60 | 45 | 0 | 15 | 100.0 | 75.0 | 85.7 |
| Artifacts | blink | 61 | 48 | 0 | 13 | 100.0 | 78.7 | 88.1 |
| Artifacts | double blink | 53 | 46 | 0 | 7 | 100.0 | 86.8 | 92.9 |
| Artifacts | **all** | 240 | 180 | 1 | 60 | 99.4 | 75.0 | 85.5 |
| Stable, natural blinks | left | 60 | 60 | 0 | 0 | 100.0 | 100.0 | 100.0 |
| Stable, natural blinks | right | 60 | 60 | 0 | 0 | 100.0 | 100.0 | 100.0 |
| Stable, natural blinks | blink | 71 | 71 | 4 | 0 | 94.7 | 100.0 | 97.3 |
| Stable, natural blinks | double blink | 49 | 49 | 0 | 0 | 100.0 | 100.0 | 100.0 |
| Stable, natural blinks | **all** | 240 | 240 | 4 | 0 | 98.4 | 100.0 | 99.2 |
| Drift, natural blinks | left | 60 | 44 | 8 | 16 | 84.6 | 73.3 | 78.6 |
| Drift, natural blinks | right | 60 | 36 | 2 | 24 | 94.7 | 60.0 | 73.5 |
| Drift, natural blinks | blink | 71 | 67 | 31 | 4 | 68.4 | 94.4 | 79.3 |
| Drift, natural blinks | double blink | 49 | 42 | 0 | 7 | 100.0 | 85.7 | 92.3 |
| Drift, natural blinks | **all** | 240 | 189 | 41 | 51 | 82.2 | 78.8 | 80.4 |
| Artifacts, natural blinks | left | 60 | 44 | 1 | 16 | 97.8 | 73.3 | 83.8 |
| Artifacts, natural blinks | right | 60 | 43 | 0 | 17 | 100.0 | 71.7 | 83.5 |
| Artifacts, natural blinks | blink | 71 | 59 | 19 | 12 | 75.6 | 83.1 | 79.2 |
| Artifacts, natural blinks | double blink | 49 | 44 | 0 | 5 | 100.0 | 89.8 | 94.6 |
| Artifacts, natural blinks | **all** | 240 | 190 | 20 | 50 | 90.5 | 79.2 | 84.4 |
| Stable, muscle and head | left | 60 | 60 | 0 | 0 | 100.0 | 100.0 | 100.0 |
| Stable, muscle and head | right | 60 | 60 | 0 | 0 | 100.0 | 100.0 | 100.0 |
| Stable, muscle and head | blink | 71 | 71 | 0 | 0 | 100.0 | 100.0 | 100.0 |
| Stable, muscle and head | double blink | 49 | 49 | 0 | 0 | 100.0 | 100.0 | 100.0 |
| Stable, muscle and head | **all** | 240 | 240 | 0 | 0 | 100.0 | 100.0 | 100.0 |
| 60 % of the size | left | 66 | 30 | 0 | 36 | 100.0 | 45.5 | 62.5 |
| 60 % of the size | right | 60 | 17 | 0 | 43 | 100.0 | 28.3 | 44.2 |
| 60 % of the size | blink | 61 | 0 | 0 | 61 | n/a | 0.0 | n/a |
| 60 % of the size | double blink | 53 | 0 | 0 | 53 | n/a | 0.0 | n/a |
| 60 % of the size | **all** | 240 | 47 | 0 | 193 | 100.0 | 19.6 | 32.8 |

## 2. Recorded signals

BLOCKED. No genuine EOG recording exists. The file of 2026-12-25 holds raw values of open inputs, not eye signals.

## 3. Live hardware

BLOCKED. No metrics were calculated.

## Tests (E)

| ID | Test | Status | Data |
|---|---|---|---|
| E-01 | Look left, look right, blink, double blink | **PASS** | Synthetic |
| E-02 | Rest | **PARTIAL** | Synthetic |
| E-03 | Uncertain movements | **PASS** | Synthetic |
| E-04 | Noise, drift, artifacts | **PARTIAL** | Synthetic |
| E-05 | Natural blinks | **FAIL** | Synthetic |
| E-06 | Two natural blinks in quick succession | **FAIL** | Synthetic |
| E-07 | Reading along lines | **FAIL** | Synthetic |
| E-08 | Missed movements | **PASS** | Synthetic |
| E-09 | Calibration does not fit | **PASS** | Synthetic |
| E-10 | Late movements | **PASS** | Synthetic |
| E-11 | Genuine recordings | **BLOCKED** | Recorded, board needed |
| E-12 | Live with a person | **BLOCKED** | Live, board needed |

### E-01: Look left, look right, blink, double blink

- **Objective:** Recognise clear movements
- **Preconditions:** Simulator calibration
- **Procedure:** 240 movements, clean signal, new random seeds
- **Expected:** Right command
- **Actual:** 240 of 240
- **Status:** PASS
- **Data:** Synthetic
- **Evidence:** [gesture_metrics.txt](evidence/gesture_metrics.txt)
- **Environment:** E1

### E-02: Rest

- **Objective:** No command without a movement
- **Preconditions:** As E-01
- **Procedure:** 60 minutes each of clean, drifting and disturbed signal
- **Expected:** 0 commands
- **Actual:** Clean: 0. Drift: 3. Artifacts: 3 (MT-01)
- **Status:** PARTIAL
- **Data:** Synthetic
- **Evidence:** [rest_pause_roundtrip.txt](evidence/rest_pause_roundtrip.txt), [commands_at_rest.txt](evidence/commands_at_rest.txt)
- **Environment:** E1

### E-03: Uncertain movements

- **Objective:** Refuse what is unclear
- **Preconditions:** None
- **Procedure:** Uncertain, noisy, disturbed and marginal events
- **Expected:** No command, reason shown
- **Actual:** As expected
- **Status:** PASS
- **Data:** Synthetic
- **Evidence:** [unit.txt](evidence/unit.txt)
- **Environment:** E1

### E-04: Noise, drift, artifacts

- **Objective:** Measure the effect
- **Preconditions:** As E-01
- **Procedure:** 240 movements each
- **Expected:** No target exists
- **Actual:** Recall about 75 %; see the table
- **Status:** PARTIAL
- **Data:** Synthetic
- **Evidence:** [gesture_metrics.txt](evidence/gesture_metrics.txt)
- **Environment:** E1

### E-05: Natural blinks

- **Objective:** Ignore them
- **Preconditions:** As E-01
- **Procedure:** 240 natural blinks between 240 movements
- **Expected:** No command
- **Actual:** Clean: 4 false commands. Drift: 31. Artifacts: 20, in about 21 minutes each (MT-01)
- **Status:** FAIL
- **Data:** Synthetic
- **Evidence:** [gesture_metrics.txt](evidence/gesture_metrics.txt)
- **Environment:** E1

### E-06: Two natural blinks in quick succession

- **Objective:** Not a deliberate double blink
- **Preconditions:** Artificial device
- **Procedure:** Pairs of 50, 70 and 100 % of the deliberate length
- **Expected:** Ignored
- **Actual:** 50 %: ignored. **70 %, at 70 % of the size or more: 10 of 10 count as a double blink** when they follow within 350 ms (MT-01)
- **Status:** FAIL
- **Data:** Synthetic
- **Evidence:** [natural_blink_pairs.txt](evidence/natural_blink_pairs.txt)
- **Environment:** E1

### E-07: Reading along lines

- **Objective:** No commands while reading
- **Preconditions:** Artificial device
- **Procedure:** 24 lines of different width
- **Expected:** 0 commands
- **Actual:** Up to 60 % of a calibrated look: 0. From 80 %: 12 to 20 (MT-03)
- **Status:** FAIL
- **Data:** Synthetic
- **Evidence:** [reading_lines.txt](evidence/reading_lines.txt)
- **Environment:** E1

### E-08: Missed movements

- **Objective:** Measure
- **Preconditions:** As E-01
- **Procedure:** Movements at 60 % of the calibrated size
- **Expected:** Missed rather than wrong
- **Actual:** 193 of 240 missed, none wrong
- **Status:** PASS
- **Data:** Synthetic
- **Evidence:** [gesture_metrics.txt](evidence/gesture_metrics.txt)
- **Environment:** E1

### E-09: Calibration does not fit

- **Objective:** Block commands
- **Preconditions:** As C-11
- **Procedure:** As C-11
- **Expected:** 0 commands
- **Actual:** 0 commands
- **Status:** PASS
- **Data:** Synthetic
- **Evidence:** [calibration_validity.txt](evidence/calibration_validity.txt)
- **Environment:** E1

### E-10: Late movements

- **Objective:** Not used as if new
- **Preconditions:** Artificial device
- **Procedure:** Delays of 0 to 4 s
- **Expected:** Refused when old
- **Actual:** Used up to 0.8 s, refused from 1 s
- **Status:** PASS
- **Data:** Synthetic
- **Evidence:** [seven_fixes.txt](evidence/seven_fixes.txt)
- **Environment:** E1

### E-11: Genuine recordings

- **Objective:** Metrics on real signals
- **Preconditions:** Recordings with notes of what the person did
- **Procedure:** -
- **Expected:** -
- **Actual:** None exist, so no metrics were calculated
- **Status:** BLOCKED
- **Data:** Recorded, board needed
- **Evidence:** -
- **Environment:** not executed

### E-12: Live with a person

- **Objective:** Real performance
- **Preconditions:** B-18
- **Procedure:** -
- **Expected:** -
- **Actual:** Not allowed yet
- **Status:** BLOCKED
- **Data:** Live, board needed
- **Evidence:** -
- **Environment:** not executed

# Signal processing validation report

Filters, resting level, quality and calibration (phase D). **All signals are synthetic.** Limits in the code are engineering choices that nobody has validated on people.

**Environment E1:** Windows 11 Home (10.0.26300), Node 24.22.1, Chrome 159.0.8154.113 without a window, 2026-12-27.

**Data:** *synthetic* means generated signals or an artificial board. It shows what the software does, never how well it works with a real board or real eyes.

| ID | Test | Status | Data |
|---|---|---|---|
| D-01 | Filters | **PASS** | Synthetic |
| D-02 | Resting level | **PASS** | Synthetic |
| D-03 | Signal quality | **PASS** | Synthetic |
| D-04 | Noise and artifacts | **PASS** | Synthetic |
| D-05 | Drift | **PARTIAL** | Synthetic |
| D-06 | Creating a calibration | **PASS** | Synthetic |
| D-07 | Calibration becomes invalid | **PASS** | Synthetic |
| D-08 | Inputs, sample rate, unit, direction | **PASS** | Synthetic |
| D-09 | Stored calibration | **PASS** | Synthetic |
| D-10 | Wrong sample rate | **FAIL** | Synthetic |
| D-11 | Real EOG | **BLOCKED** | Live, board needed |

### D-01: Filters

- **Objective:** Remove hum, keep eye movements
- **Preconditions:** None
- **Procedure:** Test signals through the 50/60 Hz and 20 Hz filters
- **Expected:** Hum reduced, movement kept, no jump at the start
- **Actual:** As expected
- **Status:** PASS
- **Data:** Synthetic
- **Evidence:** [unit.txt](evidence/unit.txt)
- **Environment:** E1

### D-02: Resting level

- **Objective:** Work wherever the signal rests
- **Preconditions:** 24 artificial people, resting level up to 800 counts from the middle
- **Procedure:** Calibrate, then four movements each
- **Expected:** Right command
- **Actual:** 96 of 96
- **Status:** PASS
- **Data:** Synthetic
- **Evidence:** [seven_fixes.txt](evidence/seven_fixes.txt)
- **Environment:** E1

### D-03: Signal quality

- **Objective:** Detect flat, clipped, missing and noisy signals
- **Preconditions:** None
- **Procedure:** Feed each kind
- **Expected:** Reported
- **Actual:** As expected. A silent board: still "good" after 1.3 s, "No data" by 2 s
- **Status:** PASS
- **Data:** Synthetic
- **Evidence:** [unit.txt](evidence/unit.txt), [seven_fixes.txt](evidence/seven_fixes.txt)
- **Environment:** E1

### D-04: Noise and artifacts

- **Objective:** Do not turn noise into commands
- **Preconditions:** Good calibration
- **Procedure:** Muscle and head disturbances between 240 movements
- **Expected:** No false command
- **Actual:** 0 false commands
- **Status:** PASS
- **Data:** Synthetic
- **Evidence:** [gesture_metrics.txt](evidence/gesture_metrics.txt)
- **Environment:** E1

### D-05: Drift

- **Objective:** Find the limit
- **Preconditions:** Good calibration
- **Procedure:** Even drift of 0 to 200 counts per second, 40 movements each
- **Expected:** Refuse rather than guess
- **Actual:** Up to 50: at least 39 of 40. At 100: 5 of 40, at 200: 1 of 40. No wrong command. With wave-like drift, wrong commands do occur (MT-01)
- **Status:** PARTIAL
- **Data:** Synthetic
- **Evidence:** [drift.txt](evidence/drift.txt), [gesture_metrics.txt](evidence/gesture_metrics.txt)
- **Environment:** E1

### D-06: Creating a calibration

- **Objective:** Accept good and refuse unusable ones
- **Preconditions:** Artificial device
- **Procedure:** Good, missing, exchanged and noisy movements
- **Expected:** Unusable ones are refused with a reason
- **Actual:** As expected. "Marginal" results stay usable by design
- **Status:** PASS
- **Data:** Synthetic
- **Evidence:** [seven_fixes.txt](evidence/seven_fixes.txt)
- **Environment:** E1

### D-07: Calibration becomes invalid

- **Objective:** Block after changes
- **Preconditions:** Valid calibration
- **Procedure:** As C-11
- **Expected:** 0 commands
- **Actual:** 0 commands
- **Status:** PASS
- **Data:** Synthetic
- **Evidence:** [calibration_validity.txt](evidence/calibration_validity.txt)
- **Environment:** E1

### D-08: Inputs, sample rate, unit, direction

- **Objective:** Refuse unsuitable profiles
- **Preconditions:** None
- **Procedure:** Profiles with other values
- **Expected:** Refused
- **Actual:** All refused with a reason
- **Status:** PASS
- **Data:** Synthetic
- **Evidence:** [calibration_validity.txt](evidence/calibration_validity.txt)
- **Environment:** E1

### D-09: Stored calibration

- **Objective:** Survive refresh, export and import
- **Preconditions:** None
- **Procedure:** Save, reload, export, import, damage
- **Expected:** Kept; damaged ones refused
- **Actual:** As expected
- **Status:** PASS
- **Data:** Synthetic
- **Evidence:** [unit.txt](evidence/unit.txt), [chrome_run_1.txt](evidence/chrome_run_1.txt), [chrome_run_2.txt](evidence/chrome_run_2.txt), [chrome_run_3.txt](evidence/chrome_run_3.txt)
- **Environment:** E1

### D-10: Wrong sample rate

- **Objective:** Warn when the rate is wrong
- **Preconditions:** None
- **Procedure:** Code reading; earlier experiment in the [audit](../reliability/FINAL_PRE_EOG_HARDWARE_READINESS_REPORT.md), point 10
- **Expected:** A warning
- **Actual:** The rate is shown, but nothing warns (MT-05)
- **Status:** FAIL
- **Data:** Synthetic
- **Evidence:** [audit, point 10](../reliability/FINAL_PRE_EOG_HARDWARE_READINESS_REPORT.md)
- **Environment:** E1

### D-11: Real EOG

- **Objective:** Check filters and limits on eyes
- **Preconditions:** B-18
- **Procedure:** -
- **Expected:** -
- **Actual:** No real recording exists
- **Status:** BLOCKED
- **Data:** Live, board needed
- **Evidence:** -
- **Environment:** not executed

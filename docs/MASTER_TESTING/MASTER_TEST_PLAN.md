# Master test plan

2026-12-27. Testing only: no new features, no repairs.

## Status words

| Word | Meaning |
|---|---|
| PASS | Verified with evidence. Never used when the requirement concerns real hardware or people and only synthetic data was used |
| PARTIAL | Some of it verified, the rest named |
| FAIL | Failure reproduced |
| BLOCKED | Cannot be tested safely or at present |
| NOT TESTED | Not executed |

## Audit before testing

| Question | Finding |
|---|---|
| Are the earlier corrections in the code? | Yes: three reliability fixes, both recording locks and all seven defect fixes. Checked by running them, not only from the reports |
| Is recording configuration integrity present? | Yes (C-05, C-10) |
| Is a mission unfinished? | No development task. Open: the USB test with the real board, the inquiry to the manufacturer, and points 8 to 18 of the [audit](../reliability/FINAL_PRE_EOG_HARDWARE_READINESS_REPORT.md) |
| Do reports disagree with the code? | Some older ones are out of date (MT-08) |

## Completed missions and their evidence

| Mission | Evidence |
|---|---|
| Base application | [Requirements](../40_HOUR/REQUIREMENTS_TRACEABILITY.md), [test report](../testing/TEST_REPORT.md) |
| Interface, control center, mobile | [Motion](../UI_MOTION_DESIGN_REPORT.md), [control center](../ADVANCED_CONTROL_CENTER_REPORT.md), [mobile](../MOBILE_MISSION_FINAL_REPORT.md) |
| NPG Lite integration, first USB test | [Integration](../hardware/REAL_NPG_LITE_INTEGRATION_FINAL_REPORT.md), exported file of 2026-12-25 |
| Reliability | [Three defects](../reliability/THREE_DEFECT_RELIABILITY_FINAL_REPORT.md), [recording locks](../reliability/RECORDING_CONFIGURATION_INTEGRITY_REPORT.md), [seven defects](../reliability/SEVEN_DEFECT_FIX_REPORT.md) |
| USB validation | [Software part](../reliability/POST_FIX_USB_HARDWARE_VALIDATION_REPORT.md); real board open |

## Inventory of existing tests

| File | Tests | Covers |
|---|---|---|
| `device/npgLite.test.ts` | 11 | Protocol, USB, Bluetooth |
| `device/npgLiteHardware.test.ts` | 34 | Errors, lost samples, connection report |
| `engine/deviceSafety.test.ts` | 10 | The seven defect fixes |
| `engine/engine.test.ts` | 41 | Filters, quality, gate, recording, calibration validity |
| `utils/communications.test.ts` | 12 | Scanning, suggestions |
| `utils/controlCenter.test.ts` | 14 | Settings, diagnostics, profiles |
| `utils/eogSignalProcessing.test.ts` | 10 | Lab filters, import |
| `utils/eogSimulator.test.ts` | 5 | Simulator |
| `utils/gestureCalibration.test.ts` | 4 | Calibration, recognition |
| `utils/storage.test.ts` | 16 | Storage, failures |
| `scripts/e2e.ts` | 77 | The app in Chrome |

## Gaps in the existing tests, closed today by separate programs

Precision, recall and F1 on new seeds; refresh while connecting and recording; 30 reconnections; memory; a full ten-minute recording; the real speech engine. These programs are not part of the project. Their results are in [evidence](evidence/).

**Gaps that remain:** real board, real eyes, real phones, screen readers, other browsers, someone listening to the speech.

## Plan by phase

| Phase | Tests | Report |
|---|---|---|
| A, C, H | A-01 to A-06, C-01 to C-12, H-01 to H-07 | [Execution](TEST_EXECUTION_REPORT.md) |
| B | B-01 to B-18 | [Hardware](HARDWARE_VALIDATION_REPORT.md) |
| D | D-01 to D-11 | [Signal processing](SIGNAL_PROCESSING_VALIDATION_REPORT.md) |
| E | E-01 to E-12 | [Gestures](GESTURE_RECOGNITION_VALIDATION_REPORT.md) |
| F | F-01 to F-13 | [Communication](COMMUNICATION_WORKFLOW_REPORT.md) |
| G | G-01 to G-12 | [Accessibility](ACCESSIBILITY_VALIDATION_REPORT.md) |

Objective, preconditions, procedure and expected result are given with each test in its report.

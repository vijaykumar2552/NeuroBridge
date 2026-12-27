# Final project validation report

2026-12-27. For the project owner and the later supervisor.

**NeuroBridge works as a software demonstration with simulated signals. It is not validated with the present version on the real board, with real eye signals or with people, and it is not ready for a supervised EOG recording yet.**

## Results

91 tests: **54 PASS**, **21 PARTIAL**, **5 FAIL**, **7 BLOCKED**, **4 NOT TESTED**.

All PASS results concern software. Most used synthetic data. Many hardware tests are PARTIAL because only an artificial board was available.

## The twelve questions

| # | Question | Status | Answer |
|---|---|---|---|
| 1 | Does it build? | PASS | Yes, and the type check shows no errors |
| 2 | Do all automated tests pass? | PARTIAL | Unit tests: 157 of 157. Chrome tests: 227 of 231 in three runs; each of the 77 tests passed at least twice. The four failures come from the test program (MT-07) |
| 3 | USB with the real board verified on the latest software? | NOT TESTED | The board was not plugged in |
| 4 | Six-channel reception verified? | PARTIAL | Real board with the older version, and an artificial board with the present one |
| 5 | Recording and export reliable? | PARTIAL | Values, gaps and settings were exact. A refresh deletes recordings without asking (MT-02) |
| 6 | Calibration and gesture algorithms tested? | PARTIAL | Yes, with synthetic signals only. Known weaknesses: natural blinks, drift, reading |
| 7 | Genuine EOG collected? | BLOCKED | No |
| 8 | Genuine gestures recognised? | BLOCKED | No |
| 9 | READ, WRITE, HELP tested end to end? | PARTIAL | Yes, with simulated gestures, mouse and keyboard. Not with real eyes, and nobody listened to the speech |
| 10 | Mobile accessibility validated? | PARTIAL | Browser emulation only |
| 11 | What remains blocked? | BLOCKED | See below |
| 12 | Ready for supervised EOG validation? | BLOCKED | No |

## What is still needed, in this order

| # | Step | Who |
|---|---|---|
| 1 | Decide on MT-02, which protects your recordings | You decide, then development |
| 2 | [USB test with the real board](../reliability/POST_FIX_USB_HARDWARE_VALIDATION_REPORT.md#5-your-test-with-the-real-board), no electrodes | You |
| 3 | Send the [inquiry on electrical safety](../hardware/MANUFACTURER_ELECTRICAL_SAFETY_INQUIRY.md) and get a written answer | You, manufacturer |
| 4 | Bluetooth firmware, then a battery test without a person | You |
| 5 | First supervised recording, eye control off | Supervisor, informed adult volunteer |
| 6 | Work on MT-01, MT-03, MT-04 and MT-09 with that real data | Development |

## Safety

The manufacturer has not documented that the electrodes are isolated from USB. Never connect electrodes to a person while USB or a charger is connected. Battery operation alone does not prove safety either. NeuroBridge is a research prototype, not a medical device, and nobody may rely on it to call for help.

## Changes and backup

- New: this folder only. No source, test, package, setting or older document was changed.
- Backup before testing: `backup/2026-12-27_113115-before-master-testing`, 203 files with SHA-256 checksums.
- No electrodes, no person, no flashing, no Git operation.

## Reports

[Plan](MASTER_TEST_PLAN.md) · [Execution](TEST_EXECUTION_REPORT.md) · [Hardware](HARDWARE_VALIDATION_REPORT.md) · [Signal processing](SIGNAL_PROCESSING_VALIDATION_REPORT.md) · [Gestures](GESTURE_RECOGNITION_VALIDATION_REPORT.md) · [Communication](COMMUNICATION_WORKFLOW_REPORT.md) · [Accessibility](ACCESSIBILITY_VALIDATION_REPORT.md) · [Defects](DEFECT_REGISTER.md)

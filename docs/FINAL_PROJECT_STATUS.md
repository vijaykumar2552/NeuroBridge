# Final project status

2026-12-25, hardware rows updated 2026-12-27, tests 2027-01-02. Start here if you take over NeuroBridge.

NeuroBridge is a browser application for communicating with eye movements: reading aloud, writing, and asking for help. It is a **research prototype, not a medical device**.

**In one sentence:** the software is finished and tested with generated signals; a real board has sent raw data by USB, but no real eye signal and no user has been involved yet.

![Dashboard, Read, Write and Help](ui/premium-overview.jpg)

## Completion matrix

VERIFIED means that evidence exists for everything the row names. PARTIALLY VERIFIED names what is missing.

| Area | Status | Evidence, and what is missing |
|---|---|---|
| Application implementation | VERIFIED | Types, build, all tests; installs and starts in an empty folder |
| READ mode | PARTIALLY VERIFIED | Browser tests by mouse and simulated eyes. Missing: a person hearing the voice |
| WRITE mode | PARTIALLY VERIFIED | Browser tests by mouse, switch keys and simulated eyes. Missing: the same |
| HELP mode | PARTIALLY VERIFIED | Two-step confirmation, cancel and time-out tested. Missing: the same |
| Signal processing | PARTIALLY VERIFIED | Unit tests and a repeatable benchmark on generated signals. Missing: real signals |
| Calibration | PARTIALLY VERIFIED | Works on the simulator and an artificial board. Missing: a real person |
| Accessibility | PARTIALLY VERIFIED | Automatic checks and keyboard tests. Missing: real screen reader, real phones, users |
| Automated tests | VERIFIED | {{TESTCOUNT}} Browser tests depend on real time, see [known issues](FINAL_KNOWN_ISSUES.md) |
| Manual tests of recording and download | PARTIALLY VERIFIED | The owner reports 12 of 12 passed, with simulated signals. For the last one it is not confirmed that the cancelled download left no file |
| Windows USB detection | VERIFIED | The board appeared and could be chosen |
| Firmware identification | PARTIALLY VERIFIED | It answers `NPG-LITE-6CH`. Its version is not reported |
| Physical USB communication | VERIFIED | 2026-12-27: six channels, 41,220 samples in 83 seconds, none lost or malformed. 2026-12-25: data for 136 seconds, after three failed attempts |
| Raw data validation | PARTIALLY VERIFIED | The form of the data is right. With an artificial board, NeuroBridge and Chords hold the same values, and the same recording gives [the same picture in both](validation/EOG_GRAPH_ACCURACY_REPORT.md). Missing: [the same with the real board](hardware/REAL_NPG_LITE_USB_VALIDATION.md), and a known input signal |
| Physical Bluetooth communication | NOT TESTED | Needs other firmware |
| Real EOG validation | BLOCKED | Electrical safety with electrodes is not confirmed |
| Human usability validation | BLOCKED | Needs real EOG first, and informed participants |
| Clinical validation | NOT APPLICABLE | Not claimed and not intended |

## How it works

```
simulator ─┐
recording ─┼─> check ─> filter ─> recognise ─> command gate ─> Read, Write, Help ─> speech
NPG Lite ──┘
```

There is no server. The command gate is the last safety check: uncertain movements, poor signal, recordings, and a board without its own calibration cannot control anything. More: [architecture](40_HOUR/ARCHITECTURE.md), [developer guide](DEVELOPER_GUIDE.md).

## Main features

- **Read** texts aloud; **Write** with a scanning keyboard and word suggestions; **Help** with spoken requests
- Simulator, signal monitor, visualizers for waveforms and frequencies, processing lab, recording and replay
- Calibration, and settings for timing, display and speech
- NPG Lite by USB, tested with a real board without electrodes, or by Bluetooth, tested with artificial data only
- A [phrase library, a place for recordings and one for recognition](UI_PRODUCT_TRANSFORMATION_REPORT.md), with a navigation in seven groups and a search
- [EOG Control Centre and Session Analytics](UI_NEXT_GENERATION_REPORT.md): signal, movements, confidence and quality on one time axis, and a quality report for every recording
- Every signal picture names its source by itself: simulated, replay or live ([motion and signal pictures](UI_MOTION_UPGRADE_REPORT.md))
- [Hardware Centre](HARDWARE_INTELLIGENCE_CENTRE_REPORT.md): what is known about the board, a check of the connection in eight steps, and checks of the signal

## Ready for what?

| Use | Ready? |
|---|---|
| Software demonstration with the simulator | **Yes** |
| Raw data by USB, nobody connected | **Yes** |
| Demonstration of eye control with the board | **No** |
| Use with electrodes on a person | **No** |

## Other documents

[Safety and limits](FINAL_SAFETY_AND_LIMITATIONS.md) · [User guide](FINAL_USER_GUIDE.md) · [Demo guide](FINAL_DEMO_GUIDE.md) · [Known issues](FINAL_KNOWN_ISSUES.md)

## Future development, in this order

1. A longer USB test, with a recording and a pulled cable.
2. Bluetooth on battery, still without a person.
3. First supervised eye signals, only after written confirmation of electrical safety, and after the conditions in the [validation plan](hardware/NPG_LITE_PHYSICAL_VALIDATION_PLAN.md) are met. The [EOG validation plan](hardware/FINAL_REAL_EOG_VALIDATION_PLAN.md) describes the sessions.
4. Improve recognition with that real data, above all natural blinks during drift.
5. Screen-reader test, then a planned study with users.

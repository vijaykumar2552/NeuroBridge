# Test report

2026-12-25, Windows 11, Node 24.22.1, Chrome. Summary: [final test report](../FINAL_TEST_REPORT.md).

| Check | Command | Result |
|---|---|---|
| Types, strict | `npm run lint` | passed |
| Unit and integration | `npm test` | **111 of 111** |
| Build | `npm run build` | passed |
| Browser | `npm run e2e` | **67 of 67**, about 90 seconds; two halves with `--part=1/2` and `--part=2/2` |
| Benchmark | `npm run bench` | see [ALGORITHM_BENCHMARKS](../research/ALGORITHM_BENCHMARKS.md) |

All checks were repeated after the interface redesign and after the [Advanced Settings](../ADVANCED_CONTROL_CENTER_REPORT.md) were added. The dependency cleanup before it was checked in addition:

| Check | Result |
|---|---|
| `npm install` without `--legacy-peer-deps` | passed, lockfile unchanged |
| `npm ci` in an empty folder with an empty cache, then types, unit tests, build | passed |
| Development server in that folder | starts and serves the app |
| `npm audit`, `npm audit signatures` | no findings |

## What the browser tests cover

Touch and phones: see the [mobile report](../MOBILE_MISSION_FINAL_REPORT.md).

- Write and speak a message with blinks only; writing by mouse; writing with a switch key; scanning selects what was highlighted when the blink began.
- Dashboard, Read and Help with eye movements only, including confirm and cancel.
- Calibration on the simulator.
- Recording, replay, export and import.
- An artificial Bluetooth device: live label, own calibration, lost connection.
- Reading aloud, and stopping when speech fails; no history entry when speech is off.
- An artificial USB board: a running recording is kept when the cable is pulled.
- Damaged and unavailable storage; settings; deleting all data.
- Closing dialogs at once while a copy fades out; Help says "spoken" only after the browser reports the end.
- Keyboard use, phone menu, reduced motion, theme at start.
- Layout and accessibility in four themes.
- Advanced Settings: failed, interrupted and restored connections, a browser without device support, diagnostics, timing, gestures, calibration files, display choices, communication, recordings, and the layout of all ten sections.
- Load on the busiest screen.

Every browser test also fails on console errors and on requests to other servers.

## Performance, one run on the test computer

| | Before | Now |
|---|---|---|
| Main script | 526.57 kB (142.70 compressed) | 373.34 kB (120.27 compressed); larger screens load when opened |
| CSS | 60.03 kB | 43.71 kB |
| First paint, local | not measured | 136 ms |
| Main thread, Signal Monitor with all lines | not measured | 6.6 % busy, no long tasks |
| Memory | not measured | 3.8 MB, up 0.8 MB in 10 seconds |

Memory over hours was not measured.

These figures are from before the interface redesign. Its effect is measured in [UI_MOTION_DESIGN_REPORT](../UI_MOTION_DESIGN_REPORT.md).

## Changes to existing tests

The original suite had 41 tests. These were changed on purpose:

- The simulator test now expects that the generator does **not** filter its own signal.
- Tests of removed code were dropped: simulator-based quality, placeholder calibration, signal descriptions, the old device layer. Device, recording and quality have new tests.
- The noisy calibration example uses 60 µV instead of 26 µV, because the real filter removes most of the smaller noise.
- Storage tests expect that invented demo sessions are gone, and cover the new entries.

## Defects found while testing, all fixed

1. The app-wide handler swallowed movements on the dashboard after first loading.
2. A battery level arriving while connecting was lost.
3. The dashboard chart and the text started in the wrong theme colours.
4. The first selection shortly after loading was ignored.
5. The lab showed device counts as microvolts after import, and never displayed its import warnings.
6. Contrast, target size and overflow problems in the lab; a missing page icon.

## Not tested

Real NPG Lite hardware, real eye signals, audible speech (the tests replace the browser's speech function), screen readers, Edge, Firefox, Safari, real phones (only Chrome at phone size), and sessions lasting hours.

# Final report

2026-12-24. "40-hour" is the name and planning budget of the assignment, not a record of time spent.

## 1. Executive summary

NeuroBridge looked complete, but its central promise was missing: no eye signal ever controlled it. Buttons triggered the actions and drew a matching pulse. It now has one signal engine that measures, recognises and checks a movement before the app reacts. Read, Write and Help can be used from start to finish with four eye movements in the simulator.

It is ready for demonstrations and development. It is **not** ready for use with a person: the NPG Lite connection has never met a real board, and recognition is known only from generated signals.

## 2. Original project

A well-designed interface with 41 passing tests, a real offline filter lab, and good scanning logic. Main problems: control was staged, quality came from simulator settings, recordings held no signal, the history contained invented sessions, and the device screen described software that did not exist. Details: [BASELINE_REPORT](BASELINE_REPORT.md).

## 3. Architecture

One engine for all screens, separate stages, raw data untouched, and a command gate as the last check. See [ARCHITECTURE](ARCHITECTURE.md).

## 4. Repositories studied

All ten named projects (Chords-Python, NeuroKit2, EOGERT, Blink-Data-Analysis, Oculy, OptiKey, AsTeRICS AAC, AsTeRICS, Iris, OpenBCI), plus Chords-Web and the two firmware projects needed for the protocol. OptiKey, AsTeRICS and OpenBCI were read in overview only. See the [audit](../open_source/OPEN_SOURCE_REPOSITORY_AUDIT.md).

## 5. Components reused

Two open font families. **No source code was copied.** Protocol facts, one detection idea for comparison, and interaction principles were used.

## 6. Repositories rejected and why

Python or MATLAB tools cannot run live in a browser; dwell methods need a gaze position; other hardware protocols do not apply. See [REUSE_DECISIONS](../open_source/REUSE_DECISIONS.md).

## 7. Licence findings

OptiKey and both firmware projects are GPL-3.0, AsTeRICS AAC is AGPL-3.0: not copied. Chords-Web and Oculy have no licence: not cleared. No installed package is GPL or AGPL. NeuroBridge itself has no licence yet.

## 8. Attributions

[OPEN_SOURCE_ATTRIBUTIONS](../open_source/OPEN_SOURCE_ATTRIBUTIONS.md). Licence texts are part of every build.

## 9. Interface and motion

Shared components and colours, light, dark and high contrast, layouts from phone to desktop, larger text, and reduced motion that also slows the chart.

## 10. Signal processing

Causal notch and low-pass filters, validation, gap handling, and quality measured from the samples.

## 11. Calibration

Six steps measured from the running signal, with limits, quality and conditions stored. The app reports when conditions no longer fit, and simulator calibrations never apply to a device.

## 12. Recognition

Results on generated signals, 120 movements each:

| Signal | Correct | Wrong | Missed | Unintended commands |
|---|---|---|---|---|
| Stable | 120 | 0 | 0 | 0 |
| Strong drift | 91 | 7 | 22 | 0 |
| Artifacts | 92 | 0 | 28 | 0 |

With natural blinks added, unintended commands appear: 2 in 10 minutes on a stable signal, 12 with strong drift. **These are not results from people.** See [ALGORITHM_BENCHMARKS](../research/ALGORITHM_BENCHMARKS.md).

## 13. Read, Write and Help

Hands-free use in all three; selection counts from the start of the blink; suggestions and undo can be scanned; Fast scan needs 2.7 steps per letter instead of 4.9; drafts are kept; confirmation before speaking.

## 14. NPG Lite

Bluetooth and USB are written from the official firmware source and tested with artificial data. **Not tested with a board.**

## 15. Privacy and security

No outside requests, no known vulnerable package, exports protected against formulas. Stored messages are not encrypted. See [audit](../security/PRIVACY_SECURITY_AUDIT.md).

## 16. Accessibility

No automatic findings in 160 combinations of screen, width and theme. No screen-reader or user test. See [audit](../accessibility/ACCESSIBILITY_AUDIT.md).

## 17. Performance

First paint 136 ms locally; 6.6 % main-thread load on the busiest screen; main script 29 % smaller. Long sessions were not measured.

## 18. Automated tests

74 of 74 unit tests and 21 of 21 browser tests passed at the end of this mission. The later [interface redesign](../UI_MOTION_DESIGN_REPORT.md) added two browser tests, and the [Advanced Settings](../ADVANCED_CONTROL_CENTER_REPORT.md) 15 unit and 16 browser tests; all 89 and 39 pass. See [TEST_REPORT](../testing/TEST_REPORT.md).

## 19. Build

Strict type check and production build pass.

### Dependency cleanup, 2026-12-24

Approved by the project owner. Checked first: no source file, script or configuration used the five packages, and no other package needed them.

| | Before | After |
|---|---|---|
| Removed | | `@google/genai`, `express`, `dotenv`, `@types/express`, `autoprefixer` |
| `esbuild` | 0.25.12 | 0.28.2 (Vite 8.4.5 asks for `^0.27.0 \|\| ^0.28.0`) |
| Installed packages | 183 | 53 |
| `npm install` | failed (ERESOLVE) | works without `--legacy-peer-deps` |
| Lockfile | none | `package-lock.json`, with hashes |

Every other package kept its version. A clean install with an empty cache, type check, build and unit tests also passed in a separate empty folder. The application code in the build did not change.

## 20. Files

See [IMPLEMENTATION_REPORT](IMPLEMENTATION_REPORT.md).

## 21. Remaining issues

1. False and missed commands with drifting signals.
2. No version control and no project licence.
3. English only.
4. Leftovers of the original template: `metadata.json`, `.env.example`, `.aistudio/`.

## 22. Hardware work required

The [physical test plan](../hardware/NPG_LITE_PHYSICAL_TEST_PLAN.md), first with nobody connected.

## 23. Research work required

Real recordings from consenting participants, false commands per hour, how long calibration lasts, comfort and fatigue, and only then a decision about machine learning.

## 24. Commands for Windows PowerShell

```powershell
cd "$env:USERPROFILE\Downloads\neurobridge-*"
npm.cmd ci
npm.cmd run dev        # then open http://localhost:3000

npm.cmd run lint
npm.cmd test
npm.cmd run build
npm.cmd run e2e
npm.cmd run bench
```

## 25. Release decision

**Released for simulator demonstrations and development. Not released for use with electrodes, everyday communication or medical purposes.** Reasons: [RELEASE_READINESS](../release/RELEASE_READINESS.md).

## Mission status

| # | Mission | Status | Evidence or gap |
|---|---|---|---|
| 1 | Repository audit | COMPLETED | BASELINE_REPORT, ARCHITECTURE |
| 2 | Functionality audit | COMPLETED | feature matrix in BASELINE_REPORT |
| 3 | Architecture and data flow | COMPLETED | ARCHITECTURE |
| 4 | Baseline verification | COMPLETED | BASELINE_REPORT |
| 5 | Repository investigation | PARTIALLY COMPLETED | OptiKey, AsTeRICS and OpenBCI in overview only |
| 6 | Algorithm comparison | COMPLETED | ALGORITHM_COMPARISON |
| 7 | Integration decisions | COMPLETED | REUSE_DECISIONS |
| 8 | Licence records | COMPLETED | register, attributions, licence texts in the build |
| 9 | Design system | COMPLETED | `src/index.css`, `ui.tsx` |
| 10 | Motion | COMPLETED | browser test for reduced motion |
| 11 | Dashboard | COMPLETED | browser test |
| 12 | Consistency | COMPLETED | page audit; the lab keeps its denser layout |
| 13 | Signal model | COMPLETED | `types.ts`, `validation.ts`, unit tests |
| 14 | Simulator | COMPLETED | `scenarios.ts`, seeded unit tests |
| 15 | Acquisition abstraction | COMPLETED | `engine.ts`, unit tests |
| 16 | Filters and pipeline | COMPLETED | unit tests |
| 17 | Quality and artifacts | COMPLETED | `quality.ts`, unit tests; limits not checked on real signals |
| 18 | Features and events | COMPLETED | recogniser and unit tests |
| 19 | Lab and monitor | COMPLETED | recordings, replay, import test |
| 20 | Benchmark | COMPLETED | `npm run bench`, stored results |
| 21 | Calibration engine | COMPLETED | unit and browser tests, simulator only |
| 22 | Calibration profiles | COMPLETED | compatibility tests |
| 23 | Recognition | COMPLETED | benchmark; synthetic only |
| 24 | False-trigger protection | COMPLETED | command gate tests; remaining false commands reported |
| 25 | Recognition evaluation | COMPLETED | ALGORITHM_BENCHMARKS |
| 26 | READ | COMPLETED | browser tests |
| 27 | WRITE | COMPLETED | browser tests |
| 28 | Scanning | COMPLETED | unit and browser tests |
| 29 | Predictive text | COMPLETED | unit tests; English only |
| 30 | HELP | COMPLETED | browser test |
| 31 | Workflow integration | COMPLETED | draft and history tests |
| 32 | Hardware research | COMPLETED | NPG_LITE_INTEGRATION; gain not found |
| 33 | NPG Lite adapter | PARTIALLY COMPLETED | works with an artificial device; no board available |
| 34 | Parser and diagnostics | PARTIALLY COMPLETED | tested with artificial bytes; no board available |
| 35 | Hardware test plan | COMPLETED | plan written, no test carried out |
| 36 | Privacy and security | COMPLETED | own review, audit document |
| 37 | Accessibility audit | PARTIALLY COMPLETED | no screen-reader test |
| 38 | Responsive | PARTIALLY COMPLETED | Chrome at four widths; no real phone or tablet |
| 39 | Performance | PARTIALLY COMPLETED | short runs; no long session |
| 40 | Error recovery | COMPLETED | tests for gaps, storage, speech, invalid files, lost device |
| 41 | Unit tests | COMPLETED | 74 of 74 |
| 42 | Integration tests | COMPLETED | engine tests from source to command |
| 43 | Browser tests | COMPLETED | 21 of 21, Chrome only |
| 44 | Regression tests | COMPLETED | original tests kept, changes listed in TEST_REPORT |
| 45 | Build, types, lint | COMPLETED | all pass; "lint" is the type check, there is no style linter |
| 46 | Defect remediation | COMPLETED | list in TEST_REPORT |
| 47 | Evidence register | COMPLETED | RESEARCH_EVIDENCE_REGISTER |
| 48 | Algorithm documentation | COMPLETED | ALGORITHM_COMPARISON |
| 49 | Compliance documentation | COMPLETED | docs/open_source |
| 50 | Developer documentation | COMPLETED | DEVELOPER_GUIDE |
| 51 | User documentation | COMPLETED | USER_GUIDE |
| 52 | Release audit | COMPLETED | RELEASE_READINESS |
| 53 | Final report | COMPLETED | this document |

No mission is blocked or not started. Work that needs a board, participants or a screen reader is listed as open, not as done.

# Mobile and touch: final report

2026-12-24. **All planned work is done and passes in Chrome. Real phones, screen readers and other browsers were not tested.**

| Check | Result |
|---|---|
| Types | Pass |
| Unit tests | 89 of 89 |
| Browser tests | 60 of 60: the 39 existing, unchanged, and 21 new |
| Production build | Pass |
| Controls below 44 px on phones and tablets | 0, before 243 to 525 depending on size |

## Reports

[Audit](MOBILE_ACCESSIBILITY_AUDIT.md) · [Layout](MOBILE_RESPONSIVE_DESIGN_REPORT.md) · [Touch](TOUCH_INTERACTION_REPORT.md) · [Accessibility](ACCESSIBILITY_IMPLEMENTATION_REPORT.md) · [Performance](PERFORMANCE_OPTIMIZATION_REPORT.md) · [Visual check](MOBILE_VISUAL_QA_REPORT.md)

## New browser tests

- 13: every screen and section, one test for each window size
- Largest text and controls on the smallest phone
- Bottom navigation and Back
- Highlight in sight while scanning, in Write and Help
- Size and distance of keys, same scanning steps
- Question in Write, double tap, asking before deletion
- Help on small and sideways phones
- Folding groups keep values
- Tap on charts

While they were written, some new tests failed. They showed real faults, which were corrected in the app: keys of 42 px and a wide Lab page with the largest text, and cut-off titles. Other failures were mistakes in the new tests. No existing test was changed.

## Files

18 source files: App.tsx, index.css, motion.ts; in components: EogWaveformCanvas, HelpModeView, LabWaveformCanvas, NpgLitePanel, Sidebar, SignalBar, SignalLabView, SignalMonitorView, Toaster, ui, WriteModeView; in components/advanced: AdvancedView, GestureSection, TimingSection, parts.

Scripts: `e2e.ts` changed, `touch-audit.js` new. `--part=1/2` runs half of the browser tests, so two halves can run side by side.

Unchanged, compared file by file: signal engine, device connection, storage, recordings, calibration, hooks, `package.json` and the lockfile.

## Limits

- Phones were simulated by Chrome on Windows.
- `npm run dev` serves only the computer it runs on. A phone cannot open it without a change.
- Bluetooth from a phone was not tried. No real NPG Lite board and no real eye signal was used.
- Audible speech was not checked by ear.
- Signal Monitor and Processing Lab remain long on phones.

## Needs a person

Real phones and tablets, a screen reader, people who would use it, and the [physical test plan](hardware/) for the board.

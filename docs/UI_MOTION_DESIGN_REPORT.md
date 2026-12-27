# Interface and motion redesign

2026-12-24. For developers and reviewers of NeuroBridge.

## 1. Summary

All ten screens now share one design: navy surfaces, teal for what is active or selected, fine borders, and amber or red only for warnings and urgent requests. The Signal Monitor reads like a measuring instrument. Motion shows what changed and never delays an action.

The signal engine, recogniser, thresholds, gesture meanings, calibration, recording format, stored data, packages and lockfile are unchanged.

**Three behaviours changed:**

1. **Dark is the default theme for new users.** Saved choices are kept. A browser with no saved settings, or after "Delete all my data", starts dark.
2. **Speech is reported only as far as the browser confirms it.** Help shows "Waiting for the voice to start", "Speaking now", and "Spoken at" only after the browser reports the end. Before, it said "Spoken" when speech was requested. History now says "sent to the voice".
3. **On narrow windows the menu is a real dialog.** Focus stays inside, and Escape closes it.

## 2. Screens changed

| Screen | Main changes | Before and after |
|---|---|---|
| Dashboard | Read, Write and Help show where you left off; one status strip for source, quality, calibration and eye control; signal and recent activity | [picture](ui/dashboard.jpg) |
| Read | Larger text area, grouped controls, progress, confirmed playback status | [picture](ui/read.jpg) |
| Write | Clearer keys, separate action keys, row frame and filled key while scanning, status beside the message buttons | [picture](ui/write.jpg) |
| Help | Urgent requests stand apart; confirmation shows the exact sentence | [picture](ui/help.jpg) |
| Calibration | Six-step progress, step list with measured values, repeat for each step, result summary | [picture](ui/calibration.jpg) |
| Signal Monitor | Grid, µV and time axes, named limits, shaded movements with markers, source and sample rate on the chart, replay bar | [picture](ui/signal-monitor.jpg) |
| Processing Lab | Same header, buttons, lists and sliders as the other screens | [picture](ui/processing-lab.jpg) |
| Device | Active source with replay pause and progress, grouped connection steps | [picture](ui/device.jpg) |
| Session History | Entries by day, filters and search, expandable details, link to recordings | [picture](ui/session-history.jpg) |
| Settings | Six groups, switches, sliders and theme choice | [picture](ui/settings.jpg) |

Also: [light theme](ui/light-theme.jpg), [phone](ui/phone.jpg), and [scanning, confirmation, calibration result and replay](ui/states.jpg). In each pair, "before" is on the left.

## 3. Components

- **Redesigned:** page header, card, buttons, tabs, switch, slider, list box, notice, source and quality badges, dialog, empty state, navigation, signal bar, waveform chart.
- **New:** eye symbols for the four movements, short confirmations ("toasts"), replay progress, loading placeholder, tooltips.
- Colours, spacing, shadows and timings are defined once in `src/index.css` for dark, light and both high-contrast themes. Fonts are unchanged.

## 4. Motion

| Where | What moves | What it tells |
|---|---|---|
| Changing screens | Content rises briefly, top to bottom | A new screen, and its reading order |
| Navigation and tabs | The marker glides to the new item | What is selected now |
| Buttons and mode cards | Small lift or press | It can be pressed, and it was |
| Dialogs, phone menu | Short fade in and out | Opened or closed |
| Scanning | The frame moves to the next row or key | What a blink would choose |
| Recognised movement | The eye symbol repeats it once | What was recognised |
| Lists, switches, notices, toasts | Short fade or slide | State changed |

- Everything uses CSS; no animation package was added. The signal itself is the only thing that moves all the time.
- Scanning follows its own timer. The animation only shows the result and has no influence on it.
- A closed dialog is gone at once. What fades out is a copy that cannot be clicked, focused or read aloud.
- Reduced motion, from Windows or from Settings, stops all of this and slows the chart to about two updates per second.

## 5. Accessibility

- The automatic page audit (contrast, names, target size of at least 24 px, headings, overflow) found no problems in 160 combinations of screen, width and theme.
- Source, quality, scanning and recognised or ignored movements also have words, symbols or line styles, never only colour.
- Focus returns to the request after its confirmation closes. New results are announced through live regions.
- Help keeps both steps: choose, then confirm. Cancel has the focus first.

## 6. Smaller screens

- Checked at 1440, 1024, 768 and 390 px; the dashboard also at 1920 px. No sideways scrolling.
- On phones the menu becomes a drawer, suggestions and action keys use three columns, and the simulate buttons are stacked with their symbol.

## 7. Defects found and fixed during the redesign

1. The phone menu closed and reopened whenever the app updated, showing two overlapping copies.
2. The phone menu could not be tapped while it slid in. An existing test found this; the animation was changed, not the test.
3. Titles on Help cards were at different heights in one row.

The first two came from this redesign and never reached an earlier version.

## 8. Test results

| Check | Result |
|---|---|
| `npm.cmd run lint` | passed |
| `npm.cmd test` | 74 of 74 |
| `npm.cmd run e2e` | 23 of 23 |

The 21 earlier browser tests pass. Two were added (closing dialogs; honest speech status), and the phone menu test now also checks that the menu stays open. No check was removed or loosened. Every browser test also fails on console errors and on requests to other servers.

Screenshots were looked at for every screen, in dark at 1440 px and on phone, and for selected screens in light, high contrast and tablet size.

## 9. Build and performance

`npm.cmd run build` passed.

| | Before | After |
|---|---|---|
| Main script, compressed | 120.27 kB | 124.96 kB |
| CSS, compressed | 9.32 kB | 11.71 kB |
| Main thread busy, Signal Monitor with all lines | 7.4 and 7.8 % | 8.6 and 9.0 % |
| First paint | 448 and 456 ms | 464 and 480 ms |
| Long tasks | 0 | 0 |

Two runs of each version, one after the other on the same computer. The redesign costs a little more work for the chart.

## 10. Remaining issues

- Not tested: screen readers, people who would use it, real phones, Edge, Firefox, Safari, audible speech, and a real NPG Lite board.
- On a 390 px phone, letter keys are about 28 px wide. That passes the 24 px check but is small for touch.
- On phones the signal bar takes about a quarter of the screen height.
- The Processing Lab is still dense and meant for researchers.
- The new look of drop-down lists needs a recent Chrome or Edge. Other browsers are expected to show their own list.

## 11. Files changed

- **New:** `src/motion.ts`; `EyeGlyph.tsx`, `ReplayProgress.tsx`, `Toaster.tsx` in `src/components`; this report and `docs/ui`.
- **Changed in `src/components`:** `CalibrationView`, `DashboardView`, `DeviceView`, `EogWaveformCanvas`, `HelpModeView`, `ReadModeView`, `SessionHistoryView`, `SettingsView`, `Sidebar`, `SignalBar`, `SignalLabView`, `SignalMonitorView`, `WriteModeView`, `ui`.
- **Changed elsewhere:** `src/App.tsx`, `src/index.css`, `src/hooks/useSpeech.ts`, `src/utils/storage.ts` (default theme only), `index.html` (starts dark), `scripts/e2e.ts`.
- **Documents updated:** user guide, developer guide, test report, accessibility audit, release readiness, final report.

## 12. Run it

```powershell
cd "$env:USERPROFILE\Downloads\neurobridge-*"
npm.cmd ci
npm.cmd run dev
```

Open http://localhost:3000.

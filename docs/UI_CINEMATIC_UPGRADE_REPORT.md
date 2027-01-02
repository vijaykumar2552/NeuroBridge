# Cinematic 3D interface

2026-12-30. This report follows the [premium redesign](UI_PREMIUM_REDESIGN_REPORT.md). The new [Signal Visualizer and FFT Visualizer](SIGNAL_VISUALIZER_REPORT.md) have their own report.

![Dashboard, monitor in 3D, Processing Lab, Write](ui/cinematic-overview.jpg)

All pictures show the simulator. The brain is an illustration and not a view of brain activity. The app says so beside it.

## 1. What is new

| Screen | Added |
|---|---|
| Dashboard | A 3D brain with nerve paths, light points, particles and two floating panels. Its light and the panels follow the real samples of the source. It turns a little with the mouse and can be stopped |
| Signal Monitor | The two channels as ribbons in depth, a map of one channel against the other, glowing lines, zoom and movement through a frozen picture |
| Processing Lab | The seven steps in their real order, each with a small picture of its real output |
| Write | A frame that glides to the scanned row or key, a ring and a line for the time left, and a key that flies to the message when chosen |
| Read | A sound wave that appears only after the browser has reported that speech began. It does not follow the sound, because the browser does not give it |
| Help | A ring for the time limit, if one is set, beside "Not spoken yet". The two steps are unchanged |
| Everywhere | Direction in page changes, light under the mouse on cards, glass over the 3D picture, panels that open and close smoothly |

Not built, because the app has nothing real to show for it: normalisation and feature extraction as steps of the Processing Lab.

## 2. When 3D stays away

A still drawing takes its place, and everything else works as before:

- with reduced motion or high contrast
- when **3D and light effects** in Settings is off
- without graphics acceleration, or when the browser takes the graphics memory away
- on a computer that is too slow. The picture first loses its glow, then draws half as often, then stops

The 3D code is loaded after the page and only when it is needed. It stops while it is out of sight.

## 3. Packages and licences

| Project | Licence | Decision |
|---|---|---|
| Three.js 0.188 | MIT | **Added**, with its type definitions. Includes the glow that is used |
| Motion 15 | MIT | Already there |
| React Three Fiber, Drei | MIT | Not added. Two scenes with one canvas each need less code without them |
| pmndrs postprocessing | See the register | Not added. It asks for an older Three.js |
| 3D models | – | None. The brain is calculated from formulas in `src/three/brain.ts` |

Notices are in `public/third-party-licenses.txt` and in the [licence register](open_source/THIRD_PARTY_LICENSE_REGISTER.md).

## 4. Tests

| Check | Before | After the 3D upgrade |
|---|---|---|
| Type check, build | passed | passed |
| Unit tests | 172 of 172 | 183 of 183 |
| Browser tests, Chrome | 102 of 102 | 108 of 109 |

The one failure was in the test itself: an artificial board ran on the clock of a busy page. It now counts its own samples. The [final run](SIGNAL_VISUALIZER_REPORT.md#9-tests) covers both upgrades.

Two real faults were found and corrected:

- Cards slid in by 30 pixels while scrolling, so a click near the edge of the screen could miss its button. They now move 8 pixels.
- The theme "System" sometimes did not follow the computer. This fault was older than the redesign.

## 5. Performance

Measured on the development laptop with an AMD Radeon 780M, 1440×900.

| Screen | Pictures per second | Main thread busy |
|---|---|---|
| Dashboard in 3D | 60 | 17–25 % |
| Dashboard, effects off | 60 | 9–10 % |
| Dashboard in 3D, phone size | 60 | 14–23 % |
| Dashboard in 3D, processor four times slower | 52–54 | not recorded |
| Signal Monitor, flat | 60 | 18–25 % |
| Signal Monitor, 3D | not recorded | about 14 % |

First paint took 224 to 370 ms, before the upgrade 248 ms. Memory was 8 to 16 MB, before 4.4 MB.

## 6. Limits

- Not tried on a real phone, on a weak real computer, or in browsers other than Chrome. The slow computer was simulated.
- The 3D ribbons are for an overview. Read values in the flat chart.
- No users have judged the new look.

## 7. Important files

| Area | Files |
|---|---|
| 3D | `src/three/*`, `src/components/NeuralStage.tsx`, `SignalRibbons.tsx`, `useStage.ts`, `effects.ts` |
| Signal | `ChannelScope.tsx`, `EogWaveformCanvas.tsx`, `SignalMonitorView.tsx`, `PipelineFlow.tsx`, `SignalLabView.tsx` |
| Communication | `ReadModeView.tsx`, `WriteModeView.tsx`, `HelpModeView.tsx` |
| Look and motion | `src/index.css`, `src/motion.ts`, `src/components/ui.tsx` |
| Tests | `src/three/brain.test.ts`, `scripts/e2e.ts` |

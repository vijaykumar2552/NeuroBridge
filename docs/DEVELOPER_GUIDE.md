# Developer guide

Read [ARCHITECTURE](40_HOUR/ARCHITECTURE.md) first.

## Setup on Windows

Open PowerShell in the project folder:

```powershell
npm.cmd ci
npm.cmd run dev
```

`npm.cmd` avoids the PowerShell rule that can block `npm`.

## Packages

- `npm.cmd ci` installs exactly what `package-lock.json` says. Use `npm.cmd install` only to change packages, and keep the changed lockfile.
- `esbuild` must stay in the range Vite asks for (Vite 8.4.5: `^0.27.0 || ^0.28.0`), or installation fails.
- npm 11 reports that the install script of `esbuild` was not run. This is harmless here: its program comes as a separate package, and all checks pass without the script.

## Folders

| Folder | Content |
|---|---|
| `src/navigation.ts` | Every entry of the navigation and the search, in its group |
| `src/engine` | Signal pipeline, without any interface |
| `src/device` | NPG Lite |
| `src/components` | Screens; shared parts in `ui.tsx` |
| `src/components/advanced` | Advanced Settings: list of sections in `sections.ts`, shared controls in `parts.tsx` |
| `src/components/control` | Parts of the EOG Control Centre, also used by Session Analytics and Calibration |
| `src/utils` | Classifier, simulator, scanning, storage, offline lab |
| `src/hooks` | Speech, scan history |
| `scripts` | Browser tests, page audit, benchmark |

## Before you hand over a change

```powershell
npm.cmd run lint
npm.cmd test
npm.cmd run build
npm.cmd run e2e
```

Run `npm run bench` after changes to filters, recogniser, gate or simulator, and compare with [the last results](research/ALGORITHM_BENCHMARKS.md). Do not tune on its seeds (7001 to 7005).

The browser tests start Chrome from its usual install folder and need no extra package. `npm run e2e -- "--shots=C:\some\folder"` also saves screenshots. `npm run e2e -- --part=1/2` runs every second test.

The browser tests depend on real time, so close other programs first. When the moment of a click matters, wait and click in one step inside the page, as `eyesAfter` in `scripts/e2e.ts` does. A failure is not harmless until it has been explained: look at the test and repeat it alone.

`npx.cmd tsx scripts/usb-validation/compare.ts --port=artificial --out=C:\some\folder` gives NeuroBridge and the public Chords page the same bytes and compares both. It needs the internet. With a real board: [USB validation](hardware/REAL_NPG_LITE_USB_VALIDATION.md#9-doing-the-real-test).

`npm.cmd run usb` shows how far a board gets on this computer: [USB diagnosis](hardware/USB_DETECTION_DIAGNOSIS.md#2-the-diagnosis-tool).

`scripts/usb-validation/dsp-dump.ts` and `dsp-check.py` repeat filters and spectra with SciPy. Without SciPy, `dsp-check-plain.py` needs only Python. Run them after changes in `src/dsp`.

After changes to the charts that run all the time, compare two production builds with `npx.cmd tsx scripts/usb-validation/monitor-load.ts --dist=OLD,NEW`. It measures them in turn: processor time, pictures per second, corners drawn, and the time from **Stop** to silence. `responsiveness.ts --dist=BUILD` measures the time from a sample to its picture. `long-session.ts --dist=BUILD --minutes=30` runs the Signal Monitor for half an hour and compares every sample of the chart with the engine. Close everything else and connect the charger: on battery the processor changes its speed by itself.

After changes to charts, recordings or file import, run `plotter-compare.ts`. It opens one recording in NeuroBridge and in the Chords CSV Plotter and measures both pictures. `performance.ts` measures speed and memory. Commands and limits: [test plan](validation/EOG_GRAPH_ACCURACY_TEST_PLAN.md).

The Hardware Centre asks Windows through a small part of the local server, `scripts/usb-validation/usbHelper.ts`. It exists only in `npm run dev` and `npm run preview`, answers only this computer and only pages of its own address, takes no input, and leaves out serial numbers. `NEUROBRIDGE_USB_HELPER=off` switches it off; the browser tests do this and bring an artificial Windows. How the parts are separated: [report](HARDWARE_INTELLIGENCE_CENTRE_REPORT.md#3-architecture).

## Rules

- Never overwrite raw samples. Never show data as LIVE unless it comes from a connected device.
- Draw signals with `trace` in `src/components/visualizer/trace.ts`. It keeps every peak and draws nothing across missing samples. Never limit values to the scale; mark them as outside.
- Ask for a sample rate that a file does not state. Never assume one, and never write a unit that the source did not give.
- A picture of a signal names its source by itself: put it into `.nb-scope` with `data-source`, and draw `groundWord()` behind the lines. Both are in `src/components/visualizer/canvasKit.ts` and `src/index.css`.
- What the screens say about movements and quality comes from `SessionInsight` in `src/engine/insight.ts`. It only listens to the engine and keeps a limited number of entries. Nothing in it may decide whether a movement is used.
- A moving highlight comes from `useScan`, and what became of a spoken sentence from `SpokenNotice`. Help and the phrases share both.
- Right, wrong and missed movements may be counted only where the source says what was meant, which is the simulator.
- Load a new screen with `screen()` from `src/components/screen.tsx` and give it a shape for the time before it is there. Give it an entry in `src/navigation.ts`, with words people may search for. An entry must lead to something that exists; what is only planned is named as planned on the screen it belongs to.
- The keys in `src/navigation.ts` are stored with favourites. Do not rename them.
- Screens react to `useGestureCommands`, never to simulate buttons.
- Return `false` from a handler for commands you do not use.
- Add new stored data to `STORAGE_KEYS` with a check on loading, so that deleting all data covers it.
- New settings go into `AppSettings`, with limits in `SETTING_RANGE` or `SETTING_CHOICES`, and with a name in `src/components/advanced/changed.ts`. The type check fails until it has one. Do not add a control that does nothing, and do not present a limit as safe without evidence.
- The width of a bar is `barLength(value)`, a length for CSS. `percent(value)` is a text for people: with its space the browser throws it away, and the bar looks full.
- Use the `--nb-*` colours in `src/index.css`. Charts stand on `--nb-plot`. The browser tests check contrast in all four themes.
- Animation needs a purpose and must stop with reduced motion. Use the `--nb-*` timings and the helpers in `src/motion.ts`. Never wait for an animation before acting, and keep controls clickable from its first frame.
- Use the shared parts in `ui.tsx`. `toast()` is only for things that have already happened.
- Say "spoken" only after the browser reports the end of speech.
- Use `var(--nb-target)` as the smallest height of a control: 44 px for touch and narrow windows. `scripts/touch-audit.js` checks it.
- In the Hardware Centre, say where a statement comes from. A detected chip is not a board, arriving data is not a signal, and no check may end in the word "good".
- No outside requests. The browser tests fail on any.
- Third-party code: follow [REUSE_DECISIONS](open_source/REUSE_DECISIONS.md).

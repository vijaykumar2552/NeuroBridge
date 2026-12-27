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
| `src/engine` | Signal pipeline, without any interface |
| `src/device` | NPG Lite |
| `src/components` | Screens; shared parts in `ui.tsx` |
| `src/components/advanced` | Advanced Settings: list of sections in `sections.ts`, shared controls in `parts.tsx` |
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

## Rules

- Never overwrite raw samples. Never show data as LIVE unless it comes from a connected device.
- Screens react to `useGestureCommands`, never to simulate buttons.
- Return `false` from a handler for commands you do not use.
- Add new stored data to `STORAGE_KEYS` with a check on loading, so that deleting all data covers it.
- New settings go into `AppSettings`, with limits in `SETTING_RANGE` or `SETTING_CHOICES`. Do not add a control that does nothing, and do not present a limit as safe without evidence.
- Use the `--nb-*` colours in `src/index.css`. The browser tests check contrast in all four themes.
- Animation needs a purpose and must stop with reduced motion. Use the `--nb-*` timings and the helpers in `src/motion.ts`. Never wait for an animation before acting, and keep controls clickable from its first frame.
- Use the shared parts in `ui.tsx`. `toast()` is only for things that have already happened.
- Say "spoken" only after the browser reports the end of speech.
- Use `var(--nb-target)` as the smallest height of a control: 44 px for touch and narrow windows. `scripts/touch-audit.js` checks it.
- No outside requests. The browser tests fail on any.
- Third-party code: follow [REUSE_DECISIONS](open_source/REUSE_DECISIONS.md).

# Implementation report

## What changed for the user

- Eye movements really control the app: a movement in the signal is recognised, checked, and then acts. Before, buttons acted and only drew a pulse.
- Read, Write and Help can be used completely with four movements.
- The source of the signal and the reason for every ignored movement are visible on every screen.
- The Write draft and undo survive leaving the screen; the draft also survives a reload.
- Recordings hold the signal and can be replayed, exported and imported.
- New: Fast scan keyboard, learned words, high contrast, reduced motion setting, confirmation rules.

## Behaviour that is different on purpose

| Before | Now |
|---|---|
| Invented demo sessions in the history | Removed, also from existing storage |
| "Hardware" screen with a bridge that did not exist | "Device" screen with direct Bluetooth and USB |
| Simulate buttons on single screens | One set in the top bar |
| Confirmation and pause options inside the calibration test area | General settings: "Ask before", "Pause after a selection" |
| Development server open to the network | This computer only |

## Files

**New**

- `src/engine/`: types, filters, validation, ringBuffer, quality, streamingRecognizer, calibration, commandGate, pipeline, scenarios, recording, engine, react, tests
- `src/device/`: npgLiteProtocol, npgLiteConnection, useNpgLite, tests
- `src/components/`: ui, SignalBar, DeviceView, ErrorBoundary
- `src/hooks/useScanHistory.ts`, `src/utils/appearance.ts`
- `scripts/`: browser, e2e, audit, bench
- `public/`: fonts with licences, favicon, third-party-licenses
- `docs/`, `backup/`

**Rewritten or changed**

- `src/App.tsx`, `src/main.tsx`, `src/types.ts`, `src/index.css`, `index.html`
- All existing screens, Sidebar and EogWaveformCanvas
- `src/hooks/useSpeech.ts`, `src/data/documents.ts`
- `src/utils/`: communications, storage, eogSimulator, gestureCalibration, eogSignalProcessing, and their tests
- `package.json` (name, scripts, and the [dependency cleanup](FINAL_40_HOUR_REPORT.md)), new `package-lock.json`, `tsconfig.json` (strict), `vite.config.ts` (path variable), `README.md`

**Moved to `backup/superseded/`:** the old device layer, its screen and test, and the old CSV recorder.

## Defects fixed

See [BASELINE_REPORT](BASELINE_REPORT.md) for those present at the start and [TEST_REPORT](../testing/TEST_REPORT.md) for those found on the way.

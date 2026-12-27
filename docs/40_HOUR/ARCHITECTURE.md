# Architecture

NeuroBridge is a browser application (React, TypeScript, Vite) without a server. One `EogEngine` owns the signal for the whole app; screens read from it and never create samples.

```
simulator ─┐
recording ─┼─> validation ─> filter ─> resting level ─> recogniser ─> command gate ─> open screen ─> speech, history
NPG Lite ──┘        │            │                          │
                 raw samples   quality measurement      event list
```

## Stages

| Stage | File | Job |
|---|---|---|
| Contracts | `src/engine/types.ts` | Types for sources, samples, quality |
| Sources | `src/engine/engine.ts`, `src/device/` | Simulator (250 per second), recording, live device, disconnected |
| Validation | `src/engine/validation.ts` | Rejects invalid values and times, reports gaps |
| Filter | `src/engine/filters.ts` | 50 or 60 Hz notch, 20 Hz low-pass, both causal |
| Quality | `src/engine/quality.ts` | Noise, hum, drift, unrest, loss, saturation, flat line, all measured |
| Recognition | `src/engine/streamingRecognizer.ts`, `src/utils/gestureCalibration.ts` | Finds and classifies movements |
| Calibration | `src/engine/calibration.ts` | Limits, and the conditions they were measured under |
| Command gate | `src/engine/commandGate.ts` | Last check before anything happens in the app |
| Recording | `src/engine/recording.ts` | Capture, CSV export and import |

`PipelineSample` keeps `rawH` and `rawV` exactly as received. Filtered values and the resting level are separate fields.

## Rules the code enforces

- A source is SIMULATED, RECORDED, LIVE or DISCONNECTED, and every screen shows which. Only the device connection can create LIVE.
- Recordings never control the app.
- A live source starts with eye control off and needs a calibration made with a live source.
- A device on a cable (`benchOnly`) can be watched and recorded, but neither calibrated nor used for eye control. Only `canControl` in `commandGate.ts` decides this; the engine and all screens ask it.
- A calibration that missed a movement, has exchanged directions or was too noisy is refused, also when it is already stored (`measurementProblems` in `gestureCalibration.ts`).
- A movement that arrives more than 1 s late does nothing. A device that sends nothing for 1.5 s is shown as "No data".
- "Simulate" buttons add a movement to the simulated signal. The command happens only if the recogniser finds it.
- An uncertain movement does nothing, and the reason is shown.

## Commands and screens

Screens register with `useGestureCommands`. The newest handler is asked first and may return `false` to pass a command on. The app-wide fallback (double blink returns to the dashboard) is always asked last.

A blink is recognised only after it ends, and a possible second blink must be waited for. Handlers therefore receive `ageMs`, the time since the movement began, including any delay of the data. Scanning uses it to select what was highlighted **then**, not what is highlighted now (`src/hooks/useScanHistory.ts`).

## State

| State | Lives in | Survives a restart |
|---|---|---|
| Settings, calibration, profiles, history, phrases, messages, learned words, draft, channel map | `src/App.tsx`, `src/utils/storage.ts` | yes, in `localStorage` |
| Up to five recordings | `src/hooks/useRecordings.ts`, `src/utils/recordingStore.ts` | yes, in IndexedDB. A running one is saved about once a second, started by arriving data and by the clock |
| Signal, events | engine | no |
| Texts opened in READ | `src/App.tsx` | no |

Everything read from storage is checked first; damaged entries fall back to safe values.

## Adding a device

Write a connection that reports samples, then call `engine.useLive({ label, unit, sampleRateHz, offset, rails })` and push frames into the function it returns. Add `benchOnly: true` if a cable connects it to the computer, and `lateMs` to frames that arrive late. `src/device/useNpgLite.ts` is the example.

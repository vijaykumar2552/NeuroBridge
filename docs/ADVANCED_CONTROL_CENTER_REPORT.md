# Advanced Settings: the control center

2026-12-24. For developers and reviewers of NeuroBridge.

## 1. Summary

**Advanced Settings** is a new screen with ten sections for device, diagnostics, timing, signal, gestures, calibration, communication, display, data and system information. Every control changes the real state of the app. Things that do not exist are marked as fixed, measured, for development, or not available, with the reason.

**No real NPG Lite board has been connected.** Connection, interruption and reconnection were tested with an artificial device inside the browser tests.

The filters, the recogniser, its thresholds, the gesture meanings, the calibration algorithm, the CSV recording format, the packages and the lockfile are unchanged.

## 2. What works

| Section | Content | Pictures |
|---|---|---|
| Device Connection | State, connection steps, cancel, reconnect, disconnect, errors, device information, last successful connection, channel choice | [connection](ui/advanced-connection.jpg) |
| Connection Diagnostics | Start, stop, clear, export. Samples received and missing, interruptions, time stamps, latest values, event history, connection log | [connection](ui/advanced-connection.jpg) |
| Timing & Scanning | Time per row and per key, pauses after eye commands and key selections, automatic start and stop of scanning, time to answer in Help, how long messages stay | [signal and timing](ui/advanced-signal-timing.jpg) |
| Signal Configuration | Simulator, recording or device; sample rate and unit; mains filter; what the chart shows | [signal and timing](ui/advanced-signal-timing.jpg) |
| Gesture Configuration | Meaning, detection limit, pause and confirmation of each movement; a test area that controls nothing | [gestures and calibration](ui/advanced-gestures-calibration.jpg) |
| Calibration Management | Profile in use, saved profiles, history, new calibration, reset, export, checked import | [gestures and calibration](ui/advanced-gestures-calibration.jpg) |
| Communication Settings | Voice, speed, pitch, volume, voice test, automatic reading, text size, keyboard, suggestions, Help requests | [communication and display](ui/advanced-communication-accessibility.jpg) |
| Accessibility & Display | Light, dark or system theme, contrast, text size, spacing, motion, button size, focus frame, scanning highlight, announcements | [communication and display](ui/advanced-communication-accessibility.jpg) |
| Recording & Data | Replay, CSV, JSON, delete after a question, where data is kept, stored amount | [data and system](ui/advanced-data-system.jpg) |
| System Information | Version, build, browser, system, abilities | [data and system](ui/advanced-data-system.jpg) |

More pictures: [saved, reset question, large buttons with strong highlight, light theme](ui/advanced-states.jpg) and [phone](ui/advanced-phone.jpg). The device in the pictures is the artificial one.

**Connection states.** Disconnected; Searching; Device found, connecting; Connected, no data yet; Receiving data; Connection interrupted; Reconnecting; Connection failed. Each one follows from an event of the browser or from arriving data.

**Settings and Advanced Settings share one store.** Settings keeps the everyday choices.

## 3. What is not supported, and why

| Requested | Shown as | Reason |
|---|---|---|
| List of nearby devices inside the app | The browser's own list | Browsers do not let a page search by itself |
| Firmware version | "Not reported by the board" | The protocol has no such message |
| Sample rate from the device | "Assumed": 500 Hz | The board does not report it |
| Double-blink window | Read only | Measured during calibration |
| Delay before a gesture is confirmed | Read only | Follows from the double-blink window; changing it would change recognition |
| Changing what a gesture does | "Fixed" | Every screen needs all four movements |
| Switching off one gesture | "Fixed" | Without a blink nothing can be chosen; without "left" nothing can be cancelled. Eye control switches all four |
| Switching off when idle | "Not available" | Someone who only has their eyes could not switch it on again |
| Filters other than the mains filter | "Fixed" | The recogniser was built for the 20 Hz low-pass |
| Free storage space | Only the stored amount | Browsers do not report it reliably |
| Version number | "No version number has been set" | `package.json` says 0.0.0 |

Sliders use the ranges that already existed. The three settings without an established range (scanning rounds, time to answer in Help, message duration) offer a few choices and are marked **Development**. None of these times has been tested with people.

## 4. Browser compatibility

| | Bluetooth | USB | Everything else |
|---|---|---|---|
| Chrome on Windows | Offered; tested with an artificial device only | Offered; tested with an artificial port outside the browser only | Tested |
| Edge on a computer | Expected, not tested | Expected, not tested | Not tested |
| Firefox, Safari | Not supported by this app | Not supported by this app | Not tested |

Both connections need `localhost` or HTTPS. Without them, the buttons are disabled and the rest keeps working. System Information separates "Reported", what the browser says it offers, from "Proven", what really worked since the page was opened.

## 5. Changed behaviour

1. **"Live" appears only after a connection exists.** Before, it already appeared while connecting.
2. **A failed connection leaves the signal source as it was.** Before, a failed first attempt switched to the simulator. After an interruption there is no signal until you reconnect or choose the simulator.
3. **Reconnect** is offered after an interruption. Eye control stays off until it is switched on again.
4. **Five recordings are kept.** Since 2026-12-27 a sixth does not start until you delete one. Before, it replaced the oldest.
5. **The chart choices of the Signal Monitor are saved.**
6. **New stored entry:** time, name and type of the last successful connection. "Delete all my data" removes it.

All new settings start with the previous behaviour. Saved settings are kept.

## 6. Safety decisions

- An unanswered Help question closes as "no". Nothing is spoken. The time limit is off by default.
- An imported calibration is checked, then stored without being used. Missing or impossible limits are refused.
- Simulator diagnostics say on screen and in the exported file that the values are generated. A change of source starts a new count.
- The voice test says "spoken" only after the browser reports the end.
- Resets and deletions ask first. Resetting the calibration keeps the saved profiles.

## 7. Tests

| Check | Result |
|---|---|
| Strict types | passed |
| Unit tests | 89 of 89: the 74 existing and 15 new |
| Chrome browser tests | 39 of 39: the 23 existing and 16 new |
| Build | passed |

| Requested test | Covered by |
|---|---|
| Disconnected and simulator state | connection and diagnostics tests |
| Discovery failure, connection failure | "nothing chosen, no adapter, failed connection" |
| Interruption | "interruption and reconnection", "a device that stops sending" |
| Unsupported browser | "a browser without device support" |
| Timing, save, reset | "timing is saved, used, limited and reset"; "an unanswered help question closes as no" |
| Gesture mapping | "gestures are shown, and a test controls nothing" |
| Calibration files | unit tests for each refusal, and one browser test |
| Accessibility preferences, reduced motion | "display choices work and stay" |
| Recording export | CSV and JSON in the browser, JSON contents in a unit test |
| Layout | all ten sections at four widths in four themes: contrast, names, target size, sideways scrolling |

No existing check was weakened. Two lists of the existing tests were extended by the new screen and the new stored entry.

Main thread on the busiest screen: 8.3 to 8.6 % in three runs, compared with 8.6 to 9.0 % before. The new screen adds about 19 kB compressed, loaded only when opened, and about 5 kB to the main script.

Pictures of all ten sections were looked at in dark at desktop and phone size, and selected ones in light, high contrast and tablet size.

## 8. Remaining issues

- Not tested: a real board, audible speech, screen readers, real phones, browsers other than Chrome.
- The mains frequency and the simulator settings are not kept after closing the page, as before.
- Timing and Communication are long pages on a phone.
- The new screen is operated by mouse, touch or keyboard, not by eye.

## 9. Files

New in `src/components/advanced/`: `AdvancedView`, `sections`, `parts` and one file for each section.

New elsewhere: `components/NpgLitePanel`, `RecordingsCard`, `HelpPhraseForm`; `hooks/useDiagnostics`; `utils/diagnostics`, `calibrationFiles`, `systemInfo`, `controlCenter.test`.

Changed: `App`, `types`, `index.css`; `components/` `DeviceView`, `EogWaveformCanvas`, `HelpModeView`, `ReadModeView`, `SettingsView`, `Sidebar`, `SignalMonitorView`, `Toaster`, `WriteModeView`, `ui`; `device/` `npgLiteConnection`, `useNpgLite`, `npgLite.test`; `engine/recording` (JSON export added); `hooks/useSpeech`; `utils/` `appearance`, `communications`, `storage`; `scripts/e2e`.

## 10. Run it

```powershell
cd "$env:USERPROFILE\Downloads\neurobridge-*"
npm.cmd ci
npm.cmd run dev
```

Stop a running development server with Ctrl+C before `npm.cmd ci`, because Windows does not let npm replace files in use. Then open http://localhost:3000 and choose **Advanced Settings** at the bottom of the menu.

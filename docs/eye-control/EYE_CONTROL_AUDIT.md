# Eye control: audit before the implementation

**Date:** 2027-01-02, 00:30
**Question:** what has to be added so that a person can operate the existing NeuroBridge application with eye movements alone?
**Method:** reading the source code, the contracts and the evidence. Nothing was changed for this audit.

## 1. Starting point

| | |
|---|---|
| Commit | `67548ffe0c0a94fe83bbec0a8c7accdef125c3e8` on `main` |
| Working tree | 205 changed or new entries from earlier work, nothing staged, no stash |
| Hardware | No NPG Lite board is connected. Last real USB data: 2026-12-25 (68,018 samples) and 2026-12-27 (41,220 samples), without electrodes |
| Real eye signals | None exist. Electrodes on a person stay blocked until the manufacturer confirms the exact setup in writing (D-025, D-027) |

## 2. What already works

| Part | State | Where |
|---|---|---|
| Finding out what the board is | The board names itself and its channel count (3 or 6). Nothing is assumed | `src/device/npgLiteProtocol.ts` |
| Sampling, order and time | Packet counters, missing and malformed packets, silence, disconnection and reconnection are counted and shown | `src/device/`, `src/engine/validation.ts` |
| Signal processing | One pipeline for every source: check, filter, resting level, quality, recognition. Chart and recognition use the same samples | `src/engine/pipeline.ts` |
| Recognition | Left, right, blink, double blink, and “no clear movement”, with personal limits and a confidence value | `src/engine/streamingRecognizer.ts` |
| Protection against wrong commands | One gate with eleven checks: unclear movement, recording, no source, bench connection, switched off, calibration from another source, calibration that no longer fits, late data, poor signal, reduced signal, too soon after the last command | `src/engine/commandGate.ts` |
| Personal calibration | Six measured steps. Measurements that cannot be used are refused and explained. Profiles are bound to channels, filters, unit and sampling rate | `src/components/CalibrationView.tsx` |
| Operation by eye | Dashboard (Read, Write, Help), Read, Quick Needs, the Write keyboard, Help, and the question “Say this?” | the screens themselves |
| What was recognised and why it was refused | Signal bar on every screen, Control Centre, Recognition | `src/components/SignalBar.tsx` |

## 3. What is missing

| No. | Gap | Effect for somebody who has only their eyes |
|---|---|---|
| 1 | Phrase Library, Session History, Calibration, Settings, Advanced Settings, Device, Recordings and the signal screens do not react to eye movements. Neither does the navigation | These screens can neither be opened nor used |
| 2 | In Write, only the keyboard is reached. Save, the phrase list and saved messages are not | A message cannot be kept or opened again |
| 3 | What a movement does is fixed | Somebody who cannot look left cannot cancel, and somebody who cannot blink twice cannot use Help |
| 4 | “Back” always leads to the dashboard | The previous screen cannot be reached |
| 5 | Eye control can only be paused by hand, and only be resumed by hand | No rest without another person |
| 6 | Dialogs without an answer of their own (for example “Delete?”) ignore eye movements, while the screen behind them still reacts | A movement can change something that is covered |
| 7 | Speech can be stopped by eye in Read only | A long message in Write runs to its end |
| 8 | Calibration measures each movement once, cannot be paused, and does not check afterwards whether the movements are told apart | An unreliable movement is noticed only in use |
| 9 | The recognition is measured on simulated signals without F1 across all movements, false activations per hour and rejection rate in one report | The state of the recognition is hard to judge |

## 4. Plan

1. **One place translates movements into actions.** Each movement gets one of: previous, next, select, back, nothing. The command gate stays as it is, and logs and recordings keep the real movement.
2. **A mark that moves over the real controls of the open screen.** It goes through groups first, then through the controls of a group, and presses the same buttons a mouse would press. There is no second interface and no demonstration page.
3. **Questions are answered in one way everywhere.** The double blink stays the answer “yes”. Whoever cannot do it looks to the answer and selects it.
4. **Back along the way one came, a menu with all screens, pause and resume by eye.**
5. **Some controls stay for hands,** because they would end eye control or the browser demands a real press: connecting, changing the source, choosing files, full screen, standard calibration values, channels, mains filter, deleting all data.
6. **Calibration** gets a pause and a check round that shows which movements are reliable.
7. **Evidence is kept apart:** simulator, artificial board, real board, and a person.

No trained model is planned. Comparing models needs labelled recordings of real eye movements, and there are none.

## 5. What cannot be proven now

- That real eye movements are recognised. This needs the board, electrodes, a person, and the confirmation named above.
- Any accuracy for people. Numbers from the simulator describe the simulator.
- Bluetooth with the real board. It has only run with an artificial board.

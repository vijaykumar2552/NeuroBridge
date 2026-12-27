# Recording configuration integrity report

| | |
|---|---|
| Date | 2026-12-25 |
| Covers | Part 1: channels and direction (sections 1 to 5). Part 2: mains filter (section 6), approved by the project owner |
| Status | **FIXED** in software, both parts |
| Tested with | Automated tests and an artificial device. **Not** tested with the physical board |

## 1. Problem and root cause

**Problem.** Changing "Reverse direction" while recording put both directions into one recording. The first part was normal and the rest mirrored, with nothing in the file to show it. Choosing another channel had the same effect.

**Root cause.**

1. Nothing asked whether a recording was running before the direction changed. The signal engine restarted its processing with the new direction, and the recording simply went on.
2. A recording did not store its direction at all, so even an undamaged file could not say which one was used.

**All ways the direction could change:**

| Way | Now |
|---|---|
| Device screen, Channels | Locked while recording |
| Advanced Settings, Device Connection, Channels | Locked while recording |
| Settings, "Delete all my data" (resets the direction) | Refused while recording |
| A direct call to the engine | Refused while recording |

Calibration, imported files, reconnecting and display settings do not change the direction.

## 2. Solution

**One rule in one place.** The signal engine (`src/engine/engine.ts`) owns both the recording and the live signal, so it decides: `configurationLocked` (called `channelsLocked` before part 2) is true exactly while a recording runs. There is no second state that could get stuck.

- **Engine:** refuses a change of channel or direction during a recording and leaves the signal undisturbed.
- **Device connection:** delivers samples in a new direction only after the engine has accepted it.
- **App:** one function changes the setting, and it asks the engine first. Both screens and the reset use it.
- **Screens:** the four controls are disabled, with the text "Locked while recording" and the reason.
- **"Delete everything":** refused as a whole, with a reason. Otherwise it would have done half of its work.

The channel choice is locked together with the direction. Both are one setting, and changing either damages a recording in the same way.

**The recording names its direction.** It is noted when the recording starts and exported:

- CSV: `# horizontal_input=channel 1, reversed` and `# vertical_input=channel 2, normal`. Channels are counted from 1, as on the screen.
- JSON: `channels`, with channels counted from 0, as in calibration files.

Older files still open. If this information is damaged, the app warns and does not guess.

**Unchanged:** signal processing, gesture recognition, calibration limits, the NPG Lite protocol, firmware and dependencies.

## 3. Files

| File | Change |
|---|---|
| `src/engine/engine.ts` | The rule; direction noted with each recording |
| `src/engine/react.tsx` | Lets screens read the rule |
| `src/engine/recording.ts` | Direction in CSV and JSON, and read back from CSV |
| `src/device/useNpgLite.ts` | Follows the engine's decision |
| `src/App.tsx` | One function for every change; reset refused while recording |
| `src/components/NpgLitePanel.tsx` | Locked controls and explanation |
| `src/components/SettingsView.tsx` | Explanation in the delete dialog |
| `src/engine/engine.test.ts`, `scripts/e2e.ts` | New tests |

Created: this report and the backup. `dist/` was built again; its previous contents are in the backup. Nothing was deleted.

## 4. Backup

Location: `backup/2026-12-25_093855-before-recording-lock`

| Check (SHA-256) | Result |
|---|---|
| Files in this backup | 34 of 34 match `ORIGINAL_SHA256.txt` in that folder |
| Files in all earlier backups | 165 of 165 unchanged |
| Project files outside the table above | Unchanged (dependencies and lockfile included) |

SHA-256 of the originals:

```text
875304035d7dedd0c5bce1185e492f682c575ff30c22728c159f22a1eb3413c3 *./scripts/e2e.ts
f83a0e4185c3d9410f4fa9a61562e4a0582759872c02d5759294d4a87a1cb582 *./src/App.tsx
4e6c81747034955c19b3b329ea0639e5b2bfdfc011ef391935427fb331b984f0 *./src/components/NpgLitePanel.tsx
2e12952f48ddb0c0b2de5ff3a692de81d34c2fa0532aa9c158b7ca2721b925ed *./src/components/SettingsView.tsx
2d82041fbd6a01ce30d335f6eac1a7c1dced9771967a1278b1464c7fdf5fd4c1 *./src/device/useNpgLite.ts
7cfa0eeeee61521a4d785db3a69c73036122c4b6a49bdcb16a51ea957b11b09c *./src/engine/engine.test.ts
3e1c20818b426a322f0d6ff40f3e04c66ec8e3c001fb83445293227d10d788f9 *./src/engine/engine.ts
9d45aaeb41d5a09c648639db575aced82ac4f0fe8e091fab9c68b9384c960c75 *./src/engine/recording.ts
99905758661918a568ef280f150b5c7afbe90efc9834f8e7188b4c94f354ad4a *./src/engine/react.tsx
```

## 5. Tests

Five unit tests and one Chrome test were added.

| Required | Shown by |
|---|---|
| 1. Can be changed before recording | Unit and Chrome |
| 2. Cannot be changed during recording | Unit, for both directions and both channels; Chrome |
| 3. Can be changed after it stops | Unit and Chrome |
| 4. Every control respects the lock | Chrome: all four controls on both screens |
| 5. Indirect ways are rejected | Chrome: disabled controls switched on by hand and used; delete everything. Unit: 1,000 attempts during one recording |
| 6. Recording names the right direction | Unit and Chrome: exported file compared with **every** sample in it |
| 7. Never locked for good | Unit: stop, restart, Record pressed twice, disconnect, error while keeping the recording, no data, 10-minute limit. Chrome: cable pulled, page reloaded |
| 8. Calibration and gestures still work | Unit: all four gestures work after a refused change; all earlier tests pass |

**Run against the previous code, all six new tests fail,** as they should.

| Check | Before | After |
|---|---|---|
| Unit tests | 136 of 136 | **141 of 141** |
| Chrome tests | 70 of 70 | **71 of 71** |
| Type check | Passed | **Passed** |
| Production build | Passed | **Passed** |

No test was skipped, removed or changed to pass. The locked controls and the delete dialog were also looked at on screen at desktop size.

## 6. Part 2: the mains filter

**Problem.** "Remove mains hum" could be changed while recording. The raw values stayed correct, but the filtered values then came from two settings, and the file did not say which.

### What was done

- **Engine:** the same rule as for the direction (`configurationLocked`) now also protects the mains filter. A change during a recording is refused, and the signal is not disturbed. Other simulator settings, such as noise, can still be changed.
- **App:** both ways to change the filter ask the engine first, so the stored setting cannot differ from the one in use.
- **Mains frequency (50 or 60 Hz) is locked together with the switch,** because it decides what the filter removes.
- **Unlocking needs no action of its own.** The lock is the running recording itself, so it ends with it.

| Where the filter can be changed | While recording |
|---|---|
| Settings: "Remove mains hum" | Disabled, with a short explanation |
| Advanced Settings, Signal Configuration: switch, its reset button, mains frequency | Disabled, with a short explanation |
| Signal Monitor, simulator and device: checkbox, mains frequency | Disabled, with a short explanation |
| Signal Monitor: "Reset simulator" | Ends and keeps the recording first, then resets. Before, it changed the filter first |
| Settings: "Delete all my data" | Refused, as in part 1 |

### In the files

The filter is noted when the recording starts.

- CSV: `# mains_filter=on, 50 Hz` and `# low_pass_hz=20`
- JSON: `"filters": { "notchEnabled": true, "notchHz": 50, "lowPassHz": 20 }`

The fixed low-pass filter is named too, because it also shapes the filtered values. Older files without these lines open as before, without a warning, and nothing is made up for them. If the lines are damaged, the app warns and does not guess.

### Tests

Five unit tests and two Chrome tests were added.

| Required | Shown by |
|---|---|
| Control disabled, with explanation | Chrome: every control on all three screens |
| Enforced in the engine | Unit: switch and frequency, device and simulator. Every sample is the same as in a recording without attempts |
| Attempts past the screen | Chrome: disabled controls switched on by hand and used. The stored setting stayed as it was |
| Stop | Unit and Chrome |
| Disconnect on request | Unit and Chrome |
| Cable pulled | Unit and Chrome |
| Page reload | Chrome |
| 10-minute limit | Unit. Also once in the app in Chrome, with the simulator at 4× speed: the recording ended by itself at 600,000 ms, the filter was free, and the file named it. This long run is not part of the regular tests |
| Other endings | Unit: change of source, error while keeping the recording, no data received |
| Recording data and exports | Unit: CSV and JSON, on and off, 50 and 60 Hz. Chrome: exported CSV after a stop and after a pulled cable |
| Older files | Unit |

**Run against the previous code, all seven new tests fail,** as they should.

| Check | Before part 2 | After part 2 |
|---|---|---|
| Unit tests | 141 of 141 | **146 of 146** |
| Chrome tests | 71 of 71 | **73 of 73** |
| Type check | Passed | **Passed** |
| Production build | Passed | **Passed** |

No existing test was skipped, removed or weakened; in the tests of part 1 only the name of the rule was updated. The locked controls were also looked at on screen at desktop and phone size.

### Files

| File | Change |
|---|---|
| `src/engine/engine.ts` | Rule extended; filter noted with each recording |
| `src/engine/recording.ts` | Filter in CSV and JSON, and read back from CSV |
| `src/App.tsx` | Both ways to change the filter ask the engine |
| `src/components/SettingsView.tsx`, `src/components/SignalMonitorView.tsx`, `src/components/advanced/SignalSection.tsx` | Locked controls and explanation |
| `src/components/ui.tsx`, `src/components/advanced/parts.tsx` | Shared controls can be disabled; the explanation text |
| `src/engine/react.tsx`, `src/device/useNpgLite.ts`, `src/components/NpgLitePanel.tsx` | New name of the rule only |
| `src/engine/engine.test.ts`, `scripts/e2e.ts` | New tests |

`dist/` was built again. Nothing was deleted.

### Backup

Location: `backup/2026-12-25_100157-before-mains-filter-lock`

| Check (SHA-256) | Result |
|---|---|
| Files in this backup | 111 of 111 match `ORIGINAL_SHA256.txt` in that folder |
| Files in all earlier backups | 200 of 200 unchanged |
| Project files outside the table above | Unchanged, apart from `dist/` and this report (dependencies and lockfile included) |

SHA-256 of the originals:

```text
eb1d3faaa7f1b0cd6c80b12898b3b7c8243fc3ce6e60ca7fd9d9456548d90453 *./scripts/e2e.ts
dc9412ae6165407048f59c2ceccaea41e4ac4f6babd19e2b71417e14fcbdbd25 *./src/App.tsx
9858e0cd3e155723a06c64a4ad10754a817405044f9319153db09036adf2beb9 *./src/components/NpgLitePanel.tsx
785ba258acc8fab19326f34cf75b9771af73937464cb5a2eb39647f8011f3fef *./src/components/SettingsView.tsx
decb576e10cabd262dc3adc361d296b1062c1d05336af910d4cc1382174c252c *./src/components/SignalMonitorView.tsx
e95a81aa01f326e327e6acf1e68e2f7fe211368ebda1c22e3293265b1adf6e4f *./src/components/advanced/SignalSection.tsx
838e8f928cc3515f8792b967301c5c75e2ce1fc14028d201611970cc0f2b462f *./src/components/advanced/parts.tsx
fd5afb05c05090e564e0ce25a3b17644b36e08dfab0780bc30325dc964c02abd *./src/components/ui.tsx
4877dfdf47d40be5738ac4b0c3a7fef713332ecbde0b03e4e8dfb592e37d8a92 *./src/device/useNpgLite.ts
4a2505392ac2f6f9ea76dfb05f26aecac5d122ef0fad0aff6311ce4a2d8df27e *./src/engine/engine.test.ts
40d79279533e09dd45a8ce8ed9a3b7321f85c82f501710fbf2f478be3e6a3556 *./src/engine/engine.ts
cd5c032d74f709965bd8808e8d5c7d578feb8a7a19d25edd3f160a55c2c6423c *./src/engine/react.tsx
4aedfcfe9e2e0aad1b468a8d033e3da506a4576cf1497823a4e9e1433c68755d *./src/engine/recording.ts
```

## 7. Remaining limitations

1. **Not tested with the physical board.** This also applies to the three corrections before it.
2. **Recordings made before part 1 do not name their direction,** and one that already mixes both cannot be recognised or repaired.
3. **Recordings made before part 2 do not name their mains filter.** If it was changed while one of them was running, its filtered values come from two settings, and the app cannot recognise this. The raw values are correct.
4. **Moving electrodes or cables during a recording** cannot be noticed by the software.
5. **The Device Connection screen still says "No real board has been tested yet".** That is out of date since the USB test of 2026-12-25. It was outside both parts and was not changed.
6. **The recordings list does not show the filter.** It is in the exported files.
7. **Replaying a recording uses the mains filter that is set at that moment,** not the one named in the file. This is as before.

## 8. Confirmations

- No electrodes were connected and no test with a person was performed.
- The board was not contacted and its firmware was not changed.
- No dependency was added or updated. No Git operation was performed.
- This does not make NeuroBridge ready for use by people.

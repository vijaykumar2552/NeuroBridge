# Test execution report

Automated checks, recording and endurance (phases A, C and H).

**Environment E1:** Windows 11 Home (10.0.26300), Node 24.22.1, Chrome 159.0.8154.113 without a window, 2026-12-27.

**Data:** *synthetic* means generated signals or an artificial board. It shows what the software does, never how well it works with a real board or real eyes.

## Automated checks (A)

| ID | Test | Status | Data |
|---|---|---|---|
| A-01 | Strict type check | **PASS** | No signal data |
| A-02 | All unit tests | **PASS** | Synthetic |
| A-03 | Integration tests | **PASS** | Synthetic |
| A-04 | All Chrome tests, three complete runs | **PARTIAL** | Synthetic |
| A-05 | Production build | **PASS** | No signal data |
| A-06 | Packages | **PASS** | No signal data |

### A-01: Strict type check

- **Objective:** Find type errors
- **Preconditions:** None
- **Procedure:** `npm.cmd run lint`
- **Expected:** 0 errors
- **Actual:** 0 errors
- **Status:** PASS
- **Data:** No signal data
- **Evidence:** [tsc.txt](evidence/tsc.txt)
- **Environment:** E1

### A-02: All unit tests

- **Objective:** Check single parts and their interplay
- **Preconditions:** None
- **Procedure:** `npm.cmd test`
- **Expected:** All pass, none skipped
- **Actual:** 157 of 157 passed, 0 skipped. No `.skip`, `.only` or `.todo` in the code
- **Status:** PASS
- **Data:** Synthetic
- **Evidence:** [unit.txt](evidence/unit.txt)
- **Environment:** E1

### A-03: Integration tests

- **Objective:** Check the chain from received bytes to command
- **Preconditions:** None
- **Procedure:** Included in A-02 (the project has no separate group) and in the Chrome tests; own program on top
- **Expected:** Movements arrive as the right command, or are refused with a reason
- **Actual:** As expected in all situations tried
- **Status:** PASS
- **Data:** Synthetic
- **Evidence:** [unit.txt](evidence/unit.txt), [seven_fixes.txt](evidence/seven_fixes.txt)
- **Environment:** E1

### A-04: All Chrome tests, three complete runs

- **Objective:** Check the app in a real browser and find unstable tests
- **Preconditions:** Production build
- **Procedure:** `npm.cmd run e2e -- --part=1/3` to `3/3` at the same time, three times
- **Expected:** 77 of 77 each time
- **Actual:** Run 1: 76, run 2: 76, run 3: 75 of 77. **227 of 231 passed.** Every test passed at least twice. The four failures share one cause in the test program (MT-07)
- **Status:** PARTIAL
- **Data:** Synthetic
- **Evidence:** [chrome_run_1.txt](evidence/chrome_run_1.txt), [chrome_run_2.txt](evidence/chrome_run_2.txt), [chrome_run_3.txt](evidence/chrome_run_3.txt), [menu_click_reproduction.txt](evidence/menu_click_reproduction.txt)
- **Environment:** E1

### A-05: Production build

- **Objective:** Check that the app can be built
- **Preconditions:** None
- **Procedure:** `vite build` into a separate folder
- **Expected:** Builds; same as `dist`
- **Actual:** Built, identical to `dist`
- **Status:** PASS
- **Data:** No signal data
- **Evidence:** [build.txt](evidence/build.txt)
- **Environment:** E1

### A-06: Packages

- **Objective:** Check completeness, origin and known vulnerabilities
- **Preconditions:** None
- **Procedure:** `npm ls --all`, `npm audit`, `npm audit signatures`, lockfile compared with the backup
- **Expected:** Nothing missing or changed
- **Actual:** Nothing missing or invalid except optional packages not needed here; 0 known vulnerabilities; lockfile unchanged. Nothing was installed
- **Status:** PASS
- **Data:** No signal data
- **Evidence:** [npmls.txt](evidence/npmls.txt)
- **Environment:** E1

## Recording (C)

| ID | Test | Status | Data |
|---|---|---|---|
| C-01 | Start and stop | **PASS** | Synthetic |
| C-02 | Pause and continue | **PASS** | Synthetic |
| C-03 | Ten minutes, automatic stop | **PASS** | Synthetic |
| C-04 | Values and sample continuity | **PASS** | Synthetic |
| C-05 | Metadata: direction, inputs, filter | **PASS** | Synthetic |
| C-06 | CSV and JSON | **PASS** | Synthetic |
| C-07 | Replay | **PASS** | Synthetic |
| C-08 | Cable pulled while recording | **PASS** | Synthetic |
| C-09 | Page refreshed while recording | **FAIL** | Synthetic |
| C-10 | Settings locked while recording | **PASS** | Synthetic |
| C-11 | Calibration after a settings change | **PASS** | Synthetic |
| C-12 | Storage full, write failure, recovery | **PASS** | Synthetic |

### C-01: Start and stop

- **Objective:** Recording begins and ends on request
- **Preconditions:** Simulator
- **Procedure:** Start, start again, stop, stop again
- **Expected:** Second start and second stop are refused
- **Actual:** As expected
- **Status:** PASS
- **Data:** Synthetic
- **Evidence:** [rest_pause_roundtrip.txt](evidence/rest_pause_roundtrip.txt)
- **Environment:** E1

### C-02: Pause and continue

- **Objective:** Find out what a pause does
- **Preconditions:** Simulator
- **Procedure:** Record 2 s, pause the simulator 4 s, record 2 s
- **Expected:** No false samples
- **Actual:** 4 s of signal without a jump. The file does not mention the pause. There is no pause for a connected device
- **Status:** PASS
- **Data:** Synthetic
- **Evidence:** [rest_pause_roundtrip.txt](evidence/rest_pause_roundtrip.txt)
- **Environment:** E1

### C-03: Ten minutes, automatic stop

- **Objective:** Long recording and the time limit
- **Preconditions:** Artificial board connected in Chrome
- **Procedure:** Record until it stops by itself
- **Expected:** Stops at 10 minutes, no gaps
- **Actual:** Stopped by itself; 300,001 rows, 0 gaps, 0 missing, CSV of 10.6 MB
- **Status:** PASS
- **Data:** Synthetic
- **Evidence:** [chrome_ten_minute_recording.txt](evidence/chrome_ten_minute_recording.txt)
- **Environment:** E1

### C-04: Values and sample continuity

- **Objective:** Compare the file with what the board sent
- **Preconditions:** Artificial board connected in Chrome
- **Procedure:** Record with lost and damaged samples; compare row by row
- **Expected:** Same values; every gap is accounted for
- **Actual:** No row differs; every gap equals the samples lost or damaged
- **Status:** PASS
- **Data:** Synthetic
- **Evidence:** [chrome_usb_bluetooth_scenarios.txt](evidence/chrome_usb_bluetooth_scenarios.txt)
- **Environment:** E1

### C-05: Metadata: direction, inputs, filter

- **Objective:** Files say how they were recorded
- **Preconditions:** All inputs and directions
- **Procedure:** 120 combinations recorded and exported
- **Expected:** File names the settings used
- **Actual:** 36,000 samples exact; inputs, direction and mains filter are named
- **Status:** PASS
- **Data:** Synthetic
- **Evidence:** [channels_and_replay.txt](evidence/channels_and_replay.txt), [unit.txt](evidence/unit.txt)
- **Environment:** E1

### C-06: CSV and JSON

- **Objective:** Export and read back
- **Preconditions:** A recording
- **Procedure:** Export, import, compare
- **Expected:** Nothing changes
- **Actual:** 1,000 of 1,000 rows equal; older files still open; unclear direction is not guessed
- **Status:** PASS
- **Data:** Synthetic
- **Evidence:** [rest_pause_roundtrip.txt](evidence/rest_pause_roundtrip.txt), [unit.txt](evidence/unit.txt)
- **Environment:** E1

### C-07: Replay

- **Objective:** A replay must not control the app
- **Preconditions:** Device recording
- **Procedure:** Replay it
- **Expected:** Labelled as recording, no commands
- **Actual:** As expected
- **Status:** PASS
- **Data:** Synthetic
- **Evidence:** [channels_and_replay.txt](evidence/channels_and_replay.txt)
- **Environment:** E1

### C-08: Cable pulled while recording

- **Objective:** Keep what was recorded
- **Preconditions:** Artificial board connected in Chrome
- **Procedure:** Pull the artificial cable
- **Expected:** Recording is kept
- **Actual:** Kept, with a message
- **Status:** PASS
- **Data:** Synthetic
- **Evidence:** [chrome_run_1.txt](evidence/chrome_run_1.txt), [chrome_run_2.txt](evidence/chrome_run_2.txt), [chrome_run_3.txt](evidence/chrome_run_3.txt)
- **Environment:** E1

### C-09: Page refreshed while recording

- **Objective:** Find out what is lost
- **Preconditions:** Artificial board connected in Chrome
- **Procedure:** Record, then refresh
- **Expected:** Recording is kept, or the page asks first
- **Actual:** **The recording is gone and the page does not ask** (MT-02)
- **Status:** FAIL
- **Data:** Synthetic
- **Evidence:** [chrome_refresh_reconnect_memory.txt](evidence/chrome_refresh_reconnect_memory.txt)
- **Environment:** E1

### C-10: Settings locked while recording

- **Objective:** No mix of settings in one file
- **Preconditions:** Recording runs
- **Procedure:** Try to change inputs, direction and mains filter on every screen
- **Expected:** Refused; free after every way of ending
- **Actual:** As expected
- **Status:** PASS
- **Data:** Synthetic
- **Evidence:** [unit.txt](evidence/unit.txt), [chrome_run_1.txt](evidence/chrome_run_1.txt), [chrome_run_2.txt](evidence/chrome_run_2.txt), [chrome_run_3.txt](evidence/chrome_run_3.txt)
- **Environment:** E1

### C-11: Calibration after a settings change

- **Objective:** An unsuitable calibration must not be used
- **Preconditions:** Valid calibration
- **Procedure:** 5 changes of input or direction, 2 of the filter, 5 unsuitable profiles
- **Expected:** No commands, reason shown
- **Actual:** 0 commands. After changing back: 12 of 12
- **Status:** PASS
- **Data:** Synthetic
- **Evidence:** [calibration_validity.txt](evidence/calibration_validity.txt)
- **Environment:** E1

### C-12: Storage full, write failure, recovery

- **Objective:** The warning must be right
- **Preconditions:** Browser storage that refuses to save
- **Procedure:** 5,000 random saves, and Chrome tests
- **Expected:** Names exactly what is not stored; saved again when there is room
- **Actual:** Right every time. Recordings themselves are kept in memory only
- **Status:** PASS
- **Data:** Synthetic
- **Evidence:** [storage_failures.txt](evidence/storage_failures.txt), [chrome_run_1.txt](evidence/chrome_run_1.txt), [chrome_run_2.txt](evidence/chrome_run_2.txt), [chrome_run_3.txt](evidence/chrome_run_3.txt)
- **Environment:** E1

## Endurance and recovery (H)

| ID | Test | Status | Data |
|---|---|---|---|
| H-01 | Memory over 300 changes of screen | **PASS** | Synthetic |
| H-02 | 30 connections and disconnections | **PASS** | Synthetic |
| H-03 | Memory during a ten-minute recording | **PASS** | Synthetic |
| H-04 | Processor use | **PASS** | Synthetic |
| H-05 | Two simulated hours by USB | **PASS** | Synthetic |
| H-06 | What survives a refresh | **PARTIAL** | Synthetic |
| H-07 | Hours of real use | **NOT TESTED** | Live, board needed |

### H-01: Memory over 300 changes of screen

- **Objective:** Find memory leaks
- **Preconditions:** Production build
- **Procedure:** Change screens 300 times; measure after clearing unused memory
- **Expected:** No steady growth
- **Actual:** 2.6, 5.0, 5.2, 5.2 MB after 0, 100, 200, 300 changes; listeners constant
- **Status:** PASS
- **Data:** Synthetic
- **Evidence:** [chrome_refresh_reconnect_memory.txt](evidence/chrome_refresh_reconnect_memory.txt)
- **Environment:** E1

### H-02: 30 connections and disconnections

- **Objective:** Find ports that are not released
- **Preconditions:** Artificial board connected in Chrome
- **Procedure:** Disconnect or pull the cable in turn
- **Expected:** Every port is released
- **Actual:** 31 opened, 31 closed. Memory 3.5 to 4.2 MB, so a slow growth of about 0.02 MB per connection remains possible
- **Status:** PASS
- **Data:** Synthetic
- **Evidence:** [chrome_refresh_reconnect_memory.txt](evidence/chrome_refresh_reconnect_memory.txt)
- **Environment:** E1

### H-03: Memory during a ten-minute recording

- **Objective:** Find excessive use
- **Preconditions:** Artificial board connected in Chrome
- **Procedure:** As C-03
- **Expected:** Growth only from the recording
- **Actual:** 3.8, 10.6, 15.9, 20.8, 25.7, 30.8 MB; elements and listeners: constant while recording
- **Status:** PASS
- **Data:** Synthetic
- **Evidence:** [chrome_ten_minute_recording.txt](evidence/chrome_ten_minute_recording.txt)
- **Environment:** E1

### H-04: Processor use

- **Objective:** Check that the page stays responsive
- **Preconditions:** Artificial board connected in Chrome
- **Procedure:** As C-03; share of time the page was busy
- **Expected:** Far below 100 %
- **Actual:** 4.7 % on this computer
- **Status:** PASS
- **Data:** Synthetic
- **Evidence:** [chrome_ten_minute_recording.txt](evidence/chrome_ten_minute_recording.txt)
- **Environment:** E1

### H-05: Two simulated hours by USB

- **Objective:** Losses in long use
- **Preconditions:** Artificial board, sped up
- **Procedure:** One hour complete, one with real gaps
- **Expected:** All received; gaps counted
- **Actual:** 1,798,200 of 1,798,200 received; 45,286 missing, exactly as counted
- **Status:** PASS
- **Data:** Synthetic
- **Evidence:** [usb_hours.txt](evidence/usb_hours.txt)
- **Environment:** E1

### H-06: What survives a refresh

- **Objective:** Session persistence
- **Preconditions:** Production build
- **Procedure:** Write, save, refresh
- **Expected:** Draft, messages, settings and history remain
- **Actual:** As expected. Recordings do not remain (C-09)
- **Status:** PARTIAL
- **Data:** Synthetic
- **Evidence:** [chrome_run_1.txt](evidence/chrome_run_1.txt), [chrome_run_2.txt](evidence/chrome_run_2.txt), [chrome_run_3.txt](evidence/chrome_run_3.txt)
- **Environment:** E1

### H-07: Hours of real use

- **Objective:** Endurance of board, computer and person
- **Preconditions:** Real board needed
- **Procedure:** -
- **Expected:** -
- **Actual:** Not executed
- **Status:** NOT TESTED
- **Data:** Live, board needed
- **Evidence:** -
- **Environment:** not executed

# Communication workflow report

READ, WRITE and HELP from start to end (phase F). **No gesture came from real hardware.** Gestures were made by the simulator or an artificial device.

**Environment E1:** Windows 11 Home (10.0.26300), Node 24.22.1, Chrome 159.0.8154.113 without a window, 2026-12-27.

**Data:** *synthetic* means generated signals or an artificial board. It shows what the software does, never how well it works with a real board or real eyes.

| ID | Test | Status | Data |
|---|---|---|---|
| F-01 | READ: choose and move through text | **PASS** | Synthetic; gestures from the simulator |
| F-02 | READ: speech, end, next sentence | **PASS** | Synthetic |
| F-03 | READ: real speech engine | **PARTIAL** | No signal data |
| F-04 | READ: stop, repeat, failure | **PASS** | Synthetic |
| F-05 | WRITE: keyboard and scanning | **PASS** | Synthetic; gestures from the simulator |
| F-06 | WRITE: suggestions and sentences | **PASS** | No signal data |
| F-07 | WRITE: edit, save, recover | **PASS** | No signal data |
| F-08 | HELP: choose a request | **PASS** | Synthetic; gestures from the simulator |
| F-09 | HELP: second confirmation | **PASS** | Synthetic; gestures from the simulator |
| F-10 | HELP: speech and history | **PASS** | Synthetic |
| F-11 | HELP: emergency use | **PASS** | No signal data |
| F-12 | Movements through the whole device chain | **PASS** | Synthetic; artificial device |
| F-13 | READ, WRITE, HELP with real eyes | **BLOCKED** | Live, board needed |

### F-01: READ: choose and move through text

- **Objective:** Usable by eye and mouse
- **Preconditions:** Simulator
- **Procedure:** Look left, look right, blink
- **Expected:** Sentence changes and is read
- **Actual:** As expected
- **Status:** PASS
- **Data:** Synthetic; gestures from the simulator
- **Evidence:** [chrome_run_1.txt](evidence/chrome_run_1.txt), [chrome_run_2.txt](evidence/chrome_run_2.txt), [chrome_run_3.txt](evidence/chrome_run_3.txt)
- **Environment:** E1

### F-02: READ: speech, end, next sentence

- **Objective:** Reading goes on by itself
- **Preconditions:** Speech replaced by a test function
- **Procedure:** Read aloud
- **Expected:** Next sentence only after the end
- **Actual:** As expected
- **Status:** PASS
- **Data:** Synthetic
- **Evidence:** [chrome_run_1.txt](evidence/chrome_run_1.txt), [chrome_run_2.txt](evidence/chrome_run_2.txt), [chrome_run_3.txt](evidence/chrome_run_3.txt)
- **Environment:** E1

### F-03: READ: real speech engine

- **Objective:** Speech really starts and ends
- **Preconditions:** Windows and Chrome voices, volume 0
- **Procedure:** Read aloud, then Stop
- **Expected:** Start and end are reported; Stop interrupts
- **Actual:** First sentence started and ended, the second followed and was interrupted by Stop. **Nobody listened to it**
- **Status:** PARTIAL
- **Data:** No signal data
- **Evidence:** [real_speech_engine.txt](evidence/real_speech_engine.txt)
- **Environment:** E1

### F-04: READ: stop, repeat, failure

- **Objective:** No runaway speech
- **Preconditions:** As F-02
- **Procedure:** Stop; start again; let speech fail
- **Expected:** Silence after Stop; one message on failure
- **Actual:** As expected
- **Status:** PASS
- **Data:** Synthetic
- **Evidence:** [chrome_run_1.txt](evidence/chrome_run_1.txt), [chrome_run_2.txt](evidence/chrome_run_2.txt), [chrome_run_3.txt](evidence/chrome_run_3.txt)
- **Environment:** E1

### F-05: WRITE: keyboard and scanning

- **Objective:** Write by mouse, switch and eye
- **Preconditions:** Simulator
- **Procedure:** Write and speak a message by blinks only
- **Expected:** Message is written, asked about and spoken
- **Actual:** As expected. Selects what was highlighted when the blink began
- **Status:** PASS
- **Data:** Synthetic; gestures from the simulator
- **Evidence:** [chrome_run_1.txt](evidence/chrome_run_1.txt), [chrome_run_2.txt](evidence/chrome_run_2.txt), [chrome_run_3.txt](evidence/chrome_run_3.txt)
- **Environment:** E1

### F-06: WRITE: suggestions and sentences

- **Objective:** Help with typing
- **Preconditions:** None
- **Procedure:** Prefixes, next words, learned words
- **Expected:** Same input gives same suggestions
- **Actual:** As expected
- **Status:** PASS
- **Data:** No signal data
- **Evidence:** [unit.txt](evidence/unit.txt)
- **Environment:** E1

### F-07: WRITE: edit, save, recover

- **Objective:** Nothing gets lost
- **Preconditions:** None
- **Procedure:** Undo, save, clear, leave, refresh
- **Expected:** Draft and saved messages remain
- **Actual:** As expected
- **Status:** PASS
- **Data:** No signal data
- **Evidence:** [chrome_run_1.txt](evidence/chrome_run_1.txt), [chrome_run_2.txt](evidence/chrome_run_2.txt), [chrome_run_3.txt](evidence/chrome_run_3.txt)
- **Environment:** E1

### F-08: HELP: choose a request

- **Objective:** Usable by eye
- **Preconditions:** Simulator
- **Procedure:** Blink to choose
- **Expected:** A question opens
- **Actual:** As expected
- **Status:** PASS
- **Data:** Synthetic; gestures from the simulator
- **Evidence:** [chrome_run_1.txt](evidence/chrome_run_1.txt), [chrome_run_2.txt](evidence/chrome_run_2.txt), [chrome_run_3.txt](evidence/chrome_run_3.txt)
- **Environment:** E1

### F-09: HELP: second confirmation

- **Objective:** No accidental call
- **Preconditions:** Question open
- **Procedure:** Confirm, cancel, or wait
- **Expected:** Spoken only after confirming
- **Actual:** Cancel is preselected; no answer counts as "no"
- **Status:** PASS
- **Data:** Synthetic; gestures from the simulator
- **Evidence:** [chrome_run_1.txt](evidence/chrome_run_1.txt), [chrome_run_2.txt](evidence/chrome_run_2.txt), [chrome_run_3.txt](evidence/chrome_run_3.txt)
- **Environment:** E1

### F-10: HELP: speech and history

- **Objective:** Say "spoken" only when true
- **Preconditions:** As F-02
- **Procedure:** Confirm; let speech fail
- **Expected:** True status
- **Actual:** As expected
- **Status:** PASS
- **Data:** Synthetic
- **Evidence:** [chrome_run_1.txt](evidence/chrome_run_1.txt), [chrome_run_2.txt](evidence/chrome_run_2.txt), [chrome_run_3.txt](evidence/chrome_run_3.txt)
- **Environment:** E1

### F-11: HELP: emergency use

- **Objective:** Know the limits
- **Preconditions:** None
- **Procedure:** Read the texts and code
- **Expected:** No promise of an emergency call
- **Actual:** It speaks on this computer only and calls nobody. The app says that it is not an emergency call system
- **Status:** PASS
- **Data:** No signal data
- **Evidence:** [Safety and limitations](../FINAL_SAFETY_AND_LIMITATIONS.md)
- **Environment:** E1

### F-12: Movements through the whole device chain

- **Objective:** Bytes to action
- **Preconditions:** Artificial Bluetooth device, own calibration
- **Procedure:** Look right on the Dashboard
- **Expected:** Highlight moves
- **Actual:** As expected. By USB nothing happens, as intended
- **Status:** PASS
- **Data:** Synthetic; artificial device
- **Evidence:** [chrome_usb_bluetooth_scenarios.txt](evidence/chrome_usb_bluetooth_scenarios.txt)
- **Environment:** E1

### F-13: READ, WRITE, HELP with real eyes

- **Objective:** Real use
- **Preconditions:** B-18
- **Procedure:** -
- **Expected:** -
- **Actual:** Not allowed yet
- **Status:** BLOCKED
- **Data:** Live, board needed
- **Evidence:** -
- **Environment:** not executed

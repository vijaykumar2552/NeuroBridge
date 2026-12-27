# Hardware validation report

**The present version has not been tested with the real board.** Because these requirements concern real hardware, no test here is marked PASS. PARTIAL means that it passed with an artificial board only.

**Environment E1:** Windows 11 Home (10.0.26300), Node 24.22.1, Chrome 159.0.8154.113 without a window, 2026-12-27.

**Data:** *synthetic* means generated signals or an artificial board. It shows what the software does, never how well it works with a real board or real eyes.

## Previous and present result with the real board

| Item | 2026-12-25, older version | Present version |
|---|---|---|
| Samples | 37,232 in 74.5 s | NOT TESTED |
| Missing samples, interruptions | 0, 0 | NOT TESTED |
| Unreadable bytes | 0 | NOT TESTED |
| Channels | 6 | NOT TESTED |
| Samples per second | 499.5 | NOT TESTED |
| Connection time | 136 s | NOT TESTED |

## Tests (B)

| ID | Test | Status | Data |
|---|---|---|---|
| B-01 | Device discovery | **PARTIAL** | Synthetic |
| B-02 | USB connection | **PARTIAL** | Synthetic |
| B-03 | Six channels | **PARTIAL** | Synthetic |
| B-04 | Steady sample rate | **PARTIAL** | Synthetic |
| B-05 | Valid samples | **PARTIAL** | Synthetic |
| B-06 | Invalid data refused | **PARTIAL** | Synthetic |
| B-07 | Damaged packets | **PARTIAL** | Synthetic |
| B-08 | Cable pulled | **PARTIAL** | Synthetic |
| B-09 | Connecting again | **PARTIAL** | Synthetic |
| B-10 | Permission refused | **PARTIAL** | Synthetic |
| B-11 | Port in use | **PARTIAL** | Synthetic |
| B-12 | No answer | **PARTIAL** | Synthetic |
| B-13 | Refresh while connecting or receiving | **PARTIAL** | Synthetic |
| B-14 | Diagnostics | **PARTIAL** | Synthetic |
| B-15 | Status shown | **PARTIAL** | Synthetic |
| B-16 | Real board with the present version | **NOT TESTED** | Live, board needed |
| B-17 | Real Bluetooth | **BLOCKED** | Live, board needed |
| B-18 | Electrodes on a person | **BLOCKED** | Live, board needed |

### B-01: Device discovery

- **Objective:** The board can be found and chosen
- **Preconditions:** Chrome or Edge
- **Procedure:** Press Connect, choose a device
- **Expected:** Device is identified
- **Actual:** Artificial board: passed. Real board, older version: found on 2026-12-25
- **Status:** PARTIAL
- **Data:** Synthetic
- **Evidence:** [chrome_run_1.txt](evidence/chrome_run_1.txt), [chrome_run_2.txt](evidence/chrome_run_2.txt), [chrome_run_3.txt](evidence/chrome_run_3.txt)
- **Environment:** E1

### B-02: USB connection

- **Objective:** The app connects and receives
- **Preconditions:** USB firmware on the board
- **Procedure:** Connect by USB
- **Expected:** "Live device" only when readable data arrives
- **Actual:** Artificial board: passed. Real board: worked with the older version on 2026-12-25
- **Status:** PARTIAL
- **Data:** Synthetic
- **Evidence:** [chrome_usb_bluetooth_scenarios.txt](evidence/chrome_usb_bluetooth_scenarios.txt)
- **Environment:** E1

### B-03: Six channels

- **Objective:** Right channel count
- **Preconditions:** As B-02
- **Procedure:** Read name and channels
- **Expected:** 6 channels
- **Actual:** Artificial board: passed. Real board, older version: 6 channels
- **Status:** PARTIAL
- **Data:** Synthetic
- **Evidence:** [chrome_usb_bluetooth_scenarios.txt](evidence/chrome_usb_bluetooth_scenarios.txt)
- **Environment:** E1

### B-04: Steady sample rate

- **Objective:** Rate near 500 per second
- **Preconditions:** As B-02
- **Procedure:** 80 s of diagnostics
- **Expected:** 495 to 505
- **Actual:** Artificial board: passed, but it sets its own rate. Real board, older version: 499.5
- **Status:** PARTIAL
- **Data:** Synthetic
- **Evidence:** [chrome_usb_bluetooth_scenarios.txt](evidence/chrome_usb_bluetooth_scenarios.txt)
- **Environment:** E1

### B-05: Valid samples

- **Objective:** Values arrive unchanged
- **Preconditions:** As B-02
- **Procedure:** Compare sent and received
- **Expected:** No difference
- **Actual:** Artificial board: 1,798,200 samples, none wrong
- **Status:** PARTIAL
- **Data:** Synthetic
- **Evidence:** [usb_hours.txt](evidence/usb_hours.txt)
- **Environment:** E1

### B-06: Invalid data refused

- **Objective:** Impossible values are not used
- **Preconditions:** None
- **Procedure:** Send impossible values and random bytes
- **Expected:** Nothing is accepted
- **Actual:** Artificial board: passed
- **Status:** PARTIAL
- **Data:** Synthetic
- **Evidence:** [unit.txt](evidence/unit.txt)
- **Environment:** E1

### B-07: Damaged packets

- **Objective:** No invented values
- **Preconditions:** None
- **Procedure:** Remove bytes at 592 places in 300,000 packets
- **Expected:** No false value
- **Actual:** Artificial board: 0 false values. Limit: the packets have no checksum, so a changed bit inside a value cannot be noticed
- **Status:** PARTIAL
- **Data:** Synthetic
- **Evidence:** [usb_gaps_and_damage.txt](evidence/usb_gaps_and_damage.txt)
- **Environment:** E1

### B-08: Cable pulled

- **Objective:** Loss is shown honestly
- **Preconditions:** Connected
- **Procedure:** Pull the cable five times
- **Expected:** "No source"; the simulator does not take over
- **Actual:** Artificial board: passed
- **Status:** PARTIAL
- **Data:** Synthetic
- **Evidence:** [chrome_usb_bluetooth_scenarios.txt](evidence/chrome_usb_bluetooth_scenarios.txt)
- **Environment:** E1

### B-09: Connecting again

- **Objective:** Recovery
- **Preconditions:** After B-08
- **Procedure:** Reconnect, or choose the port again
- **Expected:** Data arrives again, eye control off
- **Actual:** Artificial board: choosing the port again works; **Reconnect** does not after a pulled USB cable (MT-06)
- **Status:** PARTIAL
- **Data:** Synthetic
- **Evidence:** [chrome_usb_bluetooth_scenarios.txt](evidence/chrome_usb_bluetooth_scenarios.txt)
- **Environment:** E1

### B-10: Permission refused

- **Objective:** Clear message
- **Preconditions:** None
- **Procedure:** Refuse access
- **Expected:** The cause is named
- **Actual:** Artificial board: passed
- **Status:** PARTIAL
- **Data:** Synthetic
- **Evidence:** [chrome_run_1.txt](evidence/chrome_run_1.txt), [chrome_run_2.txt](evidence/chrome_run_2.txt), [chrome_run_3.txt](evidence/chrome_run_3.txt)
- **Environment:** E1

### B-11: Port in use

- **Objective:** Clear message
- **Preconditions:** None
- **Procedure:** Port already open elsewhere
- **Expected:** The cause is named
- **Actual:** Artificial board: passed
- **Status:** PARTIAL
- **Data:** Synthetic
- **Evidence:** [chrome_run_1.txt](evidence/chrome_run_1.txt), [chrome_run_2.txt](evidence/chrome_run_2.txt), [chrome_run_3.txt](evidence/chrome_run_3.txt)
- **Environment:** E1

### B-12: No answer

- **Objective:** Give up in time
- **Preconditions:** None
- **Procedure:** Board stays silent
- **Expected:** Ends with a message, port released
- **Actual:** Artificial board: passed
- **Status:** PARTIAL
- **Data:** Synthetic
- **Evidence:** [unit.txt](evidence/unit.txt)
- **Environment:** E1

### B-13: Refresh while connecting or receiving

- **Objective:** No false state afterwards
- **Preconditions:** Artificial board connected in Chrome
- **Procedure:** Refresh in both moments
- **Expected:** Not "live"; can connect again
- **Actual:** Artificial board: back to "Simulated"; the safety line must be ticked again; connecting works
- **Status:** PARTIAL
- **Data:** Synthetic
- **Evidence:** [chrome_refresh_reconnect_memory.txt](evidence/chrome_refresh_reconnect_memory.txt)
- **Environment:** E1

### B-14: Diagnostics

- **Objective:** Shown numbers are true
- **Preconditions:** Artificial board connected in Chrome
- **Procedure:** Compare with what was sent, lost and damaged
- **Expected:** Equal
- **Actual:** Artificial board: equal. Gaps of 1 to 254 samples are counted exactly, longer ones only reported as possible
- **Status:** PARTIAL
- **Data:** Synthetic
- **Evidence:** [usb_gaps_and_damage.txt](evidence/usb_gaps_and_damage.txt), [chrome_usb_bluetooth_scenarios.txt](evidence/chrome_usb_bluetooth_scenarios.txt)
- **Environment:** E1

### B-15: Status shown

- **Objective:** "Live" only when true
- **Preconditions:** Artificial board connected in Chrome
- **Procedure:** Log the label during B-08
- **Expected:** Never wrong
- **Actual:** Artificial board: never wrong
- **Status:** PARTIAL
- **Data:** Synthetic
- **Evidence:** [chrome_usb_bluetooth_scenarios.txt](evidence/chrome_usb_bluetooth_scenarios.txt)
- **Environment:** E1

### B-16: Real board with the present version

- **Objective:** Repeat the USB test
- **Preconditions:** Board plugged in, no electrode cables, nobody connected
- **Procedure:** [Section 5 of the USB report](../reliability/POST_FIX_USB_HARDWARE_VALIDATION_REPORT.md#5-your-test-with-the-real-board)
- **Expected:** 495 to 505 per second, below 0.1 % missing
- **Actual:** Windows showed no board on 2026-12-27
- **Status:** NOT TESTED
- **Data:** Live, board needed
- **Evidence:** -
- **Environment:** not executed

### B-17: Real Bluetooth

- **Objective:** Connection without a cable
- **Preconditions:** Other firmware on the board, battery
- **Procedure:** [Validation plan, stage D](../hardware/NPG_LITE_PHYSICAL_VALIDATION_PLAN.md)
- **Expected:** Data arrives
- **Actual:** The board holds the USB firmware, and flashing is not allowed here
- **Status:** BLOCKED
- **Data:** Live, board needed
- **Evidence:** -
- **Environment:** not executed

### B-18: Electrodes on a person

- **Objective:** Real EOG
- **Preconditions:** Electrical safety confirmed by the manufacturer
- **Procedure:** -
- **Expected:** -
- **Actual:** Not confirmed. [Draft inquiry](../hardware/MANUFACTURER_ELECTRICAL_SAFETY_INQUIRY.md)
- **Status:** BLOCKED
- **Data:** Live, board needed
- **Evidence:** -
- **Environment:** not executed

## Checklist for a later supervised recording

Only when every point is true:

- [ ] B-16 and B-17 passed with the real board.
- [ ] The manufacturer has confirmed in writing that this exact setup is electrically safe for EOG on a person.
- [ ] Battery only: no USB cable and no charger. Battery polarity checked.
- [ ] Someone experienced in biosignal recording supervises.
- [ ] The volunteer is an informed adult who agreed and does not depend on the system.
- [ ] Electrode type, positions and skin preparation come from the manufacturer or the supervisor.
- [ ] First session: record only, with eye control off. Note what the person really did and when. Without this, no precision or recall can be calculated.
- [ ] Export each recording before closing the page (MT-02).

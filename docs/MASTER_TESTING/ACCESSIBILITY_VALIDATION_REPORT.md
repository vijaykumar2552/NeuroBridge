# Accessibility validation report

Phase G. Everything ran in Chrome on a computer; phones and tablets were **emulated**. This is not a statement of conformance, and no person with a disability was involved.

**Environment E1:** Windows 11 Home (10.0.26300), Node 24.22.1, Chrome 159.0.8154.113 without a window, 2026-12-27.

**Data:** *synthetic* means generated signals or an artificial board. It shows what the software does, never how well it works with a real board or real eyes.

| ID | Test | Status | Data |
|---|---|---|---|
| G-01 | Keyboard and focus | **PASS** | Browser emulation |
| G-02 | Names for screen readers | **PASS** | Browser emulation |
| G-03 | Real screen reader | **NOT TESTED** | Person needed |
| G-04 | Contrast | **PASS** | Browser emulation |
| G-05 | Large text and zoom | **PASS** | Browser emulation |
| G-06 | Reduced motion | **PASS** | Browser emulation |
| G-07 | Touch targets | **PASS** | Browser emulation |
| G-08 | Phone and tablet layout | **PASS** | Browser emulation |
| G-09 | Scanning on a phone | **PASS** | Browser emulation |
| G-10 | Speech in this browser | **PASS** | No signal data |
| G-11 | Real phone or tablet | **NOT TESTED** | Device needed |
| G-12 | People who would use it | **BLOCKED** | Person needed |

### G-01: Keyboard and focus

- **Objective:** Usable without a mouse
- **Preconditions:** None
- **Procedure:** Skip link, screens, dialogs
- **Expected:** Focus visible, stays in dialogs, returns
- **Actual:** As expected
- **Status:** PASS
- **Data:** Browser emulation
- **Evidence:** [chrome_run_1.txt](evidence/chrome_run_1.txt), [chrome_run_2.txt](evidence/chrome_run_2.txt), [chrome_run_3.txt](evidence/chrome_run_3.txt)
- **Environment:** E1

### G-02: Names for screen readers

- **Objective:** Every control has a name
- **Preconditions:** None
- **Procedure:** Automatic check of all screens and sections
- **Expected:** No nameless control
- **Actual:** None found
- **Status:** PASS
- **Data:** Browser emulation
- **Evidence:** [chrome_run_1.txt](evidence/chrome_run_1.txt), [chrome_run_2.txt](evidence/chrome_run_2.txt), [chrome_run_3.txt](evidence/chrome_run_3.txt)
- **Environment:** E1

### G-03: Real screen reader

- **Objective:** Understandable when heard
- **Preconditions:** NVDA or Narrator and a person
- **Procedure:** -
- **Expected:** -
- **Actual:** Not executed
- **Status:** NOT TESTED
- **Data:** Person needed
- **Evidence:** -
- **Environment:** E1

### G-04: Contrast

- **Objective:** Readable text
- **Preconditions:** Light and dark, standard and high contrast
- **Procedure:** Automatic check
- **Expected:** No problem
- **Actual:** None found. Windows contrast themes not tested
- **Status:** PASS
- **Data:** Browser emulation
- **Evidence:** [chrome_run_1.txt](evidence/chrome_run_1.txt), [chrome_run_2.txt](evidence/chrome_run_2.txt), [chrome_run_3.txt](evidence/chrome_run_3.txt)
- **Environment:** E1

### G-05: Large text and zoom

- **Objective:** Nothing cut off
- **Preconditions:** Largest text; window sizes of 200 and 400 % zoom
- **Procedure:** Automatic check
- **Expected:** No problem
- **Actual:** None found
- **Status:** PASS
- **Data:** Browser emulation
- **Evidence:** [chrome_run_1.txt](evidence/chrome_run_1.txt), [chrome_run_2.txt](evidence/chrome_run_2.txt), [chrome_run_3.txt](evidence/chrome_run_3.txt)
- **Environment:** E1

### G-06: Reduced motion

- **Objective:** Respect the setting
- **Preconditions:** None
- **Procedure:** Switch it on
- **Expected:** Animations stop
- **Actual:** As expected
- **Status:** PASS
- **Data:** Browser emulation
- **Evidence:** [chrome_run_1.txt](evidence/chrome_run_1.txt), [chrome_run_2.txt](evidence/chrome_run_2.txt), [chrome_run_3.txt](evidence/chrome_run_3.txt)
- **Environment:** E1

### G-07: Touch targets

- **Objective:** At least 44 px
- **Preconditions:** Touch mode
- **Procedure:** Measure all controls and distances
- **Expected:** No small or overlapping control
- **Actual:** None found
- **Status:** PASS
- **Data:** Browser emulation
- **Evidence:** [chrome_run_1.txt](evidence/chrome_run_1.txt), [chrome_run_2.txt](evidence/chrome_run_2.txt), [chrome_run_3.txt](evidence/chrome_run_3.txt)
- **Environment:** E1

### G-08: Phone and tablet layout

- **Objective:** Fits 13 window sizes
- **Preconditions:** 320 to 1920 px
- **Procedure:** All screens and sections
- **Expected:** No sideways scrolling or cut text
- **Actual:** No layout problem found. Some runs stopped early because of MT-07 and passed on repetition
- **Status:** PASS
- **Data:** Browser emulation
- **Evidence:** [chrome_run_1.txt](evidence/chrome_run_1.txt), [chrome_run_2.txt](evidence/chrome_run_2.txt), [chrome_run_3.txt](evidence/chrome_run_3.txt)
- **Environment:** E1

### G-09: Scanning on a phone

- **Objective:** Highlight stays in sight
- **Preconditions:** Touch mode
- **Procedure:** Scan the keyboard
- **Expected:** Always visible
- **Actual:** As expected
- **Status:** PASS
- **Data:** Browser emulation
- **Evidence:** [chrome_run_1.txt](evidence/chrome_run_1.txt), [chrome_run_2.txt](evidence/chrome_run_2.txt), [chrome_run_3.txt](evidence/chrome_run_3.txt)
- **Environment:** E1

### G-10: Speech in this browser

- **Objective:** Voices exist
- **Preconditions:** None
- **Procedure:** List voices
- **Expected:** At least one
- **Actual:** 22 voices, 3 of them installed in Windows
- **Status:** PASS
- **Data:** No signal data
- **Evidence:** [real_speech_engine.txt](evidence/real_speech_engine.txt)
- **Environment:** E1

### G-11: Real phone or tablet

- **Objective:** Works in the hand
- **Preconditions:** A device
- **Procedure:** -
- **Expected:** -
- **Actual:** None available
- **Status:** NOT TESTED
- **Data:** Device needed
- **Evidence:** -
- **Environment:** E1

### G-12: People who would use it

- **Objective:** Usable and not tiring
- **Preconditions:** A planned study
- **Procedure:** -
- **Expected:** -
- **Actual:** Not part of this mission
- **Status:** BLOCKED
- **Data:** Person needed
- **Evidence:** -
- **Environment:** E1

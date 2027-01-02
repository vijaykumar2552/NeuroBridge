# NeuroBridge execution tracker

| | |
|---|---|
| Date | 2027-01-01, 23:10 India time |
| Purpose | First answer to the lead's six-developer execution prompt: all 54 tasks, first tasks, screens, handovers, stages, risks |
| Basis | Working folder at 23:10 compared with the fingerprint of the [G0 audit](../quality/NEUROBRIDGE_G0_AUDIT.md). **The code is being changed at this moment** |
| Status | **PROPOSED.** No task is released, no decision approved |
| All fields of every task | `docs/team/NEUROBRIDGE_TASK_TRACKER.csv`: original words of the directive, files, evidence, missing part, dependencies, acceptance, tests, risk, status. Opens in Excel |

## 1. Result

**S0 is blocked.** Six names, the licence and the approvals are still missing. New since the audit: the program is no longer the audited one. Another session is rebuilding navigation and screens. It matches much of section 10 of the prompt, but runs before the baseline.

| Measured at 23:10 | Result |
|---|---|
| Files of the audited program that changed | 9: `App.tsx`, `types.ts`, `index.css`, `ui.tsx`, `Sidebar.tsx`, `DashboardView.tsx`, `SessionAnalyticsView.tsx`, `storage.ts`, `controlCenter.test.ts`; and new files |
| Signal path, recognition, command gate, calibration, speech, READ, WRITE, HELP | **Unchanged**, checksums equal |
| Types, unit tests | Passed; 395 of 395 |
| Browser tests | **Not repeated**: a result would describe a state that no longer exists a minute later. The 170 of 170 belong to the audited code |

**Status now** in section 2:

| Word | Meaning | Tasks |
|---|---|---|
| VERIFIED | The owner has shown every condition of acceptance | **0** |
| TESTED | Its tests pass on the present code | 6 |
| IMPLEMENTED | Exists, but needs the browser tests again or a check by its owner | 19 |
| PARTLY IMPLEMENTED | A named part is missing | 21 |
| NOT STARTED | Does not exist | 5 |
| BLOCKED | Waits for something outside | 3 |

The states of Annex N stay as they were (25 built, 21 partly, 5 open, 3 blocked). No task moved between them.

## 2. All 54 tasks

"Waits for" names tasks and decisions; S0 comes before all of them. Evidence, missing part and condition of acceptance: [work plan](NEUROBRIDGE_WORK_PLAN.md), section 3, and the CSV file.

### 2.1 A1: Hardware and acquisition

| Task | Files | Annex N | Status now | Waits for |
|---|---|---|---|---|
| A1-T01 Audit | `docs/hardware`, `NEUROBRIDGE_RESEARCH_EVIDENCE_REGISTER.md` | Partly | PARTLY IMPLEMENTED | D-027 |
| A1-T02 Connection | `npgLiteConnection.ts`, `useNpgLite.ts`, `NpgLitePanel.tsx`, `DeviceView.tsx` | Built | IMPLEMENTED | Board; lead agrees to the bench test |
| A1-T03 Acquisition | `npgLiteProtocol.ts`, `npgLiteConnection.ts`, `validation.ts` | Built | TESTED | Board |
| A1-T04 Metadata | `npgLiteProtocol.ts`, `recording.ts`, `recordingExport.ts` | Partly | PARTLY IMPLEMENTED | D-039; A3 |
| A1-T05 Buffers | `ringBuffer.ts`, `long-session.ts` | Partly | PARTLY IMPLEMENTED | None |
| A1-T06 Recovery | `npgLiteConnection.ts`, `useNpgLite.ts` | Partly | PARTLY IMPLEMENTED | None |
| A1-T07 Proof **(first)** | `npgLite.test.ts`, `npgLiteHardware.test.ts` | Partly | PARTLY IMPLEMENTED | Board; B-02 |

### 2.2 A2: Signal processing and graphs

| Task | Files | Annex N | Status now | Waits for |
|---|---|---|---|---|
| A2-T01 Audit | `NEUROBRIDGE_ARCHITECTURE.md`, `EOG_GRAPH_ACCURACY_REPORT.md` | Built | IMPLEMENTED | None |
| A2-T02 Input check | `validation.ts` | Built | TESTED | None |
| A2-T03 Filters **(first)** | `filters.ts`, `eogSignalProcessing.ts` | Built | TESTED | Four fixtures |
| A2-T04 Quality | `quality.ts`, `qualityGauge.ts` | Partly | PARTLY IMPLEMENTED | D-032; bench data of A1 |
| A2-T05 Graphs | `WaveScope.tsx`, `trace.ts`, `strip.ts`, `EogWaveformCanvas.tsx`, `signalView.ts` | Built | IMPLEMENTED | D-037 for the owner |
| A2-T06 Interaction | `MeasurePanel.tsx`, `useSignalView.ts`, `SignalMonitorView.tsx` | Built | IMPLEMENTED | D-037 |
| A2-T07 Speed | `strip.ts`, `performance.ts` | Built | IMPLEMENTED | A1-T05 |
| A2-T08 Proof | `schemas/fixtures/v1` | Partly | PARTLY IMPLEMENTED | A2-T03 |

### 2.3 A3: Data, recording and analytics

| Task | Files | Annex N | Status now | Waits for |
|---|---|---|---|---|
| A3-T01 Inventory | `NEUROBRIDGE_DATASET_SUITABILITY_MATRIX.md` | Built | IMPLEMENTED | D-026 |
| A3-T02 Readers | `recordingExport.ts`, `FileQuestionForm.tsx` | Partly | PARTLY IMPLEMENTED | None for D04, D05 |
| A3-T03 Data check | `recordingExport.ts`, `sampleTimes.ts` | Partly | PARTLY IMPLEMENTED | A3-T02 |
| A3-T04 Recording | `recording.ts`, `recordingStore.ts`, `recordingExport.ts`, `useRecordings.ts`, `RecordingsView.tsx`, `RecordingsCard.tsx` | Built | IMPLEMENTED | None |
| A3-T05 Annotation | `schemas/v1` | Partly | PARTLY IMPLEMENTED | A3-T02 |
| A3-T06 Segments **(first)** | None | Open | NOT STARTED | A3-T02 |
| A3-T07 Splits **(first)** | None | Open | NOT STARTED | A3-T06 |
| A3-T08 Analytics | `sessionReport.ts`, `SessionAnalyticsView.tsx` | Partly | PARTLY IMPLEMENTED | A3-T03 |
| A3-T09 Handover to B1 | None | Blocked | BLOCKED | D-026; A3-T05, T07 |

### 2.4 B1: Recognition and learning

| Task | Files | Annex N | Status now | Waits for |
|---|---|---|---|---|
| B1-T01 Requirements | `schemas/v1`, `NEUROBRIDGE_DATA_CONTRACT.md` | Built | IMPLEMENTED | First measurement |
| B1-T02 Datasets | `NEUROBRIDGE_DATASET_SUITABILITY_MATRIX.md` | Built | IMPLEMENTED | D-026 |
| B1-T03 Preparation | None | Open | NOT STARTED | A2-T03 |
| B1-T04 Features | None | Open | NOT STARTED | B1-T03 |
| B1-T05 First models | None | Blocked | BLOCKED | A3-T09; D-016, D-017 |
| B1-T06 Temporal models | None | Blocked | BLOCKED | D-019 |
| B1-T07 Recognition | `streamingRecognizer.ts`, `gestureCalibration.ts` | Built | TESTED | B1-T05 for the model |
| B1-T08 Safety **(first)** | `streamingRecognizer.ts`, `commandGate.ts` | Partly | PARTLY IMPLEMENTED | Lead for every change of the gate |
| B1-T09 Evaluation | `bench.ts`, `scenarios.ts`, `recognitionReport.ts` | Partly | PARTLY IMPLEMENTED | A3-T07 |
| B1-T10 Delivery | `schemas/v1` | Open | NOT STARTED | B1-T05; D-018, D-020 |

### 2.5 B2: Communication

| Task | Files | Annex N | Status now | Waits for |
|---|---|---|---|---|
| B2-T01 Audit | `UI_PRODUCT_FEATURE_INVENTORY.md` | Partly | PARTLY IMPLEMENTED | Tagged baseline |
| B2-T02 Frame | `App.tsx`, `navigation.ts`, `Sidebar.tsx`, `Finder.tsx`, `DashboardView.tsx`, `SignalBar.tsx`, `SourceState.tsx` | Built | IMPLEMENTED | D-039 |
| B2-T03 READ | `ReadModeView.tsx`, `ReadTabs.tsx`, `PhraseBoard.tsx` | Partly | PARTLY IMPLEMENTED | Lead: does "go on at the sentence" count as pause? Recommended: yes |
| B2-T04 Speech | `useSpeech.ts`, `SpokenNotice.tsx` | Built | IMPLEMENTED | D-036 |
| B2-T05 WRITE | `WriteModeView.tsx`, `communications.ts` | Built | IMPLEMENTED | None |
| B2-T06 HELP | `HelpModeView.tsx`, `HelpPhraseForm.tsx`, `PhraseLibraryView.tsx` | Built | IMPLEMENTED | Wish of users or of the supervisor |
| B2-T07 Eye control **(first)** | `react.tsx`, `useScan.ts`, `PhraseBoard.tsx` | Partly | PARTLY IMPLEMENTED | Lead: words about safety |
| B2-T08 Feedback | `SignalBar.tsx`, `SignalEdge.tsx`, `Toaster.tsx` | Built | IMPLEMENTED | None |
| B2-T09 Accessibility | `audit.js`, `touch-audit.js`, `ui.tsx` | Partly | PARTLY IMPLEMENTED | B3 |
| B2-T10 Speed | `responsiveness.ts`, `performance.ts` | Built | IMPLEMENTED | A2-T07 |
| B2-T11 Proof | `e2e.ts` | Built | IMPLEMENTED | B2-T07 |

### 2.6 B3: Calibration and accessibility

| Task | Files | Annex N | Status now | Waits for |
|---|---|---|---|---|
| B3-T01 Audit | `calibration.ts`, `gestureCalibration.ts` | Partly | PARTLY IMPLEMENTED | None |
| B3-T02 Steps | `CalibrationView.tsx`, `calibrationState.ts` | Built | IMPLEMENTED | None |
| B3-T03 Resting level | `calibration.ts` | Built | TESTED | D-025, D-027 |
| B3-T04 Quality | `calibration.ts`, `calibrationState.ts` | Built | TESTED | D-025 |
| B3-T05 Profiles | `calibrationFiles.ts`, `calibration.ts`, `CalibrationSection.tsx` | Partly | PARTLY IMPLEMENTED | D-039 |
| B3-T06 Adaptation | `calibrationState.ts` | Partly | PARTLY IMPLEMENTED | Lead |
| B3-T07 Settings | `AccessibilitySection.tsx`, `TimingSection.tsx`, `appearance.ts` | Built | IMPLEMENTED | None |
| B3-T08 Storage | `storage.ts`, `calibrationFiles.ts` | Built | IMPLEMENTED | None |
| B3-T09 Proof **(first)** | `gestureCalibration.test.ts`, `storage.test.ts` | Partly | PARTLY IMPLEMENTED | D-012; B1 |
## 3. The six developers

| Who | Responsible for | First task | Finished when | Must not |
|---|---|---|---|---|
| **A1** | Board, connection, samples. Hands the **state of the connection** to B2 | **A1-T07**: recorded bytes of the real board as a fixture. Needs the board at the bench, no person | One frame decoded by hand; the parser agrees in every value | Touch electrodes or wiring; call a cable connection fit for people |
| **A2** | Checking, filtering, quality, drawing of graphs (D-037). Hands the **signal quality** to B2 | **A2-T03**: the same filter in Python | Within 1e-6 on all four fixtures, also after a gap | Change the filter of the application |
| **A3** | Data, recordings, origin, permission, splits | **A3-T06 and T07**: windows and splits, tried with generated data | A planted leak of a person, session or window is refused | Use a data set without permission; invent labels |
| **B1** | Recognition and its errors | **B1-T08**: idle test for D-034 | Table of false commands per hour **and** missed movements for each option | Change the command gate; train a network now |
| **B2** | READ, WRITE, HELP, speech, screens | **B2-T07**: close both gaps of F-18 | Two browser tests that fail before and pass after the repair | Start a second redesign; change safety words alone |
| **B3** | Calibration, personal settings, accessibility | **B3-T09** with B1: split of `gestureCalibration.ts` | No line of logic changed; benchmark equal in every number | Let limits change by themselves |

A1 needs the board. If it is not at hand, A1 begins with **A1-T06**, the repair of Reconnect, which needs only the artificial device.

## 4. Handovers

![Who hands over what](../architecture/diagrams/handovers.svg)

| From, to | Shape | Today |
|---|---|---|
| A1 to A2, A3 | `raw-eog-sample`, `session-info` | Works inside the application |
| **A1 to B2** | `device-status`, proposal 1.2.0 (D-039) | Screen reads the internal state. Keep it until D-039 |
| A2 to B1 and gate | `processed-eog-sample`, `signal-quality-report` | Works |
| **A2 to B2** | `signal-quality-report`, exists in 1.1.0 | Works inside. Needs a test at the boundary |
| A3 to B1 | `dataset-manifest` | **Missing**, D-026 |
| B3 to B1 | `calibration-profile` | Works. Needs a test at the boundary |
| B1 to gate | `recognition-event` | Works |
| Gate to B2 | `communication-command` | Works. The only way to a command |

Dependencies between tasks: column "Waits for" in section 2. Order of merging: [ownership and merge plan](../integration/NEUROBRIDGE_OWNERSHIP_AND_MERGE_PLAN.md).

## 5. Shared files

The list of the ownership plan stays valid. The redesign adds three files without an owner. Proposal:

| New file | Owner | Why |
|---|---|---|
| `src/navigation.ts` | Lead | Used by seven other files. Names of favourites are stored, so they must not change |
| `src/utils/recognitionReport.ts` | A3 | Calculates errors. B1 must not write the exam for its own recogniser |
| `src/utils/recordingLook.ts` | A3 | Part of recordings |

The redesign also changes `App.tsx`, `types.ts` and `storage.ts`, which belong to the lead. **The lead must read these three before the baseline.**

## 6. Screens

Basis: the [feature inventory](../UI_PRODUCT_FEATURE_INVENTORY.md) and the [navigation plan](../UI_PRODUCT_ARCHITECTURE.md) of the redesign, compared with the code. The prompt names eight groups; the code has seven, because Eye Control and Calibration are one. Recommendation: **keep seven**. Two groups would share four entries.

| Group | Entries in the code | Judgement |
|---|---|---|
| Communication | Dashboard, Read, Write, Help, Quick Needs, Phrase Library (new), Session History | First in the list, as asked |
| Eye Control (with calibration) | Calibration, Gesture Configuration, Timing & Scanning, Calibration Management | Good |
| Signal Lab | EOG Control Centre, Signal Monitor, Signal Visualizer, FFT Visualizer, Processing Lab, Signal Configuration | Good |
| Recording & Data | Recordings (new), Session Analytics, Data & Storage | Good |
| AI & Recognition | Recognition (new) with overview, confidence, errors, method | The screen says "There is no trained AI model". **The heading says "AI"** and promises more. Recommendation: "Recognition" until a model exists |
| Accessibility | Accessibility & Display, Communication Settings | Good |
| Device & Settings | Device, Hardware Centre, Settings, Advanced Settings, three sections | Good |

**Which screens work by eye:** Dashboard, Read with Quick Needs, Write and Help. On all others a double blink leads home; the rest needs mouse, touch, keyboard or a helper. The Phrase Library says so itself and points to Quick Needs.

| Wish of the prompt | State |
|---|---|
| Groups that fold, active entry, search, favourites, recently used | In the code, unit tested. Browser tests to come |
| Navy navigation, cyan and lavender, light and dark, phone width | In the code. Contrast and widths must be measured again |
| No entry that leads nowhere | True: a unit test demands an entry for every screen |
| READ: speak, stop, go on at the sentence | There |
| READ: **pause** inside a sentence | Missing. Browsers pause voices unreliably. Recommended: "go on at the sentence" counts as pause (B2-T03) |
| WRITE, HELP, own phrases | There |
| **Confirmation before sending** | NeuroBridge sends nothing. It asks before **speaking**. Requests ask always; other phrases can be set to speak at once. Gap for eye control: F-18 |
| Strength of pain, a short way to yes or no in HELP | Missing, B2-T06. Ask users or the supervisor first |
| Freely arranged Dashboard | Missing. Not recommended now: for eye control a fixed order is safer |
| Model information | Only "none". Correct |
| Results, alarms, accuracy that do not exist | None found in Recognition and Phrase Library, which were read completely. Error numbers appear only for the simulator and say so |

**No second redesign.** The running one covers the wish. B2 takes it over, checks it and closes the gaps above.

## 7. Where prompt and specification differ

| Prompt | Apply | Why |
|---|---|---|
| Wait for approval before work on the program | The running redesign must come to an end and be frozen | It changes files of the lead while the baseline is open |
| Eight groups | Seven | Section 6 |
| First tasks without condition | The board decides about A1-T07 | Section 3 |
| Phase 2, all six at the same time | After the split only | `gestureCalibration.ts` has two owners |
| Phase 5, polish after integration | The redesign comes **before** the baseline instead | It is under way. Starting from the old screens would throw work away |
| Status words of sections 3 and 15 | Those of section 1 here | The prompt has two lists; this one joins them |

## 8. Decisions

The [register](../decisions/NEUROBRIDGE_OPEN_DECISIONS_AND_APPROVALS.md) is the authority. **Nothing is approved.**

| Needed | Decision | Recommended |
|---|---|---|
| For S0 | D-001 specification | Approve |
| | D-002 licence | **Blocked**: rights first, then MIT or Apache-2.0 |
| | D-003 starting state | The state **after** the redesign is frozen and everything has run again |
| | D-012 split | Yes |
| | D-013 people | **Blocked**: six names and a deputy |
| For S1 | D-037 graph files, D-038 names, D-039 contract 1.2.0 | Yes to all three |
| Limits | 4 h and 10 %, 20 trials, 10 h idle test | Approve before the tests run |
| First tasks | F-18 and its safety words; what counts as pause | Close both gaps; section 6 |
| Outside | D-026 data, D-027 manufacturer | **Send both letters now** |

## 9. Readiness for S0

| Condition | State |
|---|---|
| Program frozen and identified | **No.** Was done at 22:30, now out of date |
| All tests on exactly this program | **No.** Types and unit tests only |
| Owners and order of merging | Proposed; three new files in section 5 |
| Contract and decisions | Recorded, not approved |
| Six people and the safety rules confirmed | **No** |
| Conditions for the first tasks | Proposed |

**Verdict: BLOCKED.**

## 10. Order of the phases

No dates: they depend on how many hours the six have, which nobody has stated. Each phase opens with the approval of the lead.

| Phase | Work | Opens when | Ends when |
|---|---|---|---|
| 0 Audit | This document | | Lead has read it |
| 1 Readiness, S0 | Freeze the redesign, all tests, decisions, names, commit, tag | Lead approves | One tagged commit, tested |
| 2 Development, S1 and S2 | Split first. Then the first tasks side by side | S0 done | First tasks accepted |
| 3 Modules, S2 | Remaining tasks of each developer | First task accepted | Reports with evidence |
| 4 Integration, S3 and S4 | Lead joins one branch at a time | Reports accepted | Complete path with simulator and artificial device |
| 5 Polish | Gaps of section 6, screen reader, real phone | S4 | Notes of a person, pictures in all themes |
| 6 Validation, S5 | [Release checklist](../quality/NEUROBRIDGE_RELEASE_ACCEPTANCE_CHECKLIST.md) | Phase 5 | Decision of the lead |

B1-T05, T06 and T10 and A3-T09 do not fit into this order. They wait for data. **The platform can be finished without a trained model**, with the recogniser it has.

## 11. Risks and obstacles

| Risk | Effect | Answer |
|---|---|---|
| Two sessions, or session and team, change the same files | Work is lost, tests prove nothing | One freeze, then one owner for each file |
| All work lies in one folder and is not committed | **A broken disk loses everything since the first commit** | Baseline as soon as possible; until then a copy of the folder on another disk |
| Natural blinks choose (D-034, F-17) | Words are spoken that nobody meant | B1-T08; no use by a person |
| F-18, still open | One blink speaks | B2-T07 |
| Manufacturer does not answer | No recording of people, no microvolts | Send the letter now; work with artificial signals goes on |
| No permitted data | No model | Recogniser with limits stays |
| `diagnosis.test.ts` under load, speed test near its limit | A red test without a defect, or a defect taken for load | Repair the first one; give the second one room by faster drawing, not by a higher limit |
| "AI" on the screen | People trust a model that does not exist | Section 6 |

## What this document does not prove

Of the new screens, Recognition and Phrase Library were read; Recordings, Finder and the Dashboard only in part. None was seen in a browser. No browser test, build or contract check ran on the changed program. Nothing was tried with the real board, a real eye signal or a person.

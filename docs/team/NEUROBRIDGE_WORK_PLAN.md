# NeuroBridge work plan

| | |
|---|---|
| Date | 2027-01-01 |
| Purpose | Compares each task of the project lead's execution directive with what exists, and says what each developer does next |
| Basis | Code in the working folder on 2027-01-01, 22:30, with the fingerprint in the [G0 audit](../quality/NEUROBRIDGE_G0_AUDIT.md). Not committed |
| Status | **PROPOSED.** Implementation starts after the project lead releases it |

Owners, limits and what has to be shown for each module are in the [team handoff](NEUROBRIDGE_TEAM_RESPONSIBILITY_AND_HANDOFF.md). This plan does not repeat them.

## 1. Result

Most of the application is already built. The work of the six is mainly to **prove, close gaps, and create what is missing around it**: the data pipeline, the evaluation, and the Python side. Nobody rebuilds a working part.

| Word in this plan | Meaning |
|---|---|
| **Built** | Exists and has automatic tests, with generated signals or an artificial device. Task: check it against the directive, report gaps. Do not rewrite |
| **Partly** | Something exists; the missing part is named |
| **Open** | Does not exist |
| **Blocked** | Cannot be finished correctly before something outside the module is answered |

"Built" never means proven with real eye signals. None exist.

## 2. Where the directive and the contracts differ

Until the lead decides otherwise, the middle column applies.

| Directive | Apply this | Why |
|---|---|---|
| Labels `LEFT`, `DOUBLE_BLINK`, `NO_EVENT` | `left`, `double_blink`, `no_event`, as in the contract | Different spelling gives labels that never match (F-07) |
| `UNKNOWN` as result of recognition | `uncertain` | The contract has this word, and the gate refuses it |
| `UNKNOWN`, `UNUSABLE_RECORDING` as annotations | `other`; an unusable recording is left out of the manifest, with the reason in the report | An unusable recording is not a movement. A new label needs a contract change |
| `IntentEvent` | No new shape. Intent = a recognition event that the command gate let through = `communication-command` | Two shapes for one thing drift apart |
| `RawSample`, `ProcessedSignal`, `SessionMetadata` | `raw-eog-sample`, `processed-eog-sample`, `session-info` | Same things, existing names |
| `DeviceStatus`, outcome of an action | `device-status`, `movement-record` in the [proposal 1.2.0](../contracts/NEUROBRIDGE_CONTRACT_1_2_0_PROPOSAL.md), D-039 | Needed for the complete path in PL-T04 |
| Gates G0 to G5 | Call them **stages S0 to S5** | G1 to G14 are already the automatic checks |
| Long branches such as `feature/a1-acquisition` | Short branches such as `a1/reconnect-usb`, one purpose each | Six long branches meet only at the end, and then all conflicts at once |
| B1 builds duplicate prevention and refractory time | B1 measures and proposes; the code is in the command gate of the lead (D-014) | A team must not loosen its own lock |
| B3 delivers calibration to A2 | B3 delivers limits to **B1**. A2 tells B3 when filters change, because that makes a calibration invalid | Calibration does not change the filters |
| B2 gives "command feedback" to B1 | Only as written requirements and counts, never at run time | Otherwise recognition and screens depend on each other in a circle |
| 1D CNN and other temporal models | Not now (D-019) | No cleared data with enough people |
| Final status COMPLETE | Needs the evidence of the module. Say also VERIFIED or only IMPLEMENTED | Finished code is not proven code |

Two handovers are missing in the table of the directive: **A1 to B2** (state of the connection, for the screen) and **A2 to B2** (signal quality, for the screen and the gate).

## 3. State of every task

All 54 tasks, checked one by one on 2027-01-01 against the code with the fingerprint in the [G0 audit](../quality/NEUROBRIDGE_G0_AUDIT.md): 25 built, 21 partly, 5 open, 3 blocked. G1 to G14 are the checks of the [integration standard](../integration/NEUROBRIDGE_INTEGRATION_STANDARD.md), section 12; B-01 to B-12 those of the [release checklist](../quality/NEUROBRIDGE_RELEASE_ACCEPTANCE_CHECKLIST.md). The responsible developer is in the number of the task.

**Numbers that are proposals** and need the lead's approval with this plan: 4 h and 10 % for the long run, 20 trials for Reconnect and for stopping speech, 10 h for the idle test.

**First task of each developer:** A1-T07, A2-T03, A3-T07 (with T06), B1-T08, B2-T07, B3-T09.

### 3.1 A1: Hardware and acquisition

| Task | State | Exists, evidence | Missing |
|---|---|---|---|
| A1-T01 Audit | Partly | Protocol research, two USB bench reports | Amplification, input range, electrical safety, order and direction of inputs |
| A1-T02 Connection | Built | USB and Bluetooth, time limits, cancelling. Unit: connection tests; browser: refused, taken and unknown ports | Bluetooth with a real board |
| A1-T03 Acquisition | Built | Order, time, lost and damaged samples. Unit: counter tests, whole path with nine signals | Real rate over at least 10 minutes |
| A1-T04 Metadata | Partly | Unit, rate, offset, routing in both files | Packet counter and answer of the board in a recording (known issue 21) |
| A1-T05 Buffers | Partly | Bounded buffers; 8 minutes at six inputs with steady memory; 1 hour of data without a picture | Hours with the complete application |
| A1-T06 Recovery | Partly | Loss is reported, simulator never steps in. Browser: pulled cable, silence, overflow | **Reconnect** after a pulled cable (known issue 13) |
| A1-T07 Proof | Partly | Tests with artificial bytes | Recorded bytes of the real board as fixture |

| Task | Needs | Output, accepted when | Tested by | Risk |
|---|---|---|---|---|
| A1-T01 | D-027 | Report in which every value names its source or says "unknown" | Second reader checks each source | An assumption becomes a fact |
| A1-T02 | Board; lead agrees to the bench test | Bluetooth bench report of 10 minutes without electrodes | G2, G10, G14 | Works only with the artificial device |
| A1-T03 | Board | Rate with its uncertainty; received + lost = expected by the counter | G2, B-06, B-07 | Samples skipped by the firmware stay invisible (known issue 19) |
| A1-T04 | D-039; A3 | New fields written and read back; old files still open | G2, G3, G4 | Change of the file form breaks old recordings |
| A1-T05 | None | 4 h with artificial device: memory in the last hour at most 10 % above the first; 0 samples lost without notice | Long-run script with a report | Growth shows only after hours |
| A1-T06 | None | Reconnect works in 20 of 20 trials with the artificial device; eye control is off afterwards until switched on | G10, new test first | Commands from an old connection |
| A1-T07 | Board; B-02 | Raw bytes + expected samples + set-up note; parser agrees in every value | G2, G3, G4 | Fixture made with the parser that it is to test. Decode one frame by hand |

### 3.2 A2: Signal processing and graphs

| Task | State | Exists, evidence | Missing |
|---|---|---|---|
| A2-T01 Audit | Built | Three filter chains documented (F-05); graph audit with 20 faults | Check by the owner |
| A2-T02 Input check | Built | Unit: bad samples, gaps, pauses | Nothing known |
| A2-T03 Filters | Built | Notch and low-pass (D-009). Unit: hum, pass band, start | Same filter in Python |
| A2-T04 Quality | Partly | Noise, hum, drift, unrest, loss, clipping, flat line. Unit: each fault by itself | Limits proven for counts (F-03) |
| A2-T05 Graphs | Built | Both channels, raw and filtered, axes, markers, replay. Same samples as the Chords plotter: 11,922 of 11,922 | A real recording |
| A2-T06 Interaction | Built | Pause, back, measuring marks, comparison. Browser tests | Nothing known |
| A2-T07 Speed | Built | 30 pictures per second; main thread 27 %; sample to picture 84 ms (median) | Hours; the weakest computer in use |
| A2-T08 Proof | Partly | Four fixtures | Fixture test in Python |

| Task | Needs | Output, accepted when | Tested by | Risk |
|---|---|---|---|---|
| A2-T01 | None | Owner confirms or corrects the list | Reading | Two documents say different things |
| A2-T02 | None | Boundary test for `processed-eog-sample` | G2, G4 | None known |
| A2-T03 | Four fixtures | Python agrees within 1e-6 on all four, also after a gap | G6 | Somebody "improves" the filter: calibrations become invalid |
| A2-T04 | D-032; bench data of A1 | Measuring plan, then limits with their data | G2, G7 | Good signals refused, or bad ones accepted |
| A2-T05 | D-037 for the owner | Graph equals samples: difference 0 | Tests of `trace` and `strip`; G10 | Drawing changed by two people |
| A2-T06 | D-037 | Stopping or moving never changes a sample | G10 | None known |
| A2-T07 | A1-T05 | Same numbers after 4 h, at most 10 % worse | Long run with A1 | Measured on a fast laptop only |
| A2-T08 | A2-T03 | `pytest` passes with all fixtures | G2, G6 | Tolerance raised so that it passes |

### 3.3 A3: Data, recording and analytics

| Task | State | Exists, evidence | Missing |
|---|---|---|---|
| A3-T01 Inventory | Built | [Dataset matrix](../research/NEUROBRIDGE_DATASET_SUITABILITY_MATRIX.md), nine sources | Answers about rights |
| A3-T02 Readers | Partly | The application reads CSV and asks for a missing rate | Python readers and manifests |
| A3-T03 Data check | Partly | Times, holes and rate in the application; manifests by schema | Duplicates, labels, class balance |
| A3-T04 Recording | Built | Start, stop, storage, recovery, CSV, JSON. Unit and browser tests for saving, recovery and export | Two channels only (F-11) |
| A3-T05 Annotation | Partly | Shape in the contract | A way to annotate; check by a second person |
| A3-T06 Segments | Open | None | All |
| A3-T07 Splits | Open | Rule D-028; schema refuses a person in two parts | The program |
| A3-T08 Analytics | Partly | Session analytics in the application | Reports about datasets |
| A3-T09 Handover to B1 | **Blocked** | None | All |

| Task | Needs | Output, accepted when | Tested by | Risk |
|---|---|---|---|---|
| A3-T01 | D-026 | Every set says cleared, blocked or unclear, with the text of the licence | Second reader | Use without permission |
| A3-T02 | None for D04, D05 | Reader + manifest; checksum of the original unchanged | G3, G8 | Order or sign of channels exchanged |
| A3-T03 | A3-T02 | Each fault planted on purpose is found | G2 with planted faults | Faults are repaired silently |
| A3-T04 | None | Nothing to build | G2, G10 | 10 minutes and five recordings are the limit |
| A3-T05 | A3-T02 | 50 marks per class checked by a second person; agreement is stated | G3, G8 | One person marks what they expect |
| A3-T06 | A3-T02 | Every window names recording, person, session, start and end; no window twice | G2 with generated data | Windows overlap and cross a split |
| A3-T07 | A3-T06 | Same seed gives the same split; **a planted leak of a person, session or window is refused** | G2, G8 | Hidden leak flatters every later result |
| A3-T08 | A3-T03 | Report with people, sessions, movements per class, holes, unmarked parts | Counts equal the manifest | Number of windows is shown as number of people |
| A3-T09 | D-026; A3-T05, T07 | Manifest, labels, transforms; B1 reads it without asking | G3, G4, G8 | D04 and D05 do not name the people: practice only |

### 3.4 B1: Recognition and learning

| Task | State | Exists, evidence | Missing |
|---|---|---|---|
| B1-T01 Requirements | Built | Classes, output and refusal in the contract | Limits for false commands |
| B1-T02 Datasets | Built | Same matrix as A3 | Nothing |
| B1-T03 Preparation | Open | Real-time filter in TypeScript | Python chain |
| B1-T04 Features | Open | 12 features defined | Both programs |
| B1-T05 First models | **Blocked** | None | All |
| B1-T06 Temporal models | **Blocked** | None | All |
| B1-T07 Recognition | Built | Threshold recogniser with refusal. Unit: gestures, looks up and down, gaps | Loading a model |
| B1-T08 Safety | Partly | Refusal and gate; late movements are not used | Natural blinks (D-034), third blink (F-17) |
| B1-T09 Evaluation | Partly | Benchmark with the simulator, five seeds | Evaluation by person |
| B1-T10 Delivery | Open | Manifest shape | Model, export, parity |

| Task | Needs | Output, accepted when | Tested by | Risk |
|---|---|---|---|---|
| B1-T01 | First measurement | Lead sets limits in writing before the decisive test | Reading | Limit chosen after the result |
| B1-T02 | D-026 | Nothing to build | Reading | Written strokes taken for our gestures |
| B1-T03 | A2-T03 | Python and application give the same segments on the same recording | G6 | Training sees another signal than use |
| B1-T04 | B1-T03 | At least 20 segments; difference below 1e-5 | G6 | Order of features changes |
| B1-T05 | A3-T09; D-016, D-017 | Logistic regression first, others compared with the same split. Result **per person**, never windows drawn at random | G7, D-029 | A number from generated data is taken for proof |
| B1-T06 | D-019 | Not before the simple model has reached its limit | None | Effort without data |
| B1-T07 | B1-T05 for the model | Recogniser unchanged: benchmark equal | G2, G7 | Replacement before proof |
| B1-T08 | Lead for every change of the gate | Table for D-034, options (a) to (c): false commands per hour and missed movements | At least 10 h of generated signal without intention, fixed seeds | Fewer false commands bought with many missed ones. Show both |
| B1-T09 | A3-T07 | Program refuses a set without a split by person; gives trials, correct, wrong, missed, refused, minutes, delay | Tried with known answers | Average hides people for whom it fails |
| B1-T10 | B1-T05; D-018, D-020 | Both runtimes agree within 1e-5; over 50 ms counts as `uncertain` | G6, G13 | Export from scikit-learn is untested |

### 3.5 B2: Communication

| Task | State | Exists, evidence | Missing |
|---|---|---|---|
| B2-T01 Audit | Partly | This plan | Check of every screen by its new owner |
| B2-T02 Frame | Built | Navigation, connection, signal, eye control. Browser tests | Uses internal state of A1, not a contract shape |
| B2-T03 READ | Partly | Speak, stop, go on at the sentence, voice, faults. Browser tests | No pause inside a sentence |
| B2-T04 Speech | Built | Late events, double presses, silent voices and voices that never start are handled. Browser tests for each | Check by ear; online voices (D-036) |
| B2-T05 WRITE | Built | Keyboards, suggestions, undo, question before speaking. Browser tests | Nothing known |
| B2-T06 HELP | Built | Needs, pain or discomfort, own messages, question. Browser tests | Way to "yes or no"; strength of pain |
| B2-T07 Eye control | Partly | Four commands on all screens | F-18: open question without limit; speaks without question when set to "Nothing" |
| B2-T08 Feedback | Built | Highlight, decision with reason, spoken or not. Browser tests | Nothing known |
| B2-T09 Accessibility | Partly | Page check in four themes and four widths | Screen reader, real phone |
| B2-T10 Speed | Built | Browser: busiest screen below 60 % on a loaded computer | Weakest computer in use |
| B2-T11 Proof | Built | Browser tests for READ, WRITE, HELP with faults and cancelling | Tests for F-18 |

| Task | Needs | Output, accepted when | Tested by | Risk |
|---|---|---|---|---|
| B2-T01 | Tagged baseline | List of findings, each with a screen and steps | Reading, G10 | Redesign instead of audit |
| B2-T02 | D-039 | Screen can be fed with `device-status` examples | G3, G10 | Screen and board disagree about "connected" |
| B2-T03 | Lead: does "go on at the sentence" count as pause? Recommended: yes | Decision is written down | G10 | None known |
| B2-T04 | D-036 | 20 stops on a real computer: silence each time, nothing starts again | G10 and by ear | The artificial voice behaves better than a real one |
| B2-T05 | None | Nothing to build | G2, G10 | None known |
| B2-T06 | Wish of users or of the supervisor | Reached with the four commands; asks before speaking | G10 | HELP is taken for an alarm |
| B2-T07 | Lead: words about safety | Both gaps closed; two browser tests that fail before the repair | G10 | An open question is answered by a natural blink |
| B2-T08 | None | Nothing to build | G10 | More effects, slower choice |
| B2-T09 | B3 | Notes of a person for READ, WRITE, HELP with NVDA or Narrator | By a person, G11 | Automatic checks are taken for proof |
| B2-T10 | A2-T07 | Measured there | G10, G13 | The limit is close when the computer is busy |
| B2-T11 | B2-T07 | See B2-T07 | G10 | None known |

### 3.6 B3: Calibration and accessibility

| Task | State | Exists, evidence | Missing |
|---|---|---|---|
| B3-T01 Audit | Partly | F-03, known issues 11, 22 and 24 | List of every fixed limit with its origin |
| B3-T02 Steps | Built | Six measurements, progress, stop. Browser tests | Nothing known |
| B3-T03 Resting level | Built | Level, spread, drift, too little data. Unit: defects 1 and 4 | A real signal |
| B3-T04 Quality | Built | States and reasons; never confused with certainty of recognition | Limits checked with people (known issue 24) |
| B3-T05 Profiles | Partly | Limits, source, rate, filter, channels. Unit: every kind of mismatch | Boundary test; version of the filter |
| B3-T06 Adaptation | Partly | Advice to calibrate again; older profiles can be chosen | Nothing planned |
| B3-T07 Settings | Built | Timing, text, contrast, motion, questions. Browser tests | Nothing known |
| B3-T08 Storage | Built | Check, import, reset. Unit: calibration files, safe storage | Nothing known |
| B3-T09 Proof | Partly | Tests for invalid, noisy and incomplete calibration | Boundary test; split (D-012) |

| Task | Needs | Output, accepted when | Tested by | Risk |
|---|---|---|---|---|
| B3-T01 | None | Table: limit, unit, where used, reason or "not proven" | Second reader | Limits for microvolts are used for counts |
| B3-T02 | None | Nothing to build | G10 | None known |
| B3-T03 | D-025, D-027 | Nothing to build now | G2 | Unknown for people |
| B3-T04 | D-025 | Nothing to build now | G2 | Advice comes too early or too late |
| B3-T05 | D-039 | Real profile passes the contract; each foreign profile is refused with its reason | G3, G4 | Profile of another set-up is used |
| B3-T06 | Lead | **Limits never change by themselves** | A test that limits are equal after 1 h | Slow drift of limits lets noise through |
| B3-T07 | None | Nothing to build | G10, G11 | None known |
| B3-T08 | None | Nothing to build | G2 | None known |
| B3-T09 | D-012; B1 | Split: same tests, **benchmark equal in every number**, no cycle of imports | G1, G2, G5, G7 | Behaviour changes unnoticed |

### 3.7 Project lead

| Task | State | What is missing |
|---|---|---|
| PL-T01 Architecture | Built | Approval, D-001 |
| PL-T02 Contracts | Partly | D-039 |
| PL-T03 Dependencies | Built | The two handovers named in section 2 |
| PL-T04 Complete path | Partly | Works with the simulator. Recording the outcome of an action is missing in the contract |
| PL-T05 Performance | Partly | Time from movement to action and to speech, hours of use |
| PL-T06 Release | Open | [Release checklist](../quality/NEUROBRIDGE_RELEASE_ACCEPTANCE_CHECKLIST.md) |

## 4. Order of work

| Stage | Opens when | State |
|---|---|---|
| **S0** Baseline, the G0 of the directive | One tested commit with a tag; D-001, D-002, D-003, D-012, D-013 answered | **Blocked** |
| **S1** Interfaces | D-037 and D-039 answered; boundary test of every producer runs | Waits for S0 |
| **S2** Modules | First task of each developer (section 3) is finished with evidence | Waits for S1 |
| **S3** Ready to join | Consumer confirms the output of the producer | |
| **S4** Complete path | All cases in section 7 of the directive, with simulator and artificial device | |
| **S5** Release | Release checklist | |

After S0 these can run **at the same time**: A1 fixture, A2 Python filter, A3 segments and splits, B1 idle test, B2 repair of F-18. **One task must come before others:** the split of `gestureCalibration.ts` (B3 with B1). Until it is merged, nobody else changes that file.

Order of merging, shared files and dependencies: [ownership and merge plan](../integration/NEUROBRIDGE_OWNERSHIP_AND_MERGE_PLAN.md).

Letters for D-026 and D-027 do not wait for S0. They take the longest.

## 5. Measured, not promised

The directive asks for measurable acceptance. Limits exist for filters (1e-6), features (1e-5), tests (all pass) and the benchmark (not worse). **No limit exists yet** for false commands per hour, missed movements and time from movement to speech. First measure, then the lead sets the limit in writing, **before** the decisive test. A limit chosen after seeing the result proves nothing.

## 6. First answer of every developer

Section 13 of the directive asks for ten points. Points 3, 4, 5, 8 and 9 are prepared in section 3. Each developer checks them in the tagged code, corrects them, and adds the order of work and the tests. The lead then releases the first task.

# NeuroBridge open decisions and approvals

| | |
|---|---|
| Date | 2027-01-01 |
| Specification | 1.0.1, contract 1.1.0, both **proposed** |
| Authority | Which decisions are made, by whom, and what is still open |
| Replaces | NEUROBRIDGE_TECHNICAL_DECISION_REGISTER of version 1.0.0. All numbers are kept |

**The project lead has approved nothing yet.** Until an answer is entered in section 6, teams follow the recommendation in their own repository and change nothing in the original.

| State | Meaning |
|---|---|
| In force | The running program already works this way. The lead can still change it |
| Evidence complete | Tested or read from official sources. Only the approval is missing |
| Needs an answer | Cannot be settled by research. A person has to decide or to ask |
| Needs measuring | The value is a proposal until it has been measured |

## 1. What blocks what

| Decision | Blocks |
|---|---|
| D-001, D-002, D-003, D-012, D-013 | The start of both teams |
| D-026 | Any public test of left and right |
| D-027, and then D-025 | Microvolts, electrodes, recordings of people |
| D-031 | The first recording of a person |
| D-034 | Use without supervision, even as a trial |

## 2. Needed before the teams start

### The eight decisions of G0

**None is approved.** A recommendation is not a decision. Only an entry in section 6 is.

| ID | Recommended | State | What is missing |
|---|---|---|---|
| D-001 Specification | Approve 1.0.1 with contract 1.1.0 | Needs your explicit approval | Your answer |
| D-002 Licence | Apache-2.0, if the rights allow it | **Blocked** | First: who owns the rights, you, the six or the institution. Then your choice |
| D-003 Starting state | Commit and tag the audited state | Needs your explicit approval | Your answer; code must equal the fingerprint in the [G0 audit](../quality/NEUROBRIDGE_G0_AUDIT.md) |
| D-012 Split | Yes, as first change after the tag | Needs your explicit approval | Your answer |
| D-013 People | One person for each module, and a deputy | **Blocked** | Six names and a deputy |
| D-037 Graph files | A2 the drawing, B2 the pages | Needs your explicit approval | Your directive already names A2 for graph rendering. Confirm the list of files |
| D-038 Names | Names of the contract come first | Needs your explicit approval | Your directive already keeps the names of the contract. Confirm stages, branches and the other rows too |
| D-039 Contract 1.2.0 | Yes, after D-001 | Needs your explicit approval | Your answer, and the agreement of both teams. Does not hold up the start |

Approver of all: project lead.

### D-001: Is specification 1.0.1 with contract 1.1.0 binding?

| | |
|---|---|
| Options | Approve; approve with changes; refuse |
| Recommendation | Approve after reading the master specification and this register, then set `status` in `schemas/manifest.json` to `approved` |
| Reason | Both teams need one reference. All checks pass, see the [validation report](../quality/NEUROBRIDGE_SPECIFICATION_VALIDATION_REPORT.md) |
| Without a decision | Each team decides alone |
| State | **PENDING.** Needs an answer |

### D-002: Which licence does NeuroBridge get?

| | |
|---|---|
| Options | MIT; Apache-2.0, with a patent clause; GPL-3.0; closed |
| Recommendation | Apache-2.0, because of its rules for patents and contributions of six people. First ask the institution who holds the rights. MIT is a good choice too |
| Reason | All adopted packages permit both. GPL-3.0 would allow GPL code, but bind everybody who passes the program on |
| Without a decision | Nobody outside may reuse it; contributions are legally unclear |
| State | **PENDING.** Needs an answer |

| | MIT | Apache-2.0 |
|---|---|---|
| Others may use, change, sell | Yes | Yes |
| Others must keep | Copyright and licence text | The same, the `NOTICE` file, and a note in changed files |
| Patents | Not mentioned | Contributors grant a licence; who sues over patents loses it |
| Contributions | Not mentioned | Count as given under the same licence unless stated otherwise |
| Name and marks | Not mentioned | No right to use them |
| Together with GPL | Fits GPL-2.0 and GPL-3.0 | Fits GPL-3.0, **not** GPL-2.0 alone |
| Length | A few lines | Several pages |
| Warranty, liability | Excluded | Excluded |

Both let others make closed products from it. Neither covers data, recordings or trained models; these need a decision of their own. This is no legal advice. **Without a licence, nobody gets the right to reuse the code, even if it can be read publicly.**

### D-003: What is the common starting state?

| | |
|---|---|
| Options | Present working folder; old commit `67548ff` |
| Recommendation | Let parallel work on the screens finish, run all checks, commit, tag `v0.1.0` and `contract-v1.1.0` |
| Reason | Much of the program, among it all of `src/dsp` and `src/hardware`, is not in `67548ff` (finding F-01) |
| Without a decision | Teams start from another program |
| State | **PENDING.** Needs an answer |

### D-012: Is `gestureCalibration.ts` split before the start?

| | |
|---|---|
| Options | Split; one owner for all; leave it shared |
| Recommendation | Split: calibration for B3, classification for B1. Behaviour and tests unchanged |
| Reason | 963 lines with two owners |
| Without a decision | Until the split **B1 owns the file**, and B3 sends changes as pull requests |
| State | **PENDING.** Needs an answer |

### D-013: Who are A1 to B3, and who stands in for the lead?

| | |
|---|---|
| Options | Names for all; one person with two modules |
| Recommendation | One person per module and a named deputy, entered in `CODEOWNERS` |
| Reason | Approvals need names. They cannot be found in the project files and were not guessed |
| Without a decision | Pull requests wait |
| State | **PENDING.** Needs an answer |

## 3. Architecture and contracts

| ID | Decision and recommendation | Other options | Reason and effect | State |
|---|---|---|---|---|
| D-004 | No server, no HTTP, no WebSocket | FastAPI, Express | Everything runs in the browser; private data stay there; less to attack | In force |
| D-005 | JSON Schema 2020-12 [S01] is the only source of shapes | Zod, Pydantic, Protocol Buffers | Two independent validators agree on all examples. Otherwise each language gets its own definition | Evidence complete, **approval pending** |
| D-006 | Order `h, v`; left negative, right positive, blink positive | vertical first | As in the program. Changing it would make every calibration invalid | In force |
| D-007 | Counts are never converted to microvolts | Guess an amplification | The amplification is not published | In force until D-027 is answered |
| D-008 | Field names ending in `Uv` stay in version 1 | Rename now | Stored calibrations use them. Rename together in version 2 | **Approval pending** |
| D-009 | Real-time filter: notch Q 6, low-pass 20 Hz, one direction, no high-pass | Lab filter, high-pass, wavelets | Tested and fast. In [R03] high-pass and wavelets were worse against drift than resetting | In force |
| D-010 | Threshold recogniser is the standard, a model is a trial | Model first | No data of our own; explainable; keyboards with limits are an established type [R06] | Evidence complete, **approval pending** |
| D-011 | Simulator belongs to A3, recogniser to B1 | Both to B1 | Nobody adapts the test to the answer | **Approval pending** |
| D-014 | Command gate stays with the lead. Changes need a second reader | B1 or B2 | Safety in one hand. Otherwise a team could loosen a lock for its own purpose | **Approval pending** |
| D-015 | CSV is the exchange form for recordings; JSON for programs | JSON only | The app opens CSV only (F-10) | In force |
| D-033 | Contract 1.1.0 instead of 1.0.0: optional `training.preprocessing`, two filter fixtures for 60 Hz, unit `unknown` for recorded files | Keep 1.0.0 | Without it nobody can see with which filters a model was trained. Documents of 1.0.0 remain valid | New, **approval pending** |

## 4. Technology

| ID | Decision and recommendation | Other options | Reason and effect | State |
|---|---|---|---|---|
| D-016 | Python 3.12, allowed below 3.15 | 3.14, 3.15 | `onnxruntime` 1.32.0 has no package for 3.15. 3.12 gets security updates until October 2028 [S06] | Evidence complete, **approval pending** |
| D-017 | NumPy, SciPy, pandas, scikit-learn, pytest, Ruff in fixed versions | more libraries | Smallest set that covers the work. Installed together without conflicts | Evidence complete, **approval pending** |
| D-018 | ONNX with opset 21 and IR 10 | newest opset, pickle | Tested: both runtimes refused the newest and loaded this one. Export from scikit-learn is **not** tested | Evidence complete for the format, **approval pending** |
| D-019 | No deep learning now | PyTorch, TensorFlow | Too few labelled data. Look again when a dataset is cleared and the classical model has reached its limit | **Approval pending** |
| D-020 | `onnxruntime-web` only with a model that has won | Install now | 14.8 MB for something without use today | **Approval pending** |
| D-021 | Node test runner and own browser runner stay | Vitest, Playwright | 380 unit tests and 170 browser tests exist | In force |
| D-022 | No ESLint while typescript-eslint does not support TypeScript 7 | Back to TypeScript 6 | `tsc` in strict mode checks types | In force |
| D-023 | GitHub Actions with the gates of the integration standard | none | Checks that nobody can forget. **Nothing has run there yet** | **Approval pending** |
| D-024 | No code from GPL or AGPL projects or without licence | | Until D-002, and then only if it fits | In force |

## 5. Data, safety and quality

### D-026: Who asks for permission for the datasets?

| | |
|---|---|
| Options | Lead; supervisor; nobody, and no directional data |
| Recommendation | The lead writes, A3 prepares the text. Malta (D01) first, then Leiden (D03) about the licence of the files |
| Questions | Use in a student research project; publication of results; passing on of a trained model; unit; sign of the channels; meaning of code 30 |
| Without an answer | D01 stays **BLOCKED — PERMISSION REQUIRED** and left and right cannot be tested with real data |
| State | **PENDING.** Needs an answer. No letter has been sent |

### D-027: Who asks the manufacturer?

| | |
|---|---|
| Options | Lead; supervisor; the institution's safety officer |
| Recommendation | The lead sends the finished [draft](../hardware/MANUFACTURER_ELECTRICAL_SAFETY_INQUIRY.md) after A1 has checked it |
| Questions | Amplification, input range, allowed use on a person, isolation, batteries, order of inputs, direction of the signal |
| Without an answer | No microvolts, no electrodes, no recordings of people |
| State | **PENDING.** Needs an answer. The draft has not been sent |

### Others

| ID | Decision and recommendation | Reason and effect | State |
|---|---|---|---|
| D-025 | No electrodes on a person until the manufacturer confirms safety in writing and the [validation plan](../hardware/FINAL_REAL_EOG_VALIDATION_PLAN.md) is fulfilled | Isolation is not documented | In force. Not open to a shortcut |
| D-028 | Split by person; one evidence class per manifest | Honest results; usual in good studies [R05], [R22] | Evidence complete, **approval pending** |
| D-029 | A model must be no worse than the threshold recogniser in false commands per minute **and** correct commands | Measurable without an invented target | **Approval pending** |
| D-030 | A model answer after 50 ms counts as `uncertain` | The number is a proposal | Needs measuring on the weakest computer in use; **pending** |
| D-031 | Consent forms and the key from code to name are kept outside all repositories. Place, access, encryption and time of deletion: with the institution | Privacy. Options: drive of the institution; encrypted drive of the supervisor | Needs an answer; **pending** |
| D-032 | The limits 20, 22, 30, 40 and 60 are checked for counts with bench data, then changed in version 2 | Made for microvolts, finding F-03 | Needs measuring by A2, B1 and B3; **pending** |
| D-034 | How is a natural blink kept from choosing? Options: (a) as today, single blink chooses, question before speaking; (b) choose with double blink; (c) blink counts only in time with the highlight, as in [R08], [R09]; (d) longer blink. Recommendation: keep (a), measure (a) to (c) with idle signals, then decide | People blink about ten times a minute while reading [R18]. In the simulator natural blinks gave 2 to 12 false commands in 10.3 minutes | New. Needs measuring by B1, B2 and B3; **pending** |
| D-035 | When is an oblique jump in D01 "left" or "right"? Recommendation: fix one limit for the ratio of vertical to horizontal angle **before** looking at results; the rest becomes `other` | The targets lie in all directions. A limit chosen later flatters the result | New. Needs an answer by A3 and B1, approval by the lead; **pending** |
| D-036 | Are voices marked "online" allowed? Options: all, as today; local voices only; a warning before the first use. Recommendation: local voice as first choice and a warning | An online voice may send the spoken text to its provider | New. Needs an answer; **pending** |
| D-037 | Who owns the graph files? The execution directive gives waveforms to A2; the owner table says that Team A writes no screens. Recommendation: A2 owns the drawing (`EogWaveformCanvas.tsx`, `LabWaveformCanvas.tsx`, `ChannelScope.tsx`, `src/components/visualizer/**`), B2 the pages around it | One file must have one owner. What a graph shows needs knowledge of signals | New. Needs an answer by the lead; **pending**. Until then the owner table applies |
| D-038 | Do the names of the contract come before those of the execution directive: labels, stages S0 to S5 beside the checks G1 to G14, short branches, command gate with the lead? Recommendation: yes | Two names for one thing break the integration | New. Needs an answer by the lead; **pending**. Details: [work plan](../team/NEUROBRIDGE_WORK_PLAN.md), section 2 |
| D-039 | Does the contract get three additions: state of the device; refused movements and outcome of an action; session, calibration and filter version in the recognition event? Recommendation: yes, as optional parts in one new version 1.2.0, after approval of 1.1.0 | Without them the complete path cannot be recorded, and results cannot be traced to their settings | New. Needs an analysis of effects, agreement of both teams, approval by the lead; **pending** |

## 6. Adding and approving

Take the next number. Write options, recommendation, reason, effect, approver and state. Never delete an entry; write "replaced by D-0xx". The lead records each approval here:

| ID | Decided | Date | By |
|---|---|---|---|
| | | | |

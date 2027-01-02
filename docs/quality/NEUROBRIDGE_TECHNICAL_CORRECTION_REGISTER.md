# NeuroBridge technical correction register

| | |
|---|---|
| Date | 2027-01-01 |
| From, to | Specification 1.0.0 to **1.0.1**; contract 1.0.0 to **1.1.0**. Both proposed |
| Authority | What was checked, what was wrong, what was changed |
| Backup | `docs/archive/specification-v1.0.0/`, unchanged, with PDF and schemas |

## 1. Initial audit

### 1.1 Which file counts

| Question | Answer |
|---|---|
| Authoritative text | `docs/NEUROBRIDGE_MASTER_TECHNICAL_SPECIFICATION.md` and the documents in its section 2 |
| Authoritative shapes | `schemas/v1/*.schema.json`, and `schemas/tools/contracts.mjs` for rules over several fields |
| Generated | The PDF; field tables of the data contract; JSON examples in documents marked `<!-- example: … -->`; `schemas/manifest.json` |
| TypeScript and Python definitions | Existing types in `src/engine/types.ts`, checked by `conformance.mjs`. There are no Python classes yet, only the validator |
| Dataset and model manifests | Only examples. No real dataset or model is in the repository |

### 1.2 Decisions: built or only written

| In the running program | Only proposed |
|---|---|
| No server (D-004), order and signs (D-006), counts stay counts (D-007), real-time filter (D-009), threshold recogniser, command gate, CSV (D-015), test tools (D-021, D-022), no GPL code (D-024), USB without eye control (D-025) | Binding specification (D-001), licence (D-002), start tag (D-003), JSON Schema as source (D-005), ownership (D-011 to D-014), Python and ONNX (D-016 to D-020), GitHub checks (D-023), everything about datasets and models (D-026 to D-030), privacy storage (D-031) |

### 1.3 Assumptions and their support

| Assumption | Support | Judgement |
|---|---|---|
| The program recognises four movements | Unit tests and the benchmark, generated signals | Shown for `synthetic` only |
| The board sends 500 samples per second | Firmware source; one real board without electrodes, 83 s, none lost by its counter | Shown once, `bench` |
| The resting level handles drift | [R03] found frequent resetting better than filters | Supported by others' data, not by ours |
| Two channels are enough | [R02], [R15] | Supported for other devices |
| Personal calibration is needed | [R10], [R11], [R13], [R19] | Supported |
| A single blink is a safe way to choose | **None.** [R18] and our benchmark speak against it | Open, D-034 |
| 50 ms for a model | None | Proposal, D-030 |
| The limits fit converter counts | None, finding F-03 | Open, D-032 |
| The system works for a person with paralysis | **None** | Must not be claimed |

### 1.4 Links and sources

- All web addresses were checked; the numbers are in the [validation report](NEUROBRIDGE_SPECIFICATION_VALIDATION_REPORT.md).
- IEEE, ScienceDirect and UCL refuse automatic access. Their articles were checked by DOI and PubMed or Semantic Scholar.
- Of the papers on the Malta data, version 1.0.0 had only the names. They are now described with what was really read.

## 2. Corrections

Severity: **high** could cause a wrong program or a wrong claim, **medium** could cause misunderstanding, **low** completes.

| # | Problem in 1.0.0 | Severity | Correction | Where |
|---|---|---|---|---|
| C-01 | The example answer to `recognition.classify` was an answer to `calibration.validate` with the same number | high | Right answer. Each example has its own number. `validate.mjs` now compares every request with its answer, in examples and documents | API contract 4, `schemas/` |
| C-02 | "No comparable figure" for false commands was claimed | high | Wrong: [R08] and [R09] report them. The difference to our blink is explained | Evidence register, integration 19 |
| C-03 | The risk of natural blinks was only a remark in a benchmark | high | Own decision D-034 with options and measurement | Decisions, integration 19 and 20 |
| C-04 | Malta 1 was said to have labels for left and right | high | Targets lie in all directions. Left and right must be derived, rule D-035 | Dataset matrix |
| C-05 | Two UCR sets and the PLOS ONE data appeared as separate evidence | high | Same six people. Never in different parts of a split | Dataset matrix |
| C-06 | Hide My Gaze: "380 gestures" as labels, 15 people | medium | Only the order is known, no times. 16 codes in the files | Dataset matrix |
| C-07 | 60 Hz was allowed but had no numbers | high | Coefficients and two fixtures; both languages agree | Integration 4, `schemas/fixtures` |
| C-08 | A model manifest did not say how the signals were prepared | high | Optional `training.preprocessing`. The checklist for approval asks for it | Contract 1.1.0 |
| C-09 | The 50 ms limit had no start and no end | high | Both defined, with late answers and repetition | API contract 6 |
| C-10 | Two forms for problems of a calibration: text inside the app, object in messages | medium | Conversion described | API contract 3 |
| C-11 | The circle between A2 and B1 was solved, but the time of the numbers was unclear | medium | Order within one sample written down | API contract 2 |
| C-12 | Words for refused, unknown, uncertain and "no event" were mixed | high | One table, with times and rest | Integration 20 |
| C-13 | No rule for how to measure from sample to speech | high | Measuring points, median and 95th percentile, no invented target | Integration 19 |
| C-14 | Behaviour after faults was spread over documents | medium | One table | Integration 18 |
| C-15 | No instructions for training and evaluation step by step | high | Protocol with splits, seeds, measures and form of the report | Integration 10 |
| C-16 | Replacing and taking back a model was one line | medium | Loading, parity, fallback and rollback | Integration 7.4 |
| C-17 | Roles had no list of evidence and forbidden changes | high | Own document for all modules | Team handoff |
| C-18 | Open decisions had no options and effects | medium | Options, recommendation, reason, effect and state | Decisions |
| C-19 | No checklist for the board on the bench | high | Twelve points without a person | Release checklist 3 |
| C-20 | Shared rooms, online voices, export and recovery of data were missing | high | Rules added, D-036 | Master 8 and 14 |
| C-21 | Intended users and limits were not described | high | With evidence from people with ALS, spinal cord injury and stroke | Master 1 and 14 |
| C-22 | Research was listed without tasks | high | Table from finding to task | Master 13 |
| C-23 | Risks R-01 to R-14 would collide with papers R01 to R24 | low | Risks are now RK-01 to RK-14 | Integration 15 |
| C-24 | File owners were in the architecture, tasks in the master document | low | One place | Team handoff |
| C-25 | Protection on the board ("ESD") could be read as isolation | high | Said clearly that it is none | Project review OS01 |
| C-26 | Connection to the board "Chrome only" | low | Now: tested in Chrome; the maker names more browsers for its own program, not tested here | Project review OS02 |
| C-27 | New finding while checking the gesture rules: a third blink after a double blink | medium | Recorded as F-17 with measured times. A first text said that three quick blinks give two commands; that was true for the recogniser only, the gate refuses the quick one. Application code not changed | Architecture 1.3, integration 20 |
| C-28 | The contract allowed only `uV` and `counts` for every source. The application now keeps `unknown` for a file without a unit | high | `unknown` allowed for recorded sources and quality reports; still refused for simulator, board, calibration and model input | Contract 1.1.0 |
| C-29 | `parseRecordingCsv` can now come back with a question about a file without times | medium | Signature and rule added | API contract 3 |
| C-30 | New modules of the application had no owner in the table: `insight.ts`, `analysis.ts`, `calibrationState.ts`, `sessionReport.ts`, `movementTable.ts`, `phraseBoard.ts`, `useScan.ts` | medium | Owners proposed: A3, B3, B2. Finding F-18 about the phrase board added. Application code not changed | Team document 1, architecture 1.3 |

## 3. Contract changes

| | |
|---|---|
| Old, new | 1.0.0 → **1.1.0** (MINOR: nothing that was valid becomes invalid) |
| Added field | `training.preprocessing` in `model-manifest`, **optional**: `filters`, `sampleRatesHz`, `units`, `segmenter`, `seed` |
| Wider value | `unit` of a source and of a quality report may be `unknown`, **only** for recorded files. Simulator and board must still name it |
| Added files | `filter-250hz-notch60.json`, `filter-500hz-notch60.json` |
| Changed examples | Own `requestId` for each operation; time of answers after the request; version 1.1.0 |
| Changed checks | Request and answer must belong together |
| Not changed | All other schemas, labels, units, 50 Hz fixtures, features, error codes |
| Approval | **Pending**, D-033 |

The application code was not changed.

## 4. Reviewed and kept

Architecture and findings F-01 to F-16 (F-17 is new), target picture, rules for the repositories, data contract, coding rules, technology table, gates G1 to G14, failures I-01 to I-23, all earlier decisions and every safety rule. No test limit and no acceptance rule was lowered.

## 5. Old and new numbers of sources

| 1.0.0 | 1.0.1 | 1.0.0 | 1.0.1 | 1.0.0 | 1.0.1 |
|---|---|---|---|---|---|
| R01 | OS01 | R14 | S06 | R27 | D09 |
| R02 | OS01 to OS03 | R15 | S07 | R28 | R10 |
| R03 | OS02 | R16 | S08 | R29 | D02 |
| R04 | OS03 | R17 | S09 | R30 | D06 |
| R05 | OS13 | R18 | S11 | R31 | D07 |
| R06 | OS14 | R19 | S10 | R32, R33 | Dataset matrix, section 5 |
| R07 | S15, OS16 | R20 | D01 | R34 | R23 |
| R08 | OS11 | R21 | R03, R24, R04 | R35 | R22 |
| R09 | S01 | R22, R23 | D03 | R36 | R21 |
| R10 | S02 | R24 | R13 | R37 | R20 |
| R11 | S03 | R25 | D08 | R38 | S12 |
| R12 | S04 | R26 | D04, D05 | R39 | OS24 |
| R13 | S05 | | | | |

## 6. Files replaced

| 1.0.0 | 1.0.1 |
|---|---|
| `docs/research/NEUROBRIDGE_OPEN_SOURCE_RESEARCH.md` | `NEUROBRIDGE_OPEN_SOURCE_PROJECT_REVIEW.md` and `NEUROBRIDGE_DATASET_SUITABILITY_MATRIX.md` |
| `docs/research/NEUROBRIDGE_RESEARCH_REFERENCES.md` | `NEUROBRIDGE_RESEARCH_EVIDENCE_REGISTER.md` |
| `docs/decisions/NEUROBRIDGE_TECHNICAL_DECISION_REGISTER.md` | `NEUROBRIDGE_OPEN_DECISIONS_AND_APPROVALS.md` |
| `docs/NEUROBRIDGE_MASTER_TECHNICAL_SPECIFICATION.pdf` | `NEUROBRIDGE_MASTER_TECHNICAL_SPECIFICATION_v1.0.1_PROPOSED.pdf` |

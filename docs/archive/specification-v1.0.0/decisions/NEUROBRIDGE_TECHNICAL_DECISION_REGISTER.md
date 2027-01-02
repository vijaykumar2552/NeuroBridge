# NeuroBridge technical decision register

| | |
|---|---|
| Date | 2027-01-01 |
| Authority | Which decisions are made, by whom, and what is still open |

**No decision below has been approved yet.** "In force" means that the running program already works this way. "Open" means that the project lead must answer. Until then, teams follow the recommendation in their own repository and change nothing in the original.

## 1. Needed before the teams start

| ID | Question | Recommendation | Why | If nothing is decided | State |
|---|---|---|---|---|---|
| D-001 | Is this specification, contract 1.0.0, binding? | Approve, then set `status` in `schemas/manifest.json` to `approved` | Both teams need one reference | Each team decides alone | **Open** |
| D-002 | Which licence does NeuroBridge get? | MIT or Apache-2.0; Apache-2.0 adds a patent clause | All adopted packages permit both. A GPL licence would allow GPL code, but bind everybody who passes the program on | Nobody outside may reuse it; contributions are legally unclear | **Open.** Ask the institution who holds the rights |
| D-003 | What is the common starting state? | Commit the present working folder, tag `v0.1.0` and `contract-v1.0.0` | 128 changed or new paths are not in `67548ff` (finding F-01) | Teams start from another program | **Open** |
| D-012 | Is `gestureCalibration.ts` split before the start? | Yes: calibration for B3, classification for B1, behaviour unchanged, tests unchanged | 963 lines with two owners | Constant merge conflicts | **Open** |
| D-013 | Who are the people behind A1 to B3, and who represents the lead? | Enter them in `CODEOWNERS` | Approvals need names | Pull requests wait | **Open** |

## 2. Architecture and contracts

| ID | Decision | Alternatives | Reason | State |
|---|---|---|---|---|
| D-004 | No server, no HTTP, no WebSocket | FastAPI, Express | Everything runs in the browser; private data stay there; less to attack | In force, approval open |
| D-005 | JSON Schema 2020-12 is the only source of shapes | Zod, Pydantic, Protocol Buffers | Works for TypeScript and Python without a second definition | Open |
| D-006 | Order `h, v`; left negative, right positive, blink positive | vertical first | As in the program | In force |
| D-007 | Counts are never converted to microvolts | Guess an amplification | The amplification is not published | In force |
| D-008 | Field names ending in `Uv` stay in version 1 | Rename now | Stored calibrations use them. Rename together in version 2 | Open |
| D-009 | Real-time filter: notch Q 6, low-pass 20 Hz, one direction | Lab filter, high-pass | Tested, benchmarked, fast. A high-pass would distort held looks | In force |
| D-010 | Threshold recogniser is the standard, a model is a trial | Model first | No own data; explainable | Open |
| D-011 | Simulator belongs to A3, recogniser to B1 | Both to B1 | Nobody adapts the test to the answer | Open |
| D-014 | Command gate stays with the lead | B1 or B2 | Safety in one hand | Open |
| D-015 | CSV is the exchange form for recordings; JSON for programs | JSON only | The app opens CSV only (F-10) | In force |

## 3. Technology

| ID | Decision | Alternatives | Reason | State |
|---|---|---|---|---|
| D-016 | Python 3.12 is the reference, allowed below 3.15 | 3.14, 3.15 | `onnxruntime` 1.32.0 has no package for 3.15. 3.12 was tested here and gets security updates until October 2028. Move to 3.14 as its own step | Open |
| D-017 | NumPy, SciPy, pandas, scikit-learn, pytest, Ruff in fixed versions | more libraries | Smallest set that covers the work | Open |
| D-018 | ONNX with opset 21 and IR 10 | newest opset, pickle | The newest was refused by both runtimes | Open |
| D-019 | No deep learning now | PyTorch, TensorFlow | Too few labelled data | Open |
| D-020 | `onnxruntime-web` only with a model that has won | Install now | 14.8 MB | Open |
| D-021 | Node test runner and own browser runner stay | Vitest, Playwright | 309 and 150 tests exist | In force |
| D-022 | No ESLint while typescript-eslint does not support TypeScript 7 | Go back to TypeScript 6 | `tsc` in strict mode checks types | In force |
| D-023 | GitHub Actions with the gates of the integration standard | none | Checks that nobody can forget | Open |
| D-024 | No code from GPL or AGPL projects or without licence | | Until D-002, and then only if it fits | In force |

## 4. Data, safety and quality

| ID | Decision | Reason | State |
|---|---|---|---|
| D-025 | No electrodes on a person until the manufacturer confirms safety in writing and the [validation plan](../hardware/FINAL_REAL_EOG_VALIDATION_PLAN.md) is fulfilled | Isolation is not documented | In force |
| D-026 | Who writes to the authors of the Malta data, and to Leiden about the licence? Recommendation: the lead, text by A3 | Without an answer no directional data | **Open** |
| D-027 | Who asks the manufacturer for amplification, input range and safety? Recommendation: the lead, text by A1 | Blocks microvolts and recordings of people | **Open** |
| D-028 | Split by person; one evidence class per manifest | Honest results | Open |
| D-029 | A model must be no worse than the threshold recogniser in false commands per minute **and** correct commands | Measurable without invented targets | Open |
| D-030 | A model answer after 50 ms counts as `uncertain` | Value is a proposal; measure on the weakest computer in use | Open |
| D-031 | Signed consent forms and the key from code to name are kept outside all repositories. Place and time of deletion: to be set with the institution | Privacy | **Open** |
| D-032 | The limits 20, 22, 30, 40 and 60 for counts are checked with bench data, then version 2 | Finding F-03 | Open, A2, B1 and B3 |

## 5. Adding a decision

Take the next number. Write question, recommendation, alternatives, reason and state. Never delete an entry; write "replaced by D-0xx". The lead records approval with date:

| ID | Decided | Date | By |
|---|---|---|---|
| | | | |

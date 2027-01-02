# NeuroBridge integration standard

| | |
|---|---|
| Status | **Proposed**, contract version 1.0.0 |
| Date | 2027-01-01 |
| Authority | Exact agreement on signal and model values, rules for repositories, tests, gates, failure analysis and risks |

## 1. Agreed values at a glance

| Value | Agreement | State |
|---|---|---|
| Sample rate | 500 Hz board, 250 Hz simulator, nominal | existing |
| Channel order | `h`, then `v` | existing |
| Unit | as in the source: `counts` or `uV`. Never converted | existing |
| Offset | 2048 board, 0 simulator; subtracted before filtering | existing |
| Filter | notch 50 Hz (Q 6), then low-pass 20 Hz; one direction; section 4 | existing |
| High-pass | none | existing |
| Resting level | median from 600 to 120 ms ago; section 5 | existing |
| Normalisation | divide by the limits of the person's calibration; section 6 | proposed for models |
| Features | `nb-eog-segment` version 1, 12 numbers; section 6 | proposed |
| Model input | `features`, `float32`, `[n, 12]` | proposed |
| Model output | `scores`, `float32`, `[n, 5]` | proposed |
| Class order | `left, right, blink, double_blink, no_event` | proposed |
| Refusal | `uncertain`, `rejected: true` | existing name |
| Confidence | 0 to 1 | existing |
| Model file | ONNX, opset 21, IR version 10 | proposed, tested |

## 2. Sample rate

- The **nominal** rate belongs to the source and is never changed by processing. Filters are designed for it.
- The board does not report its rate. The app measures about 499.3 Hz on the computer's clock. That number is for display and checks, **not** for filter design.
- Two rates are "the same" when they differ by no more than 2 %, as `calibrationProblems` already does.
- Live signals are not resampled. Offline, A3 may resample a public dataset once, with an anti-aliasing filter, and writes method and both rates into `transforms`. The original stays.
- A feature must not depend on the rate. For this reason `diffRmsNoiseUv` is not a feature (finding F-04).

## 3. Units and channels

See the [data contract](../contracts/NEUROBRIDGE_DATA_CONTRACT.md), sections 3 and 4.

## 4. Real-time filter chain

Only this chain may prepare signals for recognition, training and evaluation. The lab and display filters are for looking.

1. Subtract `offset`.
2. Notch: second-order RBJ band-stop at 50 or 60 Hz, **Q = 6**.
3. Low-pass: second-order RBJ, 20 Hz, **Q = 0.70710678**.
4. Direct form I, sample by sample, forward only. At the start and after every gap, the four memories are filled with the first value.
5. A stage whose frequency is not below 95 % of half the sample rate is left out.

Coefficients for the standard settings, divided by `a0`:

| Rate | Stage | b0 | b1 | b2 | a1 | a2 |
|---|---|---|---|---|---|---|
| 250 Hz | notch 50 Hz | 0.926565333 | −0.572648869 | 0.926565333 | −0.572648869 | 0.853130667 |
| 250 Hz | low-pass 20 Hz | 0.046131802 | 0.092263604 | 0.046131802 | −1.307285028 | 0.491812237 |
| 500 Hz | notch 50 Hz | 0.953305110 | −1.542480069 | 0.953305110 | −1.542480069 | 0.906610219 |
| 500 Hz | low-pass 20 Hz | 0.013359200 | 0.026718400 | 0.013359200 | −1.647459981 | 0.700896781 |

`y = b0·x + b1·x₁ + b2·x₂ − a1·y₁ − a2·y₂`

Full precision and one second of input and output are in `schemas/fixtures/v1/filter-250hz.json` and `filter-500hz.json`. **Every implementation must agree within 1e-6.** TypeScript and a separate Python calculation already do.

In Python, `scipy.signal.lfilter` needs starting values (`lfiltic`) that match step 4. `filtfilt`, `sosfiltfilt`, `nk.eog_clean` and `mne.filter` are **not** replacements: they look into the future or use other limits.

A public dataset that was already filtered by its publisher gets the chain as well. What the publisher did is written in `sourceFiltering`.

## 5. Resting level and segments

Owner B1, existing behaviour of `StreamingRecognizer`:

| Step | Value |
|---|---|
| Resting level | Median of `h` and of `v` from 600 to 120 ms ago, without samples of movements; needs 160 ms of rest |
| Segment opens | 3 samples in a row at 50 % of a limit or more |
| Before the opening | 160 ms are added |
| Segment closes | 100 ms below 35 %, or the signal settled at a new level |
| Waiting for a second blink | up to the longest gap of the profile plus 60 ms |
| Longest segment | 2400 ms, then `uncertain` |
| Drift | The straight line between the rest before and after is subtracted |

Consequences: a blink is known only after the wait for a second one, so the app works with `ageMs`. And a recording needs **2 s of rest** at its start (finding F-13; 1 s was enough in a test, 2 s is the rule for safety).

## 6. Feature set `nb-eog-segment`, version 1

Calculated by B1 from one finished segment after section 5, from `h` and `v` minus resting level and drift line. `L`, `R` and `B` are the sizes of the limits for left, right and blink in the profile, as positive numbers.

| Index | Name | Formula | Unit |
|---|---|---|---|
| 0 | `hPeakRatio` | largest distance of `h` with its sign; divided by `L` if negative, by `R` if positive | – |
| 1 | `vPeakRatio` | the same for `v`, divided by `B` | – |
| 2 | `hMinRatio` | min(`h`) / `L` | – |
| 3 | `hMaxRatio` | max(`h`) / `R` | – |
| 4 | `vMinRatio` | min(`v`) / `B` | – |
| 5 | `vMaxRatio` | max(`v`) / `B` | – |
| 6 | `crossTalkRatio` | smaller of the two absolute peaks / larger one; 0 if both are 0 | 0 to 1 |
| 7 | `verticalPeakCount` | peaks found by `detectPositivePeaks` with limit 0.78 × `B` and the shortest gap of the profile | count |
| 8 | `peakGapS` | time between the first two of them, otherwise 0 | s |
| 9 | `firstBlinkWidthS` | full width at half height of the first, otherwise 0 | s |
| 10 | `secondBlinkWidthS` | the same for the second, otherwise 0 | s |
| 11 | `durationS` | `(endMs − startMs) / 1000` | s |

- Dividing by the person's limits removes the unit, so `counts` and `uV` can meet here. Whether that works across people is **not shown** yet.
- Further scaling (mean, spread) is **inside** the model file, never beside it.
- Order, number or meaning changes → new version of the feature set and a new major contract version.
- B1 writes the features in TypeScript for use and in Python for training. Both must give the same numbers within 1e-5 on the same segments; B1 delivers at least 20 reference segments (`fixtures/v1/features-*.json`) **before** the first training.

## 7. Models

### 7.1 What is needed first

There is no recording of a person's eyes from NeuroBridge, and the synthetic data are our own simulator. A model trained on them learns the simulator. Therefore:

1. The threshold recogniser is the standard. It needs one short calibration and can explain each refusal.
2. Experiments use public EOG datasets and classical methods first: logistic regression, then a small random forest. Deep learning is **rejected for now**: too few labelled movements, more to ship, harder to explain.
3. A model is approved only if, on the **same** manifest with unknown participants, it gives **no more false commands per minute** and **no fewer correct commands** than the threshold recogniser.

### 7.2 Form

| Item | Agreement |
|---|---|
| Exchange | ONNX with **opset 21 and IR version 10**, set explicitly. The standard values of `onnx` 1.24.0 (opset 29, IR 14) could be loaded neither by ONNX Runtime 1.32.0 in Python nor by 1.31.1 in the browser |
| Names | input `features`, output `scores`. Exporters often add a `label` output; remove it, and switch `zipmap` off |
| Parity | Python and browser differ by at most 1e-5. Tried with a hand-made linear model: 1.2e-7 |
| Manifest | `model-manifest` beside the file. The loader checks the checksum and refuses anything that does not fit |
| Forbidden | `pickle`, `joblib` and `.pt` files as a delivery: opening them can run foreign code |
| Browser runtime | `onnxruntime-web` is **optional and not approved**: its smallest WebAssembly file is 14.8 MB (3.8 MB compressed). A linear model can instead be written as 65 numbers and a few lines of TypeScript |

### 7.3 Answering

- `label` is the class with the largest score, unless that score is below `rejectBelow`, the two best are too close, or the input lies outside what the model knows. Then `label` is `uncertain` and `rejected` is `true`.
- `no_event` is a real class. Without it, every natural blink becomes a command.
- The gate stays unchanged behind the model.

## 8. Calibration

A profile may be used only when all of this is equal to the present signal, otherwise `CALIBRATION_INVALID` or the matching code:

| Condition | Rule | Existing check |
|---|---|---|
| Source | device profile for a device, simulator profile for the simulator | yes |
| Unit | equal | yes |
| Sample rate | within 2 % | yes |
| Filter | all three settings equal | yes |
| Channels and directions | all four equal (device) | yes |
| Measurement | `measurementProblems` is empty | yes |
| Feature set | the one the model was trained with | new, for models |

After electrodes are placed again, calibrate again. The program cannot notice this; it is a rule for people.

## 9. When an agreed value changes

| Change | Version | Also needed |
|---|---|---|
| Filter type, Q, cutoff or order | contract MAJOR | new filter fixtures, all profiles invalid, all models trained again |
| Resting level or segment values | contract MINOR, recogniser version | benchmark before and after |
| Feature order, number, meaning | feature set +1, contract MAJOR | all models trained again |
| New label | contract MAJOR | annotation and class table |
| Model only | `modelVersion` | evaluation in the manifest |
| Thresholds of a person | new profile | nothing |
| Nominal rate or unit of a source | contract MAJOR | all of the above |

`modelVersion`: PATCH same training, new packaging; MINOR new training, same features; MAJOR new features or classes.

## 10. Data for training and evaluation

1. **One evidence class per manifest.** Synthetic, bench and real data are never joined and never reported in one number.
2. **Split by person** (`participantKey`), not by movement. If a dataset has several sessions, also report a test on sessions that were not in training. If it has one session or does not separate them, say "not testable".
3. All choices (features, limits, model) are made on `train` and `validation`. `test` is used once per published result.
4. Report counts: trials, correct, wrong, missed, false commands, minutes, people. Percentages only beside counts.
5. Labels made by an algorithm (`labelSource: algorithm`) are no evidence for an algorithm. The event labels of the Leiden dataset are of this kind.
6. Every downloaded file is stored outside the repository with address, date and checksum in the `dataset-entry`.
7. Nothing is used before the lead has set `useCleared`.
8. Benchmark seeds 7001 to 7005 are for measuring only, never for tuning.

## 11. Repository rules

### 11.1 Branches and commits

| Item | Rule |
|---|---|
| Branch | `a1/…`, `a2/…`, `a3/…`, `b1/…`, `b2/…`, `b3/…`, `lead/…`, then a short name: `a2/notch-60hz` |
| Commit | `type(module): what changes`, for example `fix(a2): reset the notch after a gap` |
| Types | `feat`, `fix`, `test`, `docs`, `refactor`, `perf`, `build`, `ci`; `!` before the colon for a break |
| Size | One purpose. A contract copy, a dependency update and a feature are three pull requests |

### 11.2 Pull requests

A pull request says what changed and why, which contract shapes it touches, what was tested with which **evidence class**, and what was not tested. It needs all gates of section 12 and one approval:

| Changes | Approval by |
|---|---|
| Own module, in the team repository | another member of the team |
| Anything read by the other team | its reader in the other team |
| Any pull request to the original repository | project lead |
| `schemas/`, `commandGate.ts`, `types.ts`, `package.json` | project lead, as author or approver |

### 11.3 Protection, merging, versions

- `main` is protected in all three repositories: no direct push, no force push, green checks, one approval, all conversations closed. In the original repository only the lead merges; a `CODEOWNERS` file says so.
- **Squash merge**, so that one pull request is one commit and can be taken back with one `git revert`.
- Versions follow `MAJOR.MINOR.PATCH`, starting with 0.1.0. Tags: `v0.1.0` for programs, `contract-v1.0.0` for contracts, `model-NAME-v0.1.0` for models.
- `CHANGELOG.md` has one line for every merged pull request that a user or the other team can notice, under *Added, Changed, Fixed, Removed*.

### 11.4 Dependencies

- Installation uses the lockfile only: `npm ci`, and for Python `pip install --require-hashes -r requirements.lock`.
- Versions in the two team repositories are **equal** to those of the original. Nobody updates alone; the lead updates all three, one package at a time.
- A new package needs an issue with purpose, licence, size, maintenance, and what happens without it. The lead decides.
- Python environments of other projects stay separate. `chordspy` 0.2.2, for example, demands `numpy` 2.1.3 and `neurokit2` 0.2.10 exactly.

### 11.5 Rollback

1. `git revert` of the squash commit, in the original repository, by the lead.
2. A model: set its status to `withdrawn`. The threshold recogniser takes over.
3. A contract: publish the next version that restores the old form. A published tag is never moved or reused.
4. Files of users are never converted in place, so an older version can still open them.

## 12. Tests and gates

| Gate | Content | Who | Passes when |
|---|---|---|---|
| G1 Types | `npm run lint` | all | 0 errors |
| G2 Unit | `npm test`; `pytest` for Python | owner | all pass; the original had 309 tests on 2027-01-01, fewer needs a reason |
| G3 Contract | `node schemas/tools/validate.mjs`, `python schemas/tools/validate.py` | all | 0 failures |
| G4 Boundary | `tests/boundary` writes real output of the module; `validate.mjs` checks the files | owner | 0 failures, all shapes of the module covered |
| G5 Conformance | `npx tsx schemas/tools/conformance.mjs` | lead | 0 failures |
| G6 Numbers | filter fixtures 1e-6; features and model parity 1e-5 | A2, B1 | within tolerance |
| G7 Benchmark | `npm run bench`, seeds 7001–7005 | B1, and A2 after filter changes | no number worse than `docs/research/benchmark-results.json`, or the lead accepts the reason |
| G8 Data | `validate.mjs` on manifests; checksums of files | A3 | 0 failures |
| G9 Build | `npm run build` | B2, lead | no error |
| G10 Browser | `npm run e2e`, in Chrome, on a quiet computer | B2, lead | all pass. A failure is repeated alone and explained, not ignored |
| G11 Accessibility | the page audit inside G10 (4 themes, 4 widths), keyboard, 44 px targets | B3 | 0 findings |
| G12 Security | `npm audit`, `npm audit signatures`, `pip-audit`, `gitleaks` | lead | 0 known problems, or a written exception |
| G13 Performance | time per sample from the benchmark | A2, B1 | well below 2 ms per sample; more than twice the earlier value on the same computer is explained |
| G14 Hardware | USB without electrodes, `npm run usb` | A1, only when the lead agrees | protocol of `docs/hardware` |

Team pull request: G1–G4, G6, G9, and G7, G8 or G11 where they apply. Integration pull request: **all** except G14. Release: all, with G14 stated as done or not done.

Not available and therefore not a gate: any recognition rate for people, a screen-reader test, a Bluetooth test with a real board.

### Regression for incompatible output

Three checks together find it without the other team being present:

1. **Writer side:** G4 checks what the module really writes.
2. **Reader side:** the module must accept every file in `examples/v1/valid` for its shapes and refuse every file in `examples/v1/invalid`.
3. **Both:** checksums prove that the two teams test against the same contract.

## 13. Automatic checks on GitHub

To be added by the lead after approval. Nothing of this exists yet.

```yaml
name: checks
on: { pull_request: {}, push: { branches: [main] } }
permissions: { contents: read }
jobs:
  app:
    runs-on: windows-latest
    steps:
      - uses: actions/checkout@v7.0.1
      - uses: actions/setup-node@v7.2.0
        with: { node-version: 24, cache: npm }
      - run: npm ci
      - run: npm run lint
      - run: npm test
      - run: npm run build
      - run: npm audit
  contracts:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7.0.1
      - uses: actions/setup-node@v7.2.0
        with: { node-version: 24 }
      - uses: actions/setup-python@v7.1.0
        with: { python-version: "3.12" }
      - run: npm ci
      - run: npm ci --ignore-scripts
        working-directory: schemas/tools
      - run: node schemas/tools/validate.mjs
      - run: npx tsx schemas/tools/conformance.mjs
      - run: pip install -r schemas/tools/requirements.txt
      - run: python schemas/tools/validate.py
```

For real use, replace the tags of the actions with full commit numbers. This file has not been run. The browser tests depend on real time; start them by hand first and make them a required check only when they are steady there.

## 14. What can go wrong between the teams

| # | Failure | Cause | Prevention | Owner | Found by | Repair |
|---|---|---|---|---|---|---|
| I-01 | `timestamp` instead of `timeMs` | each side chose a name | closed schemas | all | G4, example `wrong-field-names` | rename in the writer |
| I-02 | Local time, or seconds instead of ms | language defaults | UTC with `Z`; names end in `Ms` | A3, B2 | G3 `local-time`; `sample-rate` rule | convert from the source, never by guessing |
| I-03 | Counts read as microvolts | fields named `Uv` | `unit` is required; gate compares units | A1, B3 | `calibrationProblems`; example `unit-spelling` | discard the profile, calibrate again |
| I-04 | Horizontal and vertical exchanged | other order in a dataset or electrode set-up | `channelOrder` fixed; routing recorded | A1, A3 | `vertical-first`; `measurementProblems` | swap once, write into `transforms` |
| I-05 | Routing applied twice | `rawH` taken for the input | data contract, section 4 | A3 | test with known bytes in `conformance.mjs` | read again from `inputs` or the original |
| I-06 | 250 Hz and 500 Hz mixed | simulator and board differ | rate is part of every shape | A2, B1 | `wrong-rate`; `SAMPLE_RATE_MISMATCH` | design the filters again; do not relabel |
| I-07 | Training with lab filters | `filtfilt` is the habit in Python | section 4, one chain | A2, B1 | G6 | filter again from raw, train again |
| I-08 | Other number or order of features | two implementations | fixed table, 12 numbers, version | B1 | `wrong-length`, `old-feature-set`; G6 | train again |
| I-09 | `look_left` against `left` | three vocabularies in the code | data contract, section 5 | A3, B1 | `other-label` | translate with the table |
| I-10 | 91 instead of 0.91 | percent | limits 0 to 1 | B1, B2 | `percent` | divide in the writer; the reader never guesses |
| I-11 | `uncertain` used as a class or a command | misunderstanding | schema rules | B1 | `uncertain-acts`, `rejected-but-acts` | take out of training |
| I-12 | Model does not load | standard opset of the exporter | opset 21, IR 10 | B1 | `default-opset`; loading test in Python and browser | export again |
| I-13 | Other class order | alphabetical order in scikit-learn | order is a constant | B1 | `other-class-order` | reorder at export |
| I-14 | Two forms of an API answer | each team wraps results | one envelope | lead | G3 | change the writer |
| I-15 | Different package versions | separate updates | lead updates all | lead | comparison of lockfiles | back to the lockfile of the original |
| I-16 | Python versions differ | 3.15 is installed, `onnxruntime` 1.32.0 has no package for it | 3.12 is the reference | B1 | installation in CI | make a new environment |
| I-17 | Same module written twice | unclear owner | ownership table, no second filter or simulator | lead | review | keep the owner's, delete the other |
| I-18 | Circular imports | quality needs the recogniser and the other way round | the lead's pipeline passes numbers | A2, B1, lead | import check in review | move the shared type to `types.ts` |
| I-19 | Settings differ: 50 or 60 Hz | default taken for granted | `filters` travels with the data | A2, B3 | `FILTER_MISMATCH` | calibrate again |
| I-20 | Export cannot be read | JSON export, or file without rest at the start | CSV between people; 2 s rest | A3 | G4; replay test in `conformance.mjs` | export CSV; cut the start and write it down |
| I-21 | Teams start from an old program | changes are not committed | tag a baseline first | lead | comparison with the tag | bring the team branch to the tag |
| I-22 | Files missing after a commit | `.gitignore` leaves out `neurobridge-*.json` | other names for fixtures | A3, B1 | G3 in CI | rename |
| I-23 | A late model answer acts on another screen | slow model | 50 ms limit, no repetition | B1, lead | test with an artificial delay | answer `uncertain` |

## 15. Risks

Likelihood and severity are judgements from 1 (low) to 3 (high), not measurements.

| # | Risk | Likelihood | Severity | Product | Measure | Owner |
|---|---|---|---|---|---|---|
| R-01 | Somebody attaches electrodes although electrical safety is not confirmed | 2 | 3 | **6** | Forbidden; the app refuses eye control by USB; the session schema refuses USB with electrodes | lead, A1 |
| R-02 | Recognition does not work with real eyes | 3 | 3 | **9** | Say so openly; public EOG data first; no promises | B1 |
| R-03 | A wrong command speaks for a person | 2 | 3 | **6** | Gate, questions before speaking, refusal when in doubt | lead, B2 |
| R-04 | Teams start from different states | 3 | 3 | **9** | Commit and tag before the start (D-003) | lead |
| R-05 | Contract is changed by agreement in a chat | 2 | 3 | **6** | Checksums, one way to change | lead |
| R-06 | NeuroBridge has no licence | 3 | 2 | **6** | Decide (D-002) | lead |
| R-07 | Datasets are used without permission | 2 | 3 | **6** | `useCleared`; write to the authors | A3, lead |
| R-08 | Good results through a leak between training and test | 2 | 3 | **6** | Split by person, automatic check | A3, B1 |
| R-09 | Limits made for microvolts are wrong for counts | 3 | 2 | **6** | Check with bench data, later a contract version 2 | B1, B3 |
| R-10 | Recordings of people reach a public repository | 1 | 3 | 3 | `.gitignore`, `gitleaks`, storage outside | all |
| R-11 | Windows blocks Python packages. On the lead's computer a policy blocked parts of scikit-learn, and a Python loaded by `uv` | 3 | 2 | **6** | Train on a computer or service where it is allowed; do not switch the protection off | B1, lead |
| R-12 | Browser tests fail under load | 3 | 1 | 3 | Run alone, repeat alone | B2 |
| R-13 | One person knows the whole | 2 | 2 | 4 | This specification, owners per module | lead |
| R-14 | A dependency breaks or is attacked | 2 | 2 | 4 | Lockfiles, audits, few packages | lead |

## 16. Order of integration

1. Lead: commit the present state, choose the licence, split `gestureCalibration.ts`, tag `v0.1.0` and `contract-v1.0.0`.
2. Lead: create the team repositories from the tag.
3. Each module: its boundary test first, then its work.
4. Early trial: after the first finished module of each team, one integration pull request with something small. It tests the way, not the function.
5. Then module by module: A2, A1, A3, B3, B1, B2. Never two modules in one pull request.
6. After each merge: all gates, tag, both teams take the new tag.

## 17. Checklists

**Before the work starts (lead)**

- [ ] State committed and tagged
- [ ] Specification approved, decisions D-001, D-002, D-003, D-012 and D-013 answered
- [ ] Licence chosen
- [ ] Three repositories with protected `main`
- [ ] Automatic checks run once, green

**Before a team pull request**

- [ ] Only own files changed; `schemas/` and `types.ts` untouched
- [ ] Lint, tests, contract and boundary checks pass
- [ ] Evidence class named: synthetic, bench, public dataset
- [ ] No recording, name, key or model file outside the agreed place
- [ ] No new package without approval

**Before an integration pull request**

- [ ] Based on the newest tag of the original repository
- [ ] Same relative paths, no second copy of a module
- [ ] All gates pass in the original repository, not only in the team repository
- [ ] Change log, documents and decision register are up to date
- [ ] The way back is written down

**Before a model is approved**

- [ ] Manifest fits; checksum right; loads in Python and browser with equal scores
- [ ] Datasets cleared; split by person; test part used once
- [ ] Compared with the threshold recogniser on the same manifest, with counts
- [ ] Refuses noise, artifacts and natural blinks in the test
- [ ] Lead has set the status

# NeuroBridge integration standard

| | |
|---|---|
| Status | **Proposed**, contract version 1.1.0 |
| Date | 2027-01-01 |
| Authority | Exact agreement on signal and model values, rules for repositories, tests, gates, failure analysis, risks, recovery, measuring and gestures |

## 1. Agreed values at a glance

| Value | Agreement | State |
|---|---|---|
| Sample rate | 500 Hz board, 250 Hz simulator, nominal | existing |
| Channel order | `h`, then `v` | existing |
| Unit | as in the source: `counts` or `uV`. Never converted | existing |
| Offset | 2048 board, 0 simulator; subtracted before filtering | existing |
| Filter | notch 50 Hz, or 60 Hz where the mains has it (Q 6), then low-pass 20 Hz; one direction; section 4 | existing |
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

Coefficients, divided by `a0`. The notch follows the mains of the country: 50 Hz is the default, 60 Hz a setting.

| Rate | Stage | b0 | b1 | b2 | a1 | a2 |
|---|---|---|---|---|---|---|
| 250 Hz | notch 50 Hz | 0.926565333 | −0.572648869 | 0.926565333 | −0.572648869 | 0.853130667 |
| 250 Hz | notch 60 Hz | 0.923217058 | −0.115938557 | 0.923217058 | −0.115938557 | 0.846434117 |
| 250 Hz | low-pass 20 Hz | 0.046131802 | 0.092263604 | 0.046131802 | −1.307285028 | 0.491812237 |
| 500 Hz | notch 50 Hz | 0.953305110 | −1.542480069 | 0.953305110 | −1.542480069 | 0.906610219 |
| 500 Hz | notch 60 Hz | 0.946032988 | −1.379256738 | 0.946032988 | −1.379256738 | 0.892065976 |
| 500 Hz | low-pass 20 Hz | 0.013359200 | 0.026718400 | 0.013359200 | −1.647459981 | 0.700896781 |

`y = b0·x + b1·x₁ + b2·x₂ − a1·y₁ − a2·y₂`

Full precision and one second of input and output are in four files in `schemas/fixtures/v1`: `filter-250hz.json`, `filter-500hz.json`, and the same with `-notch60`. **Every implementation must agree within 1e-6.** TypeScript and a separate Python calculation already do.

The same chain prepares offline data, so training sees the signal that the recogniser will see. In a model manifest `training.preprocessing` names filters, rates, units and the segmenter.

In Python, `scipy.signal.lfilter` [S14] needs starting values (`lfiltic`) that match step 4. `filtfilt`, `sosfiltfilt`, `nk.eog_clean` and `mne.filter` are **not** replacements: they look into the future or use other limits. NeuroKit2 alone offers six pass bands for EOG [S12].

**Why no high-pass against drift:** in a comparison of five methods on real EOG, frequent resetting and differencing were significantly better than high-pass, wavelets and polynomials [R03]. Our resting level, renewed before every movement, is a form of resetting. Differencing would change the shape from which blinks are recognised. The comparison was made with other people and another device; A2 and B1 repeat it when D01 is cleared. A joint estimate of angle and drift [R24] stays an idea for later.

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
| Exchange | ONNX with **opset 21 and IR version 10**, set explicitly. The standard values of `onnx` 1.24.0 (opset 29, IR 14) could be loaded neither by ONNX Runtime 1.32.0 in Python nor by 1.31.1 in the browser. Table of versions: [S09] |
| Names | input `features`, output `scores`. Exporters often add a `label` output; remove it, and switch `zipmap` off |
| Parity | Python and browser differ by at most 1e-5. Tried with a hand-made linear model: 1.2e-7 |
| Manifest | `model-manifest` beside the file. The loader checks the checksum and refuses anything that does not fit |
| Forbidden | `pickle`, `joblib` and `.pt` files as a delivery: opening them can run foreign code [S07] |
| Browser runtime | `onnxruntime-web` is **optional and not approved**: its smallest WebAssembly file is 14.8 MB (3.8 MB compressed). A linear model can instead be written as 65 numbers and a few lines of TypeScript |

### 7.3 Answering

- `label` is the class with the largest score, unless that score is below `rejectBelow`, the two best are too close, or the input lies outside what the model knows. Then `label` is `uncertain` and `rejected` is `true`.
- `no_event` is a real class. Without it, every natural blink becomes a command.
- The gate stays unchanged behind the model.

### 7.4 From file to use, and back

| Step | Check | If it fails |
|---|---|---|
| 1. Read the manifest | Schema; same major contract version; `status` is `approved` | `MODEL_UNAVAILABLE` |
| 2. Read the file | SHA-256 equals the manifest, **before** it is opened | `MODEL_UNAVAILABLE` |
| 3. Look at the model | Opset, IR, names, shapes `[n, 12]` and `[n, 5]` | `MODEL_UNAVAILABLE` |
| 4. Compare the preparation | Feature set and version, class order, filters, rate, unit | matching code, for example `FILTER_MISMATCH` |
| 5. Trial | At least 20 reference segments give the scores of the manifest within 1e-5 | `MODEL_UNAVAILABLE` |
| 6. Use | 50 ms limit, refusal | threshold recogniser |

**Parity is shown in four places with the same segments:** scikit-learn in Python, ONNX Runtime in Python, the form used in the browser, and the features in both languages. Equal scores are not enough: label and refusal must be equal too, also for segments near `rejectBelow`.

State on 2027-01-01: the **form** of the file was tested with a hand-made linear model in Python and in the browser package. Export from scikit-learn was **not run**; Windows blocked the package on the computer used. B1 does this first on another computer.

**Fallback:** the threshold recogniser is always built in. At any failure it takes over, and the screen names the recogniser in use. Never use two at the same time.

**Rollback:** the lead sets `status` to `withdrawn`, the next release contains the previous approved model or none. Calibrations of people stay valid as long as the feature set is the same.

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

## 10. Training and evaluation protocol

### 10.1 Rules

1. **One evidence class per manifest.** Synthetic, public, bench and human data are never joined and never reported in one number.
2. **Split by person** (`participantKey`), not by movement. If a dataset has several sessions, also report a test on sessions that were not in training. If it has one session or does not separate them, say "not testable".
3. All choices (features, limits, model) are made on `train` and `validation`. `test` is used once per published result.
4. Labels made by an algorithm (`labelSource: algorithm`) are no evidence for an algorithm. The event labels of [D03] are of this kind.
5. Unlabelled data ([D06], [D07]) is never given a gesture label to train with.
6. Every downloaded file is stored outside the repository with address, date and checksum in the `dataset-entry`.
7. Nothing is used before the lead has set `useCleared`.
8. Benchmark seeds 7001 to 7005 are for measuring only, never for tuning.
9. Overlapping sources count as one: [D04], [D05] and [D08].

### 10.2 Annotations

One `gesture-annotation` per movement: start and end in signal time, label, source of the label, `intentional`, `certain`, code of the annotator.

| `labelSource` | Meaning | Use |
|---|---|---|
| `human` | A person marked the signal | training, test |
| `prompted` | Time of the instruction, not of the movement | training after the reaction time was looked at; test with a stated tolerance |
| `simulator` | Known exactly | `synthetic` only |
| `algorithm` | Made by a program | training after a check by a person; **not** as test |

A second person marks a part again without seeing the first marks. Report how often both agree. The number of movements marked twice is written in the plan before the start.

### 10.3 Steps

| # | Step | Result |
|---|---|---|
| 1 | Write the plan: question, manifest, classes, measures, limits | Plan, before looking at results |
| 2 | Outer split by person with `LeaveOneGroupOut` for up to about 20 people, otherwise `GroupKFold` [S13] | No person on both sides, checked by `validate.mjs` |
| 3 | Inside the training part: inner split by person for all choices | Limit, model, `rejectBelow` |
| 4 | Scaling is learned on training people only, inside the scikit-learn pipeline | No leak |
| 5 | Classes of different size: `class_weight="balanced"`; never copy movements before splitting | Counts per class and split |
| 6 | First the threshold recogniser, then logistic regression, then random forest, on the same segments | One table |
| 7 | Confidence: reliability curve on validation; sigmoid calibration if needed [S08] | `scoreKind` is `calibrated_probability` only after this step, before it `uncalibrated` |
| 8 | Test once | Report |

**The same again:** versions from the lockfile, seed 7 for everything random (`random_state=7`), manifest and commit named. A second run on the same computer gives the same counts.

Personal limits need movements of the person. They come from a separate calibration part of each test person and are **not** counted in the test.

### 10.4 Measures

A command is *correct* if its label is equal and its time overlaps a marked movement. Each marked movement counts once.

| Measure | Formula |
|---|---|
| Precision of a class | correct / all answers with this class |
| Recall of a class | correct / all movements of this class |
| F1 | 2 × precision × recall / (precision + recall); also as mean over the classes |
| Missed | intended movements without a command / all intended movements |
| Refused | `uncertain` / all segments |
| **False commands per minute** | commands without an intended movement / minutes without one |
| Confidence | reliability curve and Brier score; only for probabilities |

With `no_event` in the table of confusions a refused movement is shown in its own column `uncertain`.

### 10.5 Report

- Numbers first: people, sessions, movements per class, minutes. Percentages only beside counts.
- **One line per person**, then median and range. A mean alone hides the person for whom it fails; in [R10] one of three people with ALS had 67 %.
- Table of confusions for each recogniser, as counts.
- One table per evidence class. Never a sum over classes of evidence.
- What was not tested.
- No comparison with percentages from papers: other movements, people and devices [R20], [R21].

| Evidence class | May show | May not show |
|---|---|---|
| `synthetic` | The program does what it should | Anything about eyes |
| `public_dataset` | Whether a method works with other people's recordings | How our board or intended users behave |
| `bench` | Transfer and timing of the board | Anything about eyes |
| `human_study` | What happened with these people | Medical benefit |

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
- Versions follow `MAJOR.MINOR.PATCH`, starting with 0.1.0. Tags: `v0.1.0` for programs, `contract-v1.1.0` for contracts, `model-NAME-v0.1.0` for models.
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
| G2 Unit | `npm test`; `pytest` for Python | owner | all pass; the original had 380 tests on 2027-01-01, fewer needs a reason |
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
| RK-01 | Somebody attaches electrodes although electrical safety is not confirmed | 2 | 3 | **6** | Forbidden; the app refuses eye control by USB; the session schema refuses USB with electrodes | lead, A1 |
| RK-02 | Recognition does not work with real eyes | 3 | 3 | **9** | Say so openly; public EOG data first; no promises | B1 |
| RK-03 | A wrong command speaks for a person | 2 | 3 | **6** | Gate, questions before speaking, refusal when in doubt | lead, B2 |
| RK-04 | Teams start from different states | 3 | 3 | **9** | Commit and tag before the start (D-003) | lead |
| RK-05 | Contract is changed by agreement in a chat | 2 | 3 | **6** | Checksums, one way to change | lead |
| RK-06 | NeuroBridge has no licence | 3 | 2 | **6** | Decide (D-002) | lead |
| RK-07 | Datasets are used without permission | 2 | 3 | **6** | `useCleared`; write to the authors | A3, lead |
| RK-08 | Good results through a leak between training and test | 2 | 3 | **6** | Split by person, automatic check | A3, B1 |
| RK-09 | Limits made for microvolts are wrong for counts | 3 | 2 | **6** | Check with bench data, later a contract version 2 | B1, B3 |
| RK-10 | Recordings of people reach a public repository | 1 | 3 | 3 | `.gitignore`, `gitleaks`, storage outside | all |
| RK-11 | Windows blocks Python packages. On the lead's computer a policy blocked parts of scikit-learn, and a Python loaded by `uv` | 3 | 2 | **6** | Train on a computer or service where it is allowed; do not switch the protection off | B1, lead |
| RK-12 | Browser tests fail under load | 3 | 1 | 3 | Run alone, repeat alone | B2 |
| RK-13 | One person knows the whole | 2 | 2 | 4 | This specification, owners per module | lead |
| RK-15 | Natural blinks trigger commands | 3 | 3 | **9** | Question before speaking; measure at rest and while reading; D-034 | B1, B2, B3 |
| RK-16 | HELP is taken for an alarm | 2 | 3 | **6** | Text on the screen, training, other way to call | lead, B2 |
| RK-17 | Movements become weaker with time or illness [R11] | 2 | 3 | **6** | Quick new calibration; reminder when quality falls | B3 |
| RK-14 | A dependency breaks or is attacked | 2 | 2 | 4 | Lockfiles, audits, few packages | lead |

## 16. Order of integration

1. Lead: commit the present state, choose the licence, split `gestureCalibration.ts`, tag `v0.1.0` and `contract-v1.1.0`.
2. Lead: create the team repositories from the tag.
3. Each module: its boundary test first, then its work.
4. Early trial: after the first finished module of each team, one integration pull request with something small. It tests the way, not the function.
5. Then module by module: A2, A1, A3, B3, B1, B2. Never two modules in one pull request.
6. After each merge: all gates, tag, both teams take the new tag.

## 17. Checklists

**Before the work starts (lead)**

- [ ] State committed and tagged
- [ ] Specification approved, decisions D-001, D-002, D-003, D-012, D-013 and D-033 answered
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
- [ ] `training.preprocessing` is filled in and equal to section 4
- [ ] Compared with the threshold recogniser on the same manifest, with counts per person
- [ ] Steps 1 to 6 of section 7.4 were run, with their output
- [ ] Refuses noise, artifacts and natural blinks in the test
- [ ] Lead has set the status

## 18. Recovery after faults

| Fault | What the system does | What the person sees and can do | Origin |
|---|---|---|---|
| One sample damaged or not a number | Refuses and counts it | Nothing; quality falls if it happens often | existing |
| Step in time of more than 40 ms or three periods | Filters, resting level and open segment start again | The movement is not recognised; repeat it | existing |
| Same or older sample | Refused | Nothing | existing |
| No data for 1500 ms | Quality none, no commands | "No data" and what to check | existing |
| Board gone | Source disconnected, no commands | Connect again; text stays | existing |
| Board back | New stream; rest of 2 s before commands are expected | Look straight ahead for a moment | existing; not tested with a real board |
| Signal poor | Gate refuses | Reason in words | existing |
| Calibration does not fit | Gate refuses | "Calibrate again" with reason | existing |
| Movement uncertain | No command | Refusal is shown; repeat it | existing |
| Model missing, damaged or slow | Threshold recogniser | Recogniser in use is named | proposed |
| Wrong command | The screen offers undo or the way back | Undo; look left at a question to cancel | existing |
| Speech does not work | Text stays visible | Another voice; show the screen | existing |
| Page closed or crashed | A running recording is saved about every second and offered again | Open again. After connecting a board, eye control is off until somebody switches it on | existing |
| Storage full | Saving is reported as failed | Export, then delete | existing |

After any fault the safe state is: **no command**. Nobody repeats an old command automatically after recovery.

## 19. Measuring from end to end

![From the sample to speech](../architecture/diagrams/end-to-end.svg)

| Point | Moment | Clock |
|---|---|---|
| Tm | End of the movement in the signal, from the annotation or simulator | signal time |
| T0 | The last sample that was needed is in the page | `performance.now()` |
| T1 | It is filtered | same |
| T2 | The recogniser gives its event | same |
| T3 | The gate has decided | same |
| T4 | The screen has received the command | same |
| T5 | The change is painted: first `requestAnimationFrame` after the next one | same |
| T6 | The browser reports that speech has started (`start` event) | same |

| Time | From, to | Known today |
|---|---|---|
| Decision | Tm → T2 | `synthetic`: median 88 ms and 95th percentile 456 ms with a steady signal; 200 and 522 ms with strong drift; 407 and 1328 ms with artifacts |
| Cost per sample | T0 → T1 and recogniser | 0.0137 ms on one computer |
| Model | inside T1 → T2 | no model exists |
| Gate | T2 → T3 | not measured |
| Visible answer | Tm → T5 | **not measured** |
| Speech | T3 → T6 | **not measured**; includes the question and the voice |
| Delay of the board | sample taken → T0 | **not measured**; USB and Bluetooth differ |

Rules:

- At least 100 commands per setting. Report **median and 95th percentile**, count, computer, browser, source. No mean alone.
- Single stages are measured in the same run. Percentiles of stages are **not** added.
- The wait for a second blink is part of the time. It is the price of `double_blink`, not a fault.
- The time of the answering person at a question is reported separately.
- The `start` event of the browser is not the sound. Who needs that records sound and screen.
- T4 to T6 need measuring points in the application. They are **not built**; the lead decides on a small change for them.

**There is no target yet.** The literature gives times for other tasks, for example 4.14 s per choice in [R08]. First measure on the weakest computer in use, then the lead sets limits. Until then the rule is: not worse than the last release on the same computer.

### False commands and reliability

| Test | How | Report |
|---|---|---|
| Rest | Nobody wants anything; looking ahead | False commands per minute |
| Reading | Reading a text on the screen | same |
| Conversation | Talking and looking around | same |
| Commands | Each movement on request in mixed order | Correct, wrong, missed, refused |
| Recovery | Cable pulled, page reloaded, filter changed | Time until the first correct command; number of commands in between, which must be **0** |
| Long run | One hour with the simulator | Lost samples, memory, errors |

At present these run with the simulator only. With people they need the approvals of the master specification, section 8.

**How long must it be quiet?** If there is no false command in *T* minutes, the true rate is with 95 % confidence below about 3 / *T* per minute. Zero in 10 minutes therefore means only "below 0.3 per minute". To show a rate like the 0.03 per minute reported in [R08], at least 100 quiet minutes are needed.

**Comparison with papers:** the blink spellers [R08] and [R09] accept a blink only in time with a flashing button. NeuroBridge accepts a blink at any time. Our rate can therefore be higher, and it has to be measured (D-034). In [R07] speech has to confirm the blink; in NeuroBridge a question does this before speaking.

## 20. Gestures: meaning, time and rest

Five classes: `left`, `right`, `blink`, `double_blink`, `no_event`. **No other class is added in contract version 1.**

| Word | Meaning | Result | Command? |
|---|---|---|---|
| Intentional blink | One blink meant as a command, as strong and long as in the calibration | `blink` | yes, after the gate |
| Natural blink | Blink without intention. In annotations `natural_blink`, `intentional: false` | should be `no_event` or refused | **no** |
| Double blink | Two intentional blinks within the time of the profile | `double_blink` | yes, after the gate |
| Unintentional movement | Looking around, reading, head, face, cable | `no_event` or refused | no |
| Neutral state | Eyes rest. There is no segment and so no event | nothing | no |
| `no_event` | Class of a model: a segment without command | `no_event` | no |
| Unknown movement | A movement outside the list, for example up or circles | `uncertain` or `no_event` | no |
| `uncertain` | The recogniser refuses to decide. Not a class | `uncertain` with reason | no |
| Rejected command | Recognised, but the gate refused | event with reason | no |
| Stale result | Later than 1000 ms, or a model answer after 50 ms | thrown away | no |

**The system cannot read intention.** It only sees shape, size and duration. A natural blink that looks like an intentional one becomes a command. In the simulator natural blinks are shorter (240 against 360 ms); whether that is so for a real person has to be measured.

### Times

| Value | Now | Origin |
|---|---|---|
| Rest before a movement | at least 160 ms; 2 s at the start of a recording | existing; rule |
| Width of a blink | 0.75 to 2.5 times the width in the calibration | existing |
| Gap in a double blink | at least 150 ms; longest gap from the calibration | existing |
| Each blink of a double blink | at least 0.75 times the shorter calibrated blink | existing |
| Longest movement | 2400 ms, then `uncertain` | existing |
| Between two commands | 300 ms, adjustable | existing |
| Late movement | not used after 1000 ms | existing |

These are settings of the program, tested with generated signals. They are not findings about people.

### Repeating and resting

- One movement gives at most one command. Looking aside for 0.3, 1 or 2 seconds gave exactly one `left`; for 5 seconds `uncertain` twice and no command (tried with the program and a generated signal).
- For a second `left` the eyes return to the middle first. The way back gave no command in these trials.
- **A third blink after a double blink** is an event of its own. With the standard pause of 300 ms the gate refused it up to 750 ms after the second blink; from 850 ms on it acted as `blink` (finding F-17, generated signals). With the pause set to 0 this happened from 550 ms on. So the pause is a safety setting: a value below 300 ms needs the lead's approval. B1 adds a test through recogniser **and** gate; the rest belongs to D-034.
- Comfortable movements are better than large ones: a person in the locked-in state found strong eye movements an obstacle [R12]. So calibration asks for movements that can be repeated without effort.
- People need breaks. Pause switches eye control off, and only a deliberate action should switch it on.

### Later

Written patterns as in [R01] or direct choice of a key as in [R02] would need new classes or an estimate of the angle. Both mean a new major version, new data and new tests. Until then WRITE works by scanning with four commands. Nobody prepares hidden classes for this now.

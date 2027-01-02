# NeuroBridge open-source research

| | |
|---|---|
| Status | Research result, for approval by the project lead |
| Research date | **2026-12-31 and 2027-01-01** |
| Authority | Facts about outside resources: version, licence, suitability. Numbers in brackets such as [R12] point to the [references](NEUROBRIDGE_RESEARCH_REFERENCES.md) |

## 1. Result

The app needs **no new package**. Around it, NeuroBridge needs few tools:

| Purpose | Tools |
|---|---|
| Contracts | JSON Schema 2020-12, Ajv with ajv-formats, `jsonschema` |
| Offline work with signals and data | Python 3.12, NumPy, SciPy, pandas |
| Learning experiments | scikit-learn, ONNX, skl2onnx, ONNX Runtime |
| Quality | the existing Node tests, pytest, Ruff, GitHub Actions, gitleaks, pip-audit |

- **Most useful dataset:** Malta EOG dataset 1. It has left, right and blink, two channels like ours, and several sessions. No licence is published, so somebody has to ask first.
- **No dataset matches NeuroBridge completely.** None was made with the NPG Lite, none has intentional double blinks as commands, and none is in converter counts.
- **Classical methods before deep learning.** The labelled data are few, and our 12 features describe the movements directly.

## 2. Method

1. Official project page, repository and package registry first, then papers and dataset pages.
2. Versions and licences were read from PyPI, npm and GitHub, not from memory. "Active" means: commits or a release within the last months before the research date.
3. Packages proposed for use were compared with the OSV database: no known vulnerability on the research date.
4. Datasets were opened where the download was small enough, to check channels, rate and labels.
5. "None found" means that no licence was found. It does not mean that use is free. **Without a licence, all rights stay with the authors.**

**Recommendation:** *Adopt* = use. *Adapt* = take ideas, not code. *Evaluate* = allowed for a trial after the lead agrees. *Reject* = do not use now.

## 3. Resources in detail

### Acquisition and hardware

#### Chords-Python: Evaluate

| | |
|---|---|
| GitHub | <https://github.com/upsidedownlabs/Chords-Python> |
| Documentation | <https://docs.upsidedownlabs.tech/software/> |
| Latest version | `chordspy` 0.2.2, 2026-10-15 |
| Language | Python |
| Purpose | Receives and streams data of Upside Down Labs boards |
| Useful here | Second program for recording from the same board; CSV and LSL output |
| EOG | Example for blinks with a running mean limit; no validation found |
| Hardware | Reads firmware of the same maker; not tried with our board |
| Licence | MIT |
| Activity | pushed 2026-10-15 |
| Limits | Fixes old exact versions: `numpy` 2.1.3, `neurokit2` 0.2.10; Python below 3.14 |
| Security, dependencies | Must live in its own environment |
| Effort | Low as a separate tool, high as a library |
| Team | A1 |
| Reason | For comparison in bench tests. The app has its own tested parser |

#### Lab Streaming Layer, pylsl: Evaluate

| | |
|---|---|
| GitHub | <https://github.com/sccn/liblsl> |
| Documentation | <https://labstreaminglayer.readthedocs.io/> |
| Latest version | liblsl 1.17.7, `pylsl` 1.20.1 |
| Language | C++, Python |
| Purpose | Moves time series between programs in a network with common time |
| Useful here | Recording together with other laboratory devices |
| EOG | Any signal |
| Hardware | Independent |
| Licence | MIT |
| Activity | liblsl release 2026-04-22 |
| Limits | A browser cannot use it directly; needs a helper program |
| Security, dependencies | Opens the local network |
| Effort | High |
| Team | A1, A3 |
| Reason | Optional. Only if a second device must be recorded at the same time |

### Signal processing

#### NumPy: Adopt

| | |
|---|---|
| GitHub | <https://github.com/numpy/numpy> |
| Documentation | <https://numpy.org/doc/stable/> |
| Latest version | 2.6.0, 2026-12-28 |
| Language | Python, C |
| Purpose | Arrays |
| Useful here | Base of all offline work |
| EOG | General |
| Hardware | – |
| Licence | BSD-3-Clause and other permissive parts |
| Activity | active |
| Limits | Python 3.12 or newer |
| Security, dependencies | No known vulnerability (OSV) |
| Effort | Low |
| Team | A2, A3, B1 |
| Reason | Everything else needs it |

#### SciPy: Adopt

| | |
|---|---|
| GitHub | <https://github.com/scipy/scipy> |
| Documentation | <https://docs.scipy.org/doc/scipy/> |
| Latest version | 1.18.1, 2026-08-21 |
| Language | Python, C, Fortran |
| Purpose | Filters, spectra, statistics |
| Useful here | `lfilter` rebuilds the real-time chain; `resample_poly` for public datasets; `loadmat` for the Malta files |
| EOG | General |
| Hardware | – |
| Licence | BSD-3-Clause |
| Activity | active |
| Limits | `filtfilt` and `sosfiltfilt` use the future, so they never fit real time |
| Security, dependencies | No known vulnerability. `loadmat` reads foreign files: download only from the source |
| Effort | Low |
| Team | A2, A3, B1 |
| Reason | Standard for filters; the project already checked its filters against it |

#### pandas: Adopt

| | |
|---|---|
| GitHub | <https://github.com/pandas-dev/pandas> |
| Documentation | <https://pandas.pydata.org/docs/> |
| Latest version | 3.1.2, 2026-11-30 |
| Language | Python |
| Purpose | Tables |
| Useful here | CSV, event tables, evaluation by person and session |
| EOG | General |
| Hardware | – |
| Licence | BSD-3-Clause |
| Activity | active |
| Limits | Not for real time |
| Security, dependencies | No known vulnerability |
| Effort | Low |
| Team | A3, B1 |
| Reason | Reading and grouping of datasets |

#### NeuroKit2: Evaluate

| | |
|---|---|
| GitHub | <https://github.com/neuropsychology/NeuroKit> |
| Documentation | <https://neuropsychology.github.io/NeuroKit/functions/eog.html> |
| Latest version | 0.3.0, 2026-11-01 |
| Language | Python |
| Purpose | Processing of biosignals |
| Useful here | `eog_clean`, `eog_findpeaks`, `eog_features`: **real EOG functions** |
| EOG | Blinks on the **vertical** channel of complete recordings. No left or right |
| Hardware | – |
| Licence | MIT |
| Activity | pushed 2026-12-28 |
| Limits | Works on the whole recording, not sample by sample; `eog_clean` has six variants with different limits |
| Security, dependencies | Brings scikit-learn and matplotlib; no known vulnerability. Could not be started on the audit computer (blocked by its application control) |
| Effort | Medium |
| Team | A2, A3 |
| Reason | Second opinion for blink marks offline. Never in training data as a filter |

#### MNE-Python: Evaluate

| | |
|---|---|
| GitHub | <https://github.com/mne-tools/mne-python> |
| Documentation | <https://mne.tools/stable/> |
| Latest version | 1.13.2, 2026-09-11 |
| Language | Python |
| Purpose | Analysis of EEG and MEG |
| Useful here | Reads BDF and EDF; `find_eog_events` |
| EOG | Finds blinks as **disturbance of EEG**. Not a recogniser of eye commands |
| Hardware | Many laboratory devices by file |
| Licence | BSD-3-Clause |
| Activity | active |
| Limits | Large; made for EEG |
| Security, dependencies | No known vulnerability |
| Effort | Medium |
| Team | A3 |
| Reason | Only if a BDF dataset is cleared for use |

### Machine learning

#### scikit-learn: Adopt

| | |
|---|---|
| GitHub | <https://github.com/scikit-learn/scikit-learn> |
| Documentation | <https://scikit-learn.org/stable/> |
| Latest version | 1.10.0, 2026-12-09 |
| Language | Python, Cython |
| Purpose | Classical machine learning |
| Useful here | Logistic regression, random forest, calibration of probabilities, `GroupKFold` and `LeaveOneGroupOut` for splits by person |
| EOG | General; works on our 12 features |
| Hardware | – |
| Licence | BSD-3-Clause |
| Activity | active |
| Limits | No rejection of unknown movements by itself: `no_event` class and `rejectBelow` are needed |
| Security, dependencies | Never exchange `pickle` or `joblib` files. Partly blocked on the audit computer |
| Effort | Low |
| Team | B1 |
| Reason | Fits few data and few features; small, explainable models |

#### ONNX: Adopt

| | |
|---|---|
| GitHub | <https://github.com/onnx/onnx> |
| Documentation | <https://onnx.ai/onnx/> |
| Latest version | 1.24.0, 2026-12-18 |
| Language | Python, C++ |
| Purpose | Open file format for models |
| Useful here | Exchange between training and use |
| EOG | Independent |
| Hardware | – |
| Licence | Apache-2.0 |
| Activity | active |
| Limits | Standard opset 29 and IR 14 could not be loaded by the tested runtimes |
| Security, dependencies | A file holds no Python code, unlike pickle; still check its checksum |
| Effort | Low |
| Team | B1 |
| Reason | One format for Python and browser. **Write opset 21, IR 10** |

#### skl2onnx: Adopt

| | |
|---|---|
| GitHub | <https://github.com/onnx/sklearn-onnx> |
| Documentation | <https://onnx.ai/sklearn-onnx/> |
| Latest version | 1.21.0, 2026-12-10 |
| Language | Python |
| Purpose | Writes scikit-learn models as ONNX |
| Useful here | Export |
| EOG | Independent |
| Hardware | – |
| Licence | Apache-2.0 |
| Activity | active |
| Limits | Not every model type; `zipmap` must be off |
| Security, dependencies | No known vulnerability |
| Effort | Low |
| Team | B1 |
| Reason | Official way from scikit-learn. **Export itself not tested here**, see section 7 |

#### ONNX Runtime (Python): Adopt

| | |
|---|---|
| GitHub | <https://github.com/microsoft/onnxruntime> |
| Documentation | <https://onnxruntime.ai/docs/> |
| Latest version | 1.32.0, 2026-11-13 |
| Language | C++, Python |
| Purpose | Runs ONNX models |
| Useful here | Parity test after export; CPU is enough |
| EOG | Independent |
| Hardware | – |
| Licence | MIT |
| Activity | active |
| Limits | No package for Python 3.15 |
| Security, dependencies | No known vulnerability |
| Effort | Low |
| Team | B1 |
| Reason | Reference for the scores |

#### ONNX Runtime Web: Evaluate

| | |
|---|---|
| GitHub | <https://github.com/microsoft/onnxruntime> |
| Documentation | <https://onnxruntime.ai/docs/tutorials/web/> |
| Latest version | 1.31.1, 2026-10-26 |
| Language | TypeScript, WebAssembly |
| Purpose | Runs ONNX models in the browser |
| Useful here | Use of a model inside NeuroBridge |
| EOG | Independent |
| Hardware | Browser |
| Licence | MIT |
| Activity | active |
| Limits | 14.8 MB WebAssembly, 3.8 MB compressed |
| Security, dependencies | Files must be served by NeuroBridge, not from another server |
| Effort | Medium |
| Team | B1 |
| Reason | Only when a model beats the threshold recogniser and is too complex for a few lines of TypeScript |

### Communication

#### Web Speech API: Adopt

| | |
|---|---|
| GitHub | <https://github.com/WebAudio/web-speech-api> |
| Documentation | <https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API> |
| Latest version | browser |
| Language | – |
| Purpose | Speech output of the browser |
| Useful here | Existing READ, WRITE, HELP |
| EOG | – |
| Hardware | – |
| Licence | Web standard draft |
| Activity | maintained |
| Limits | Voices differ by computer. Voices marked "online" send text to their provider |
| Security, dependencies | Prefer local voices |
| Effort | None |
| Team | B2 |
| Reason | Already in use, no dependency |

#### Cboard: Adapt

| | |
|---|---|
| GitHub | <https://github.com/cboard-org/cboard> |
| Documentation | <https://www.cboard.io/en/help> |
| Latest version | 1.43.0, 2026-12-29 |
| Language | JavaScript, React |
| Purpose | Communication boards with symbols and speech |
| Useful here | **Ideas only:** boards by topic, order of phrases, output line |
| EOG | None; touch, mouse and switches |
| Hardware | – |
| Licence | GPL-3.0. Symbols: Mulberry CC BY-SA 4.0, ARASAAC CC BY-**NC**-SA 4.0 |
| Activity | active |
| Limits | Large application with a server |
| Security, dependencies | Copying code would put the GPL on NeuroBridge |
| Effort | – |
| Team | B2 |
| Reason | Interaction ideas. **No code, no symbols** |

#### Open Board Format: Evaluate

| | |
|---|---|
| GitHub | <https://github.com/open-aac/openboardformat> |
| Documentation | <https://www.openboardformat.org/> |
| Latest version | pushed 2025-01-13 |
| Language | Specification |
| Purpose | Exchange of communication boards |
| Useful here | Import and export of phrases later |
| EOG | – |
| Hardware | – |
| Licence | MIT (repository) |
| Activity | little activity |
| Limits | Made for grids of buttons |
| Security, dependencies | – |
| Effort | Medium |
| Team | B2 |
| Reason | Only if users ask to bring their boards along |

### Accessibility

#### WCAG 2.2: Adopt

| | |
|---|---|
| GitHub | <https://github.com/w3c/wcag> |
| Documentation | <https://www.w3.org/TR/WCAG22/> |
| Latest version | Recommendation, 2024-12-12 edition |
| Language | Standard |
| Purpose | Rules for accessible web content |
| Useful here | Contrast, keyboard, target size, focus, reduced motion |
| EOG | Does not cover eye control itself |
| Hardware | – |
| Licence | W3C Document License |
| Activity | maintained |
| Limits | Many rules need people to check them |
| Security, dependencies | – |
| Effort | Medium |
| Team | B3 |
| Reason | Level AA as aim. Conformance is **not** claimed |

#### ARIA Authoring Practices: Adopt

| | |
|---|---|
| GitHub | <https://github.com/w3c/aria-practices> |
| Documentation | <https://www.w3.org/WAI/ARIA/apg/> |
| Latest version | living document |
| Language | Guide |
| Purpose | Patterns for dialogs, tabs, menus |
| Useful here | Keyboard behaviour of new controls |
| EOG | – |
| Hardware | – |
| Licence | W3C licences |
| Activity | maintained |
| Limits | Advice, not a standard. Examples need testing with screen readers |
| Security, dependencies | – |
| Effort | Low |
| Team | B3 |
| Reason | Only where HTML has no fitting element |

#### axe-core: Evaluate

| | |
|---|---|
| GitHub | <https://github.com/dequelabs/axe-core> |
| Documentation | <https://www.deque.com/axe/core-documentation/> |
| Latest version | 4.14.1, 2026-11-16 |
| Language | JavaScript |
| Purpose | Finds accessibility errors automatically |
| Useful here | Would add rules to the existing audit in `scripts/audit.js` |
| EOG | – |
| Hardware | – |
| Licence | MPL-2.0: changes to its own files must be published; use as a test tool is unproblematic |
| Activity | active |
| Limits | Finds only a part of all problems |
| Security, dependencies | Development only |
| Effort | Low |
| Team | B3 |
| Reason | When the existing audit no longer suffices |

### APIs and data validation

#### JSON Schema 2020-12: Adopt

| | |
|---|---|
| GitHub | <https://github.com/json-schema-org/json-schema-spec> |
| Documentation | <https://json-schema.org/specification> |
| Latest version | 2020-12 |
| Language | Specification |
| Purpose | Description of JSON |
| Useful here | All contracts |
| EOG | Independent |
| Hardware | – |
| Licence | BSD-3-Clause or AFL-3.0 |
| Activity | maintained |
| Limits | Cannot express rules over many samples |
| Security, dependencies | – |
| Effort | Low |
| Team | Lead |
| Reason | One description for TypeScript and Python |

#### Ajv, ajv-formats: Adopt

| | |
|---|---|
| GitHub | <https://github.com/ajv-validator/ajv> |
| Documentation | <https://ajv.js.org/> |
| Latest version | 8.21.0 and 3.0.1 |
| Language | TypeScript |
| Purpose | Checks JSON against a schema |
| Useful here | `validate.mjs` |
| EOG | Independent |
| Hardware | – |
| Licence | MIT |
| Activity | active |
| Limits | Import `ajv/dist/2020`, otherwise the draft is refused |
| Security, dependencies | Development only, own folder; no known vulnerability |
| Effort | Low |
| Team | Lead |
| Reason | Fast, complete, already used for this contract |

#### jsonschema: Adopt

| | |
|---|---|
| GitHub | <https://github.com/python-jsonschema/jsonschema> |
| Documentation | <https://python-jsonschema.readthedocs.io/> |
| Latest version | 4.26.0, 2026-01-07 |
| Language | Python |
| Purpose | The same in Python |
| Useful here | `validate.py` |
| EOG | Independent |
| Hardware | – |
| Licence | MIT |
| Activity | active |
| Limits | `format` is not checked without extras |
| Security, dependencies | No known vulnerability |
| Effort | Low |
| Team | A3, B1 |
| Reason | Second, independent check |

### Testing and infrastructure

#### Node.js test runner with tsx: Adopt

| | |
|---|---|
| GitHub | <https://github.com/privatenumber/tsx> |
| Documentation | <https://nodejs.org/api/test.html> |
| Latest version | Node 24 LTS, tsx 4.23.16 installed |
| Language | TypeScript |
| Purpose | Unit tests |
| Useful here | 309 existing tests |
| EOG | – |
| Hardware | – |
| Licence | MIT |
| Activity | active |
| Limits | – |
| Security, dependencies | – |
| Effort | None |
| Team | all |
| Reason | Already in use. A second test runner would only add work |

#### pytest: Adopt

| | |
|---|---|
| GitHub | <https://github.com/pytest-dev/pytest> |
| Documentation | <https://docs.pytest.org/> |
| Latest version | 9.2.0, 2026-10-27 |
| Language | Python |
| Purpose | Unit tests |
| Useful here | Tests of `python/` |
| EOG | – |
| Hardware | – |
| Licence | MIT |
| Activity | active |
| Limits | – |
| Security, dependencies | No known vulnerability |
| Effort | Low |
| Team | A2, A3, B1 |
| Reason | Standard |

#### Ruff: Adopt

| | |
|---|---|
| GitHub | <https://github.com/astral-sh/ruff> |
| Documentation | <https://docs.astral.sh/ruff/> |
| Latest version | 0.17.8, 2026-12-17 |
| Language | Rust |
| Purpose | Checks and formats Python |
| Useful here | One tool for style |
| EOG | – |
| Hardware | – |
| Licence | MIT |
| Activity | active |
| Limits | Before 1.0 rules may change: fix the version |
| Security, dependencies | – |
| Effort | Low |
| Team | A2, A3, B1 |
| Reason | Replaces several tools |

#### GitHub Actions: Adopt

| | |
|---|---|
| GitHub | <https://github.com/actions> |
| Documentation | <https://docs.github.com/en/actions> |
| Latest version | checkout 7.0.1, setup-node 7.2.0, setup-python 7.1.0 |
| Language | YAML |
| Purpose | Automatic checks |
| Useful here | Gates of the integration standard |
| EOG | – |
| Hardware | – |
| Licence | Actions: MIT |
| Activity | active |
| Limits | Browser tests need real time |
| Security, dependencies | Fix actions by commit number, read-only permission |
| Effort | Low |
| Team | Lead |
| Reason | The repositories are on GitHub |

#### Gitleaks: Adopt

| | |
|---|---|
| GitHub | <https://github.com/gitleaks/gitleaks> |
| Documentation | <https://github.com/gitleaks/gitleaks#readme> |
| Latest version | 8.30.1 |
| Language | Go |
| Purpose | Finds keys and passwords in commits |
| Useful here | Gate G12 |
| EOG | – |
| Hardware | – |
| Licence | MIT |
| Activity | active |
| Limits | Does not recognise personal data in recordings |
| Security, dependencies | – |
| Effort | Low |
| Team | Lead |
| Reason | Small, independent of the app |

#### pip-audit: Adopt

| | |
|---|---|
| GitHub | <https://github.com/pypa/pip-audit> |
| Documentation | <https://github.com/pypa/pip-audit#readme> |
| Latest version | 2.10.1, 2026-06-10 |
| Language | Python |
| Purpose | Finds packages with known vulnerabilities |
| Useful here | Gate G12 |
| EOG | – |
| Hardware | – |
| Licence | Apache-2.0 |
| Activity | active |
| Limits | Known problems only |
| Security, dependencies | – |
| Effort | Low |
| Team | Lead |
| Reason | Counterpart of `npm audit` |

#### Playwright: Evaluate

| | |
|---|---|
| GitHub | <https://github.com/microsoft/playwright> |
| Documentation | <https://playwright.dev/> |
| Latest version | 1.66.1, 2026-12-17 |
| Language | TypeScript |
| Purpose | Browser tests |
| Useful here | Firefox and WebKit, if they must be supported |
| EOG | – |
| Hardware | The board connection was tested in Chrome only |
| Licence | Apache-2.0 |
| Activity | active |
| Limits | Large download; second way of testing |
| Security, dependencies | Development only |
| Effort | Medium |
| Team | Lead |
| Reason | Own Chrome runner with 150 tests exists |


## 4. EOG datasets

All were recorded with other devices than the NPG Lite. A3 keeps one `dataset-entry` for each.

### 4.1 Malta EOG dataset 1: the best fit

| | |
|---|---|
| Source | University of Malta, Centre for Biomedical Cybernetics, [R20]; zip, 12.2 MB |
| People, sessions | 6 healthy people, 3 sessions each, 300 trials per person |
| Channels | 2 bipolar: row 1 horizontal, row 2 vertical |
| Sampling rate, unit | 256 Hz; unit **not stated** |
| Labels | `ControlSignal` 1 centre to target, 2 back, 3 blink; also the angles of the target. These are the **instructions**, not marks of the real start. A value 30 is in the data and not explained |
| Already filtered | 0 to 30 Hz, 50 Hz notch |
| Consent | Written consent and ethics approval are stated |
| Licence | **None found** |
| Citation | doi:10.1016/j.bspc.2019.101738 |
| Use | Direction and blink, unknown people, unknown sessions. No double blinks. Needs 256 Hz filters |

### 4.2 Malta datasets 2 and 3

Dataset 2: 10 people, 4 single electrodes, 200 trials each, 256 Hz. Dataset 3: with head movement and head position. Same page, no licence found. Useful later for robustness. The page names a fourth dataset; no download was found.

### 4.3 Leiden EOG-LNT, the starting reference

| | |
|---|---|
| Source | Figshare [R22], code on GitHub [R23] |
| People, sessions | 27 healthy people, 1 session. So **no test between sessions** |
| Channels | 2. Channel 1 vertical, channel 2 horizontal: the **opposite** of our order |
| Sampling rate, unit | 250 Hz; unit not stated in the files |
| Labels | 0 unknown, 1 fixation, 2 saccade, 3 blink. Made **by an algorithm**. No directions, no intended commands |
| Licence | **Unclear:** the repository says CC BY 4.0, the Figshare interface gave no licence, the article is CC BY-NC-ND 4.0 |
| Use | Are natural blinks and ordinary looking about refused? Not for left and right |

### 4.4 Others

| Dataset | People | Channels, rate | Labels | Licence | Judgement |
|---|---|---|---|---|---|
| Eye-writing, PLOS ONE [R24], [R25] | 6 in the paper, 3 in the file S2 | H and V, 1000 Hz | 12 strokes of Katakana | CC BY 4.0 | Other movements. Robustness only |
| UCR EOGHorizontalSignal [R26] and EOGVerticalSignal | not named in the split | one channel per set, length 1250 | 12 classes, 362 training and 362 test | CC BY 4.0 | Good for trying tools. **Cannot** show success with new people |
| EyewritingNumber [R27], [R28] | 18 healthy, 3 recordings each | 2048 Hz, BioSemi, BDF | 10 numerals | **none found** | Reject until licensed. Data of people with ALS are not public |
| Hide My Gaze EOG [R29] | 15 | glasses, 120 Hz, 12 bit | 380 gestures in 81 passwords | "free to use for research and teaching purposes" | Gestures with closed eyes, other electrode places |
| Mendeley w7hm97cts5 [R30] | 4 | vertical only, 1000 Hz | resting line, fixation | CC BY 4.0 | Drift and noise |
| J!NS MEME raw EOG [R31] | 16 | glasses, 2 weeks, about 21 GB | tiredness, no movements | CC BY 4.0 | Reject |

### 4.5 Not EOG

EEGEyeNet [R32] and "Consumer-grade EEG-based Eye Tracking" [R33] hold brain signals with a camera eye tracker. They must not be listed as EOG. An EEG recording with a few EOG channels for cleaning is not an EOG gesture dataset either.

## 5. What research says

| Finding | Source | Consequence |
|---|---|---|
| Recognition that does not depend on the person is hard; the authors name large differences between people | Eye-writing, PLOS ONE [R24] | Personal calibration stays |
| A glasses study reports 97 % for **4 depth gestures** of people not seen in training (20 people, 1520 examples) | VergeIO, preprint [R34] | Possible, but other gestures, electrodes and device. **Not transferable** to NeuroBridge |
| One study tests by leaving out whole sessions | Heliyon 2024 [R35] | Our rule for splits |
| Overviews of EOG interfaces show many small studies with different set-ups | [R36], [R37] | Percentages from papers cannot be compared with ours |
| Published pass bands for blinks differ: 0.25–7.5, 1–10, 1–20, 1.5–15 Hz and others | Source code of NeuroKit2 [R38] | There is no single right filter. Our 20 Hz limit lies at the upper end, without a high-pass |

False commands per minute matter most for us. We found **no** comparable figure in the literature read.

## 6. Classical or deep learning

| Question | Classical (scikit-learn) | Deep learning |
|---|---|---|
| Labelled data needed | Few | Many. We have none of our own |
| Input | 12 explained features | Raw windows; unit, rate and filter matter even more |
| Explaining a refusal | Possible | Hard |
| Size in the browser | 65 numbers for a linear model | Runtime of 14.8 MB and a model file |
| Result across people | Must be shown | Must be shown |

**Recommendation:** threshold recogniser as it is → logistic regression → small random forest. Look at a small temporal network only when a cleared dataset has enough people and the classical model has reached its limit.

Confidence: check with a reliability curve on `validation`, then sigmoid calibration. Isotonic calibration needs more data. Rejecting the unknown: `no_event` as a class, a limit for the best score, and a check whether the features lie inside the range seen in training.

## 7. Licences

| Licence | Found in | Use in NeuroBridge |
|---|---|---|
| MIT, BSD, ISC, Apache-2.0 | all adopted packages | Permitted, also commercially. Keep the licence text; Apache also its `NOTICE` |
| MPL-2.0 | axe-core | As a test tool without effect. Publish changes to its own files |
| GPL-3.0, AGPL-3.0 | Cboard, OptiKey, AsTeRICS AAC, board firmware, LSL connector, eSpeak NG, Piper | **No code** in NeuroBridge while D-002 is open. Running them as a separate program is not copying |
| CC BY 4.0 | several datasets | Permitted with credit. A trained model should name them too |
| CC BY-NC-SA 4.0 | ARASAAC symbols | No commercial use. Do not use |
| CC BY-SA 4.0 | Mulberry symbols | Changed versions must keep the licence. Do not use without need |
| None | Chords-Web, Malta datasets, EyewritingNumber | **No use** until the authors agree in writing |

NeuroBridge itself has no licence. That does not stop the teams from using permissive packages, but it must be settled before outside people contribute or reuse anything. This is a technical reading of the licences, not legal advice.

## 8. Limits of this research

- **Not run here:** NeuroKit2, scikit-learn models and the export from scikit-learn to ONNX. Windows application control blocked parts of these packages on the computer used. It was not circumvented. The path to ONNX was tried with a hand-made linear model instead.
- **Not read in full:** papers behind a payment wall, among them those of the Malta datasets. Figures come from the dataset page.
- **Not opened:** the J!NS MEME, Hide My Gaze and Mendeley data. What is said comes from their pages.
- **Not found:** units of the Malta and Leiden data, a licence for Chords-Web, and the amplification of the NPG Lite.
- No board was connected and no person was recorded.
- The search was broad, but not a systematic review. Versions age; check them again before use.

## 9. Comparison matrix

Everything investigated, in one view.

### Acquisition and hardware

| Resource | Category | Official URL | Licence | EOG suitability | Team | Recommendation | Reason |
|---|---|---|---|---|---|---|---|
| Chords-Python | Acquisition and hardware | <https://github.com/upsidedownlabs/Chords-Python> | MIT | Example for blinks with a running mean limit; no validation found | A1 | **Evaluate** | For comparison in bench tests. The app has its own tested parser |
| Lab Streaming Layer, pylsl | Acquisition and hardware | <https://github.com/sccn/liblsl> | MIT | Any signal | A1, A3 | **Evaluate** | Optional. Only if a second device must be recorded at the same time |
| Existing NPG Lite driver (`src/device`) | Acquisition and hardware | <https://github.com/upsidedownlabs/Chords-Arduino-Firmware> | own code | Yes, two of six inputs | A1 | **Adopt** | USB tested with one real board, without electrodes |
| Chords-Web | Acquisition and hardware | <https://github.com/upsidedownlabs/Chords-Web> | **none found** | Display with EOG filter | A1 | **Reject** | Without a licence nothing may be copied. Use as a separate website for comparison is possible |
| Chords-Arduino-Firmware | Acquisition and hardware | <https://github.com/upsidedownlabs/Chords-Arduino-Firmware> | GPL-3.0 | Raw signal | A1 | **Evaluate** | Runs on the board as a separate program. Read for facts; do not copy into the app. Flash only when the lead decides |
| NPG-Lite-Arduino-Firmware | Acquisition and hardware | <https://github.com/upsidedownlabs/NPG-Lite-Arduino-Firmware> | GPL-3.0 | Raw signal | A1 | **Evaluate** | As above |
| Chords-LSL-Connector | Acquisition and hardware | <https://github.com/upsidedownlabs/Chords-LSL-Connector> | GPL-3.0 | Raw signal | A1 | **Evaluate** | Separate desktop program that names the NPG Lite; only with LSL |
| BrainFlow | Acquisition and hardware | <https://github.com/brainflow-dev/brainflow> | MIT | General | A1 | **Reject** | Its list of boards does not name the NPG Lite |
| OpenBCI GUI | Acquisition and hardware | <https://github.com/OpenBCI/OpenBCI_GUI> | MIT | Display | A1 | **Reject** | Other hardware |

### Signal processing

| Resource | Category | Official URL | Licence | EOG suitability | Team | Recommendation | Reason |
|---|---|---|---|---|---|---|---|
| NumPy | Signal processing | <https://github.com/numpy/numpy> | BSD-3-Clause and other permissive parts | General | A2, A3, B1 | **Adopt** | Everything else needs it |
| SciPy | Signal processing | <https://github.com/scipy/scipy> | BSD-3-Clause | General | A2, A3, B1 | **Adopt** | Standard for filters; the project already checked its filters against it |
| pandas | Signal processing | <https://github.com/pandas-dev/pandas> | BSD-3-Clause | General | A3, B1 | **Adopt** | Reading and grouping of datasets |
| NeuroKit2 | Signal processing | <https://github.com/neuropsychology/NeuroKit> | MIT | Blinks on the **vertical** channel of complete recordings. No left or right | A2, A3 | **Evaluate** | Second opinion for blink marks offline. Never in training data as a filter |
| MNE-Python | Signal processing | <https://github.com/mne-tools/mne-python> | BSD-3-Clause | Finds blinks as **disturbance of EEG**. Not a recogniser of eye commands | A3 | **Evaluate** | Only if a BDF dataset is cleared for use |
| PyWavelets | Signal processing | <https://github.com/PyWavelets/pywt> | MIT | Not specific | A2 | **Reject** | No need shown; drift is already handled by resting level and line |
| BioSPPy | Signal processing | <https://github.com/scientisst/BioSPPy> | BSD-3-Clause | None found | A2 | **Reject** | No advantage over SciPy |
| EOGERT | Signal processing | <https://github.com/bwrc/eogert> | MIT | Fixation, saccade, blink | A2 | **Reject** | MATLAB, 2016. Read as a method |

### Datasets and research

| Resource | Category | Official URL | Licence | EOG suitability | Team | Recommendation | Reason |
|---|---|---|---|---|---|---|---|
| Malta EOG dataset 1 | Datasets and research | <https://www.um.edu.mt/cbc/ourprojects/eyecon/eogdataset/> | **none found** | Yes: left and right jumps, blinks | A3, B1 | **Evaluate** | Best fit. **Ask for permission first** |
| Malta EOG datasets 2, 3 | Datasets and research | <https://www.um.edu.mt/cbc/ourprojects/eyecon/eogdataset/> | **none found** | Yes: 4 electrodes, head movement in 3 | A3, B1 | **Evaluate** | As above; second step |
| Leiden EOG-LNT | Datasets and research | <https://doi.org/10.6084/m9.figshare.27156459> | Repository: CC BY 4.0; Figshare field empty | Yes: jump, fixation, blink; **no direction** | A3, B1 | **Evaluate** | For refusing natural blinks. Settle the licence; labels come from an algorithm |
| Eye-writing, PLOS ONE, S2 | Datasets and research | <https://zenodo.org/records/4281189> | CC BY 4.0 | Yes: Katakana strokes, no commands | A3 | **Evaluate** | Robustness test only |
| UCR EOGHorizontalSignal, EOGVerticalSignal | Datasets and research | <https://zenodo.org/records/11190930> | CC BY 4.0 | Yes: 12 stroke classes, people not named | B1 | **Evaluate** | Trying the tools. Results say nothing about new people |
| Hide My Gaze EOG | Datasets and research | <https://ambientintelligence.aalto.fi/projects/hide_my_gaze> | "free to use for research and teaching purposes" | Yes: gesture passwords, other device | A3 | **Evaluate** | No open licence; research only |
| Mendeley w7hm97cts5 | Datasets and research | <https://data.mendeley.com/datasets/w7hm97cts5/2> | CC BY 4.0 | Yes: **vertical only**, 4 people | A3 | **Evaluate** | Small; drift and noise only |
| J!NS MEME raw EOG | Datasets and research | <https://zenodo.org/records/7839052> | CC BY 4.0 | Yes: no movement labels, about 21 GB | A3 | **Reject** | Large without usable labels |
| EyewritingNumber | Datasets and research | <https://github.com/EyeWriting/EyewritingNumber> | **none found** | Yes: numerals, 18 people | A3 | **Reject** | Until a licence exists |
| EEGEyeNet | Datasets and research | <https://arxiv.org/abs/2111.05100> | not needed | **No: EEG with an eye tracker** | – | **Reject** | Not an EOG dataset |

### Machine learning

| Resource | Category | Official URL | Licence | EOG suitability | Team | Recommendation | Reason |
|---|---|---|---|---|---|---|---|
| scikit-learn | Machine learning | <https://github.com/scikit-learn/scikit-learn> | BSD-3-Clause | General; works on our 12 features | B1 | **Adopt** | Fits few data and few features; small, explainable models |
| ONNX | Machine learning | <https://github.com/onnx/onnx> | Apache-2.0 | Independent | B1 | **Adopt** | One format for Python and browser. **Write opset 21, IR 10** |
| skl2onnx | Machine learning | <https://github.com/onnx/sklearn-onnx> | Apache-2.0 | Independent | B1 | **Adopt** | Official way from scikit-learn. **Export itself not tested here**, see section 7 |
| ONNX Runtime (Python) | Machine learning | <https://github.com/microsoft/onnxruntime> | MIT | Independent | B1 | **Adopt** | Reference for the scores |
| ONNX Runtime Web | Machine learning | <https://github.com/microsoft/onnxruntime> | MIT | Independent | B1 | **Evaluate** | Only when a model beats the threshold recogniser and is too complex for a few lines of TypeScript |
| PyTorch | Machine learning | <https://github.com/pytorch/pytorch> | BSD-style and others | Possible | B1 | **Reject** | For now: too few labelled data. Look again with at least one cleared dataset and a beaten baseline |
| TensorFlow | Machine learning | <https://github.com/tensorflow/tensorflow> | Apache-2.0 | Possible | B1 | **Reject** | As PyTorch; two frameworks would be worse still |
| tsfresh | Machine learning | <https://github.com/blue-yonder/tsfresh> | MIT | Not specific | B1 | **Reject** | Hundreds of features for few data invite chance results |

### Communication

| Resource | Category | Official URL | Licence | EOG suitability | Team | Recommendation | Reason |
|---|---|---|---|---|---|---|---|
| Web Speech API | Communication | <https://github.com/WebAudio/web-speech-api> | Web standard draft | – | B2 | **Adopt** | Already in use, no dependency |
| Cboard | Communication | <https://github.com/cboard-org/cboard> | GPL-3.0. Symbols: Mulberry CC BY-SA 4.0, ARASAAC CC BY-**NC**-SA 4.0 | None; touch, mouse and switches | B2 | **Adapt** | Interaction ideas. **No code, no symbols** |
| Open Board Format | Communication | <https://github.com/open-aac/openboardformat> | MIT (repository) | – | B2 | **Evaluate** | Only if users ask to bring their boards along |
| AsTeRICS AAC | Communication | <https://github.com/asterics/AsTeRICS-AAC> | AGPL-3.0 | Input by other tools | B2 | **Reject** | Ideas already considered by the project; no code |
| OptiKey | Communication | <https://github.com/OptiKey/OptiKey> | GPL-3.0 | No; camera eye trackers | B2 | **Reject** | Needs the position of the gaze, which our EOG does not give. Windows only |
| react-simple-keyboard | Communication | <https://github.com/hodgef/react-simple-keyboard> | MIT | No | B2 | **Reject** | The app has a keyboard that can be scanned |
| eSpeak NG | Communication | <https://github.com/espeak-ng/espeak-ng> | GPL-3.0 | – | B2 | **Reject** | Licence; the browser speaks already |
| Piper | Communication | <https://github.com/OHF-Voice/piper1-gpl> | GPL-3.0 | – | B2 | **Reject** | As eSpeak NG. Voices have their own licences |

### Accessibility

| Resource | Category | Official URL | Licence | EOG suitability | Team | Recommendation | Reason |
|---|---|---|---|---|---|---|---|
| WCAG 2.2 | Accessibility | <https://github.com/w3c/wcag> | W3C Document License | Does not cover eye control itself | B3 | **Adopt** | Level AA as aim. Conformance is **not** claimed |
| ARIA Authoring Practices | Accessibility | <https://github.com/w3c/aria-practices> | W3C licences | – | B3 | **Adopt** | Only where HTML has no fitting element |
| axe-core | Accessibility | <https://github.com/dequelabs/axe-core> | MPL-2.0: changes to its own files must be published; use as a test tool is unproblematic | – | B3 | **Evaluate** | When the existing audit no longer suffices |

### APIs and data validation

| Resource | Category | Official URL | Licence | EOG suitability | Team | Recommendation | Reason |
|---|---|---|---|---|---|---|---|
| JSON Schema 2020-12 | APIs and data validation | <https://github.com/json-schema-org/json-schema-spec> | BSD-3-Clause or AFL-3.0 | Independent | Lead | **Adopt** | One description for TypeScript and Python |
| Ajv, ajv-formats | APIs and data validation | <https://github.com/ajv-validator/ajv> | MIT | Independent | Lead | **Adopt** | Fast, complete, already used for this contract |
| jsonschema | APIs and data validation | <https://github.com/python-jsonschema/jsonschema> | MIT | Independent | A3, B1 | **Adopt** | Second, independent check |
| Zod, Valibot | APIs and data validation | <https://github.com/colinhacks/zod> | MIT | – | Lead | **Reject** | A second definition of the same shapes |
| Pydantic | APIs and data validation | <https://github.com/pydantic/pydantic> | MIT | – | A3, B1 | **Reject** | As Zod; JSON Schema and dataclasses suffice |
| FastAPI, Express, Fastify | APIs and data validation | <https://github.com/fastapi/fastapi> | MIT | – | Lead | **Reject** | There is no server |
| ws, websockets | APIs and data validation | <https://github.com/websockets/ws> | MIT; BSD-3-Clause | – | Lead | **Reject** | No second process. Browsers bring WebSocket themselves |

### Testing and infrastructure

| Resource | Category | Official URL | Licence | EOG suitability | Team | Recommendation | Reason |
|---|---|---|---|---|---|---|---|
| Node.js test runner with tsx | Testing and infrastructure | <https://github.com/privatenumber/tsx> | MIT | – | all | **Adopt** | Already in use. A second test runner would only add work |
| pytest | Testing and infrastructure | <https://github.com/pytest-dev/pytest> | MIT | – | A2, A3, B1 | **Adopt** | Standard |
| Ruff | Testing and infrastructure | <https://github.com/astral-sh/ruff> | MIT | – | A2, A3, B1 | **Adopt** | Replaces several tools |
| GitHub Actions | Testing and infrastructure | <https://github.com/actions> | Actions: MIT | – | Lead | **Adopt** | The repositories are on GitHub |
| Gitleaks | Testing and infrastructure | <https://github.com/gitleaks/gitleaks> | MIT | – | Lead | **Adopt** | Small, independent of the app |
| pip-audit | Testing and infrastructure | <https://github.com/pypa/pip-audit> | Apache-2.0 | – | Lead | **Adopt** | Counterpart of `npm audit` |
| Playwright | Testing and infrastructure | <https://github.com/microsoft/playwright> | Apache-2.0 | – | Lead | **Evaluate** | Own Chrome runner with 150 tests exists |
| Vitest | Testing and infrastructure | <https://github.com/vitest-dev/vitest> | MIT | – | all | **Reject** | Would replace 309 working tests without gain |
| ESLint with typescript-eslint | Testing and infrastructure | <https://github.com/typescript-eslint/typescript-eslint> | MIT | – | Lead | **Reject** | 8.79.0 asks for TypeScript below 6.1; the project uses 7.1.2 |
| Oxlint | Testing and infrastructure | <https://github.com/oxc-project/oxc> | MIT | – | Lead | **Evaluate** | Possible later. Does not depend on the TypeScript version |
| json-schema-to-typescript | Testing and infrastructure | <https://github.com/bcherny/json-schema-to-typescript> | MIT | – | Lead | **Evaluate** | Worked for all 21 schemas; for new shapes |

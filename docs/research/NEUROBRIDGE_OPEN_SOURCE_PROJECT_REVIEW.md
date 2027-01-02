# NeuroBridge open-source project review

| | |
|---|---|
| Status | Research result, for approval by the project lead |
| Research date | **2026-12-31 and 2027-01-01** |
| Authority | Facts about outside programs: version, licence, suitability |
| Related | Papers and standards: [evidence register](NEUROBRIDGE_RESEARCH_EVIDENCE_REGISTER.md). Data: [dataset matrix](NEUROBRIDGE_DATASET_SUITABILITY_MATRIX.md) |

## 1. Result

The app needs **no new package**. Around it, NeuroBridge needs few tools:

| Purpose | Tools |
|---|---|
| Contracts | JSON Schema 2020-12, Ajv with ajv-formats, `jsonschema` |
| Offline work with signals and data | Python 3.12, NumPy, SciPy, pandas |
| Learning experiments | scikit-learn, ONNX, skl2onnx, ONNX Runtime |
| Quality | the existing Node tests, pytest, Ruff, GitHub Actions, gitleaks, pip-audit |

Chords Web and Chords Python serve as independent programs for checking the board. NeuroKit2 and MNE serve as a second opinion on finished recordings. Cboard gives ideas. None of these becomes part of the app.

## 2. Method

1. Official project page, repository and package registry first. Versions and licences were read from PyPI, npm and GitHub, not from memory.
2. Packages proposed for use were compared with the OSV database [S10]: no known vulnerability on the research date.
3. "None found" means that no licence was found. It does not mean that use is free. **Without a licence, all rights stay with the authors.**

**Recommendation:** *Adopt* = use. *Adapt* = take ideas, not code. *Evaluate* = allowed for a trial after the lead agrees. *Reject* = do not use now. "Active" means commits or a release in the months before the research date.

## 3. Projects in detail

### Acquisition and hardware

#### OS01 NPG Lite documentation: Adopt as reference

| | |
|---|---|
| Address | <https://docs.upsidedownlabs.tech/hardware/bioamp/neuro-play-ground-lite/index.html> |
| Publisher | Upside Down Labs, maker of the board |
| Variants | Packs Explorer and Ninja with 3 channels; Beast with 6 channels |
| Converter | ESP32-C6, 12 bit |
| Transmission | USB and Bluetooth, depending on the **firmware** that is on the board |
| Protection | "On-board patient & USB ESD protection"; **no** protection against a battery connected the wrong way round |
| Not stated | Amplification, input range, electrical isolation from a computer, compliance with a safety standard |
| Limits | A statement about one pack or firmware is not valid for every board. Our board answered `NPG-LITE-6CH`; its firmware version is unknown |
| Team | A1 |
| Reason | First source for the board. "ESD protection" protects against a spark. **It is no proof of isolation** and does not lift the ban on electrodes |

#### OS02 Chords Web: Evaluate as separate program, Reject as code

| | |
|---|---|
| GitHub | <https://github.com/upsidedownlabs/Chords-Web> |
| Documentation | <https://docs.upsidedownlabs.tech/software/chords/chords-web/index.html> |
| Language | TypeScript |
| Purpose | Shows and records signals of the boards in a browser |
| Useful here | Independent check of the same board: does another program see the same samples? It offers filters, FFT and CSV |
| Hardware | NPG Lite with 3 or 6 channels, 12 bit, 500 Hz, by serial or Bluetooth |
| Browser | The maker names Chrome, Edge and Opera, and Firefox from version 151 for the serial way; not Safari. NeuroBridge itself was tested in Chrome only |
| Licence | **None found.** All rights stay with the authors |
| Activity | pushed 2026-12-22 |
| Limits | Recordings have no labels of movements. A CSV from it is a recording, **not a gesture dataset** |
| Team | A1 |
| Reason | Comparison on the bench (hardware checklist, B-12). Its code must not be copied |

#### OS03 Chords-Python: Evaluate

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
| Activity | pushed 2026-12-31 |
| Limits | Fixes old exact versions: `numpy` 2.1.3, `neurokit2` 0.2.10; Python below 3.14 |
| Security, dependencies | Must live in its own environment |
| Effort | Low as a separate tool, high as a library |
| Team | A1 |
| Reason | For comparison in bench tests. The app has its own tested parser |

#### OS11 Lab Streaming Layer, pylsl: Evaluate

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

#### OS20 NumPy: Adopt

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

#### OS06 SciPy: Adopt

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

#### OS21 pandas: Adopt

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

#### OS04 NeuroKit2: Evaluate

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

#### OS05 MNE-Python: Evaluate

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

#### OS25 Label Studio: Evaluate

| | |
|---|---|
| GitHub | <https://github.com/HumanSignal/label-studio> |
| Documentation | <https://labelstud.io/> |
| Latest version | 1.23.2 |
| Language | TypeScript, Python |
| Purpose | Marking data by hand, also time series |
| Useful here | Marking the gestures in datasets D01 to D03; a second person can check |
| Licence | Apache-2.0 |
| Activity | pushed 2027-01-01 |
| Limits | Runs as a server of its own on the computer; large. Its output must be converted to `gesture-annotation` |
| Security, dependencies | Own environment; no recordings of people without the rules of the master specification, section 8 |
| Effort | Medium |
| Team | A3 |
| Reason | The app can set markers in recordings already. Try that first |

### Machine learning

#### OS07 scikit-learn: Adopt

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

#### OS08 ONNX: Adopt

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

#### OS26 skl2onnx: Adopt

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

#### OS27 ONNX Runtime (Python): Adopt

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

#### OS09 ONNX Runtime Web: Evaluate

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

#### OS31 Web Speech API: Adopt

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

#### OS10 Cboard: Adapt

| | |
|---|---|
| GitHub | <https://github.com/cboard-org/cboard> |
| Documentation | <https://www.cboard.io/en/help> |
| Latest version | 1.43.0, 2026-12-29 |
| Language | JavaScript, React |
| Purpose | Communication boards with symbols and speech |
| Useful here | **Ideas only:** boards by topic, order of phrases, output line, work without network, speech in more than 40 languages, scanning with a switch |
| EOG | None; touch, mouse and switches |
| Hardware | – |
| Licence | GPL-3.0. Symbols: Mulberry CC BY-SA 4.0, ARASAAC CC BY-**NC**-SA 4.0 |
| Activity | active |
| Limits | Large application with a server |
| Security, dependencies | Copying code would put the GPL on NeuroBridge |
| Effort | – |
| Team | B2 |
| Reason | Interaction ideas. **No code, no symbols** |

#### OS32 Open Board Format: Evaluate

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

#### OS40 WCAG 2.2: Adopt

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

#### OS41 ARIA Authoring Practices: Adopt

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

#### OS42 axe-core: Evaluate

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

#### OS43 access-input: Adapt

| | |
|---|---|
| GitHub | <https://github.com/LE-VAI/access-input> |
| Language | JavaScript |
| Purpose | One layer for switch, gaze and biosignals: every input becomes FOCUS, SELECT or CANCEL |
| Useful here | The same separation as our command gate. Its idea to lengthen the waiting time after many undos is worth a test by B3 |
| EOG | Names blink as a source; no validation with EOG found |
| Licence | MIT |
| Activity | pushed 2026-10-21 |
| Limits | Young, no visible users |
| Team | B2, B3 |
| Reason | Ideas only. The app already has commands and scanning |

### APIs and data validation

#### OS44 JSON Schema 2020-12: Adopt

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

#### OS45 Ajv, ajv-formats: Adopt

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

#### OS46 jsonschema: Adopt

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

#### OS51 Node.js test runner with tsx: Adopt

| | |
|---|---|
| GitHub | <https://github.com/privatenumber/tsx> |
| Documentation | <https://nodejs.org/api/test.html> |
| Latest version | Node 24 LTS, tsx 4.23.16 installed |
| Language | TypeScript |
| Purpose | Unit tests |
| Useful here | 348 existing tests |
| EOG | – |
| Hardware | – |
| Licence | MIT |
| Activity | active |
| Limits | – |
| Security, dependencies | – |
| Effort | None |
| Team | all |
| Reason | Already in use. A second test runner would only add work |

#### OS52 pytest: Adopt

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

#### OS53 Ruff: Adopt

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

#### OS54 GitHub Actions: Adopt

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

#### OS55 Gitleaks: Adopt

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

#### OS56 pip-audit: Adopt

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

#### OS57 Playwright: Evaluate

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

## 4. Classical or deep learning

| Question | Classical (scikit-learn) | Deep learning |
|---|---|---|
| Labelled data needed | Few | Many. We have none of our own |
| Input | 12 explained features | Raw windows; unit, rate and filter matter even more |
| Explaining a refusal | Possible | Hard |
| Size in the browser | 65 numbers for a linear model | Runtime of 14.8 MB and a model file |
| Result across people | Must be shown | Must be shown |

**Recommendation:** threshold recogniser as it is → logistic regression → small random forest. Look at a small temporal network only when a cleared dataset has enough people and the classical model has reached its limit.

Confidence: check with a reliability curve on `validation`, then sigmoid calibration. Isotonic calibration needs more data. Rejecting the unknown: `no_event` as a class, a limit for the best score, and a check whether the features lie inside the range seen in training.

## 5. Licences

| Licence | Found in | Use in NeuroBridge |
|---|---|---|
| MIT, BSD, ISC, Apache-2.0 | all adopted packages | Permitted, also commercially. Keep the licence text; Apache also its `NOTICE` |
| MPL-2.0 | axe-core | As a test tool without effect. Publish changes to its own files |
| GPL-3.0, AGPL-3.0 | Cboard, OptiKey, AsTeRICS AAC, board firmware, LSL connector, eSpeak NG, Piper | **No code** in NeuroBridge while D-002 is open. Running them as a separate program is not copying |
| CC BY 4.0 | several datasets | Permitted with credit. A trained model should name them too |
| CC BY-NC-SA 4.0 | ARASAAC symbols | No commercial use. Do not use |
| CC BY-SA 4.0 | Mulberry symbols | Changed versions must keep the licence. Do not use without need |
| None | Chords-Web; datasets D01 and D09 | **No use** until the authors agree in writing |

NeuroBridge itself has no licence. That does not stop the teams from using permissive packages, but it must be settled before outside people contribute or reuse anything. This is a technical reading of the licences, not legal advice.

## 6. Comparison matrix

Everything investigated. Datasets: [dataset matrix](NEUROBRIDGE_DATASET_SUITABILITY_MATRIX.md).

### Acquisition and hardware

| ID | Resource | Official URL | Licence | EOG suitability | Team | Recommendation | Reason |
|---|---|---|---|---|---|---|---|
| OS03 | Chords-Python | <https://github.com/upsidedownlabs/Chords-Python> | MIT | Example for blinks with a running mean limit; no validation found | A1 | **Evaluate** | For comparison in bench tests. The app has its own tested parser |
| OS11 | Lab Streaming Layer, pylsl | <https://github.com/sccn/liblsl> | MIT | Any signal | A1, A3 | **Evaluate** | Optional. Only if a second device must be recorded at the same time |
| OS12 | Existing NPG Lite driver (`src/device`) | <https://github.com/upsidedownlabs/Chords-Arduino-Firmware> | own code | Yes, two of six inputs | A1 | **Adopt** | USB tested with one real board, without electrodes |
| OS02 | Chords-Web | <https://github.com/upsidedownlabs/Chords-Web> | **none found** | Display with EOG filter | A1 | **Reject** | Without a licence nothing may be copied. Use as a separate website for comparison is possible |
| OS13 | Chords-Arduino-Firmware | <https://github.com/upsidedownlabs/Chords-Arduino-Firmware> | GPL-3.0 | Raw signal | A1 | **Evaluate** | Runs on the board as a separate program. Read for facts; do not copy into the app. Flash only when the lead decides |
| OS14 | NPG-Lite-Arduino-Firmware | <https://github.com/upsidedownlabs/NPG-Lite-Arduino-Firmware> | GPL-3.0 | Raw signal | A1 | **Evaluate** | As above |
| OS15 | Chords-LSL-Connector | <https://github.com/upsidedownlabs/Chords-LSL-Connector> | GPL-3.0 | Raw signal | A1 | **Evaluate** | Separate desktop program that names the NPG Lite; only with LSL |
| OS16 | BrainFlow | <https://github.com/brainflow-dev/brainflow> | MIT | General | A1 | **Reject** | Its list of boards [S15] does not name the NPG Lite |
| OS17 | OpenBCI GUI | <https://github.com/OpenBCI/OpenBCI_GUI> | MIT | Display | A1 | **Reject** | Other hardware |
| OS01 | NPG Lite documentation | <https://docs.upsidedownlabs.tech/hardware/bioamp/neuro-play-ground-lite/index.html> | not stated | EOG named as a use | A1 | **Adopt** as reference | Official facts about the board; gaps are in the card |
| OS18 | Chords-CSV-Plotter | <https://github.com/upsidedownlabs/Chords-CSV-Plotter> | GPL-3.0 | Display of files | A1 | **Evaluate** | As a separate program to look at CSV files. No code |
| OS19 | Eye-BioAmp-Arduino-Firmware | <https://github.com/upsidedownlabs/Eye-BioAmp-Arduino-Firmware> | MIT | Yes, for another board of the maker | A1 | **Evaluate** | Read only. Other hardware; its limits do not apply to the NPG Lite |

### Signal processing

| ID | Resource | Official URL | Licence | EOG suitability | Team | Recommendation | Reason |
|---|---|---|---|---|---|---|---|
| OS20 | NumPy | <https://github.com/numpy/numpy> | BSD-3-Clause and other permissive parts | General | A2, A3, B1 | **Adopt** | Everything else needs it |
| OS06 | SciPy | <https://github.com/scipy/scipy> | BSD-3-Clause | General | A2, A3, B1 | **Adopt** | Standard for filters; the project already checked its filters against it |
| OS21 | pandas | <https://github.com/pandas-dev/pandas> | BSD-3-Clause | General | A3, B1 | **Adopt** | Reading and grouping of datasets |
| OS04 | NeuroKit2 | <https://github.com/neuropsychology/NeuroKit> | MIT | Blinks on the **vertical** channel of complete recordings. No left or right | A2, A3 | **Evaluate** | Second opinion for blink marks offline. Never in training data as a filter |
| OS05 | MNE-Python | <https://github.com/mne-tools/mne-python> | BSD-3-Clause | Finds blinks as **disturbance of EEG**. Not a recogniser of eye commands | A3 | **Evaluate** | Only if a BDF dataset is cleared for use |
| OS22 | PyWavelets | <https://github.com/PyWavelets/pywt> | MIT | Not specific | A2 | **Reject** | No need shown; drift is already handled by resting level and line |
| OS23 | BioSPPy | <https://github.com/scientisst/BioSPPy> | BSD-3-Clause | None found | A2 | **Reject** | No advantage over SciPy |
| OS24 | EOGERT | <https://github.com/bwrc/eogert> | MIT | Fixation, saccade, blink | A2 | **Reject** | MATLAB, 2016. Read as a method |
| OS25 | Label Studio | <https://github.com/HumanSignal/label-studio> | Apache-2.0 | General time series | A3 | **Evaluate** | Marking signals by hand; only if the existing markers do not suffice |

### Machine learning

| ID | Resource | Official URL | Licence | EOG suitability | Team | Recommendation | Reason |
|---|---|---|---|---|---|---|---|
| OS07 | scikit-learn | <https://github.com/scikit-learn/scikit-learn> | BSD-3-Clause | General; works on our 12 features | B1 | **Adopt** | Fits few data and few features; small, explainable models |
| OS08 | ONNX | <https://github.com/onnx/onnx> | Apache-2.0 | Independent | B1 | **Adopt** | One format for Python and browser. **Write opset 21, IR 10** |
| OS26 | skl2onnx | <https://github.com/onnx/sklearn-onnx> | Apache-2.0 | Independent | B1 | **Adopt** | Official way from scikit-learn. **Export itself not tested here**, see section 7 |
| OS27 | ONNX Runtime (Python) | <https://github.com/microsoft/onnxruntime> | MIT | Independent | B1 | **Adopt** | Reference for the scores |
| OS09 | ONNX Runtime Web | <https://github.com/microsoft/onnxruntime> | MIT | Independent | B1 | **Evaluate** | Only when a model beats the threshold recogniser and is too complex for a few lines of TypeScript |
| OS28 | PyTorch | <https://github.com/pytorch/pytorch> | BSD-style and others | Possible | B1 | **Reject** | For now: too few labelled data. Look again with at least one cleared dataset and a beaten baseline |
| OS29 | TensorFlow | <https://github.com/tensorflow/tensorflow> | Apache-2.0 | Possible | B1 | **Reject** | As PyTorch; two frameworks would be worse still |
| OS30 | tsfresh | <https://github.com/blue-yonder/tsfresh> | MIT | Not specific | B1 | **Reject** | Hundreds of features for few data invite chance results |

### Communication

| ID | Resource | Official URL | Licence | EOG suitability | Team | Recommendation | Reason |
|---|---|---|---|---|---|---|---|
| OS31 | Web Speech API | <https://github.com/WebAudio/web-speech-api> | Web standard draft | – | B2 | **Adopt** | Already in use, no dependency |
| OS10 | Cboard | <https://github.com/cboard-org/cboard> | GPL-3.0. Symbols: Mulberry CC BY-SA 4.0, ARASAAC CC BY-**NC**-SA 4.0 | None; touch, mouse and switches | B2 | **Adapt** | Interaction ideas. **No code, no symbols** |
| OS32 | Open Board Format | <https://github.com/open-aac/openboardformat> | MIT (repository) | – | B2 | **Evaluate** | Only if users ask to bring their boards along |
| OS33 | AsTeRICS AAC | <https://github.com/asterics/AsTeRICS-AAC> | AGPL-3.0 | Input by other tools | B2 | **Reject** | Ideas already considered by the project; no code |
| OS34 | OptiKey | <https://github.com/OptiKey/OptiKey> | GPL-3.0 | No; camera eye trackers | B2 | **Reject** | Needs the position of the gaze, which our EOG does not give. Windows only |
| OS35 | react-simple-keyboard | <https://github.com/hodgef/react-simple-keyboard> | MIT | No | B2 | **Reject** | The app has a keyboard that can be scanned |
| OS36 | eSpeak NG | <https://github.com/espeak-ng/espeak-ng> | GPL-3.0 | – | B2 | **Reject** | Licence; the browser speaks already |
| OS37 | Piper | <https://github.com/OHF-Voice/piper1-gpl> | GPL-3.0 | – | B2 | **Reject** | As eSpeak NG. Voices have their own licences |
| OS38 | VoxEase | <https://github.com/TuriSc/voxease> | MIT | None | B2 | **Adapt** | Small board application; ideas for a simple phrase screen |
| OS39 | OpenAAC | <https://github.com/RonanOD/OpenAAC> | Apache-2.0 | None | B2 | **Reject** | Dart; last change November 2024 |

### Accessibility

| ID | Resource | Official URL | Licence | EOG suitability | Team | Recommendation | Reason |
|---|---|---|---|---|---|---|---|
| OS40 | WCAG 2.2 | <https://github.com/w3c/wcag> | W3C Document License | Does not cover eye control itself | B3 | **Adopt** | Level AA as aim. Conformance is **not** claimed |
| OS41 | ARIA Authoring Practices | <https://github.com/w3c/aria-practices> | W3C licences | – | B3 | **Adopt** | Only where HTML has no fitting element |
| OS42 | axe-core | <https://github.com/dequelabs/axe-core> | MPL-2.0: changes to its own files must be published; use as a test tool is unproblematic | – | B3 | **Evaluate** | When the existing audit no longer suffices |
| OS43 | access-input | <https://github.com/LE-VAI/access-input> | MIT | Blink named as a source; no EOG validation found | B2, B3 | **Adapt** | Ideas: FOCUS, SELECT, CANCEL as the only events; waiting time adapts to undo. Young project without users to speak of, so no dependency |

### APIs and data validation

| ID | Resource | Official URL | Licence | EOG suitability | Team | Recommendation | Reason |
|---|---|---|---|---|---|---|---|
| OS44 | JSON Schema 2020-12 | <https://github.com/json-schema-org/json-schema-spec> | BSD-3-Clause or AFL-3.0 | Independent | Lead | **Adopt** | One description for TypeScript and Python |
| OS45 | Ajv, ajv-formats | <https://github.com/ajv-validator/ajv> | MIT | Independent | Lead | **Adopt** | Fast, complete, already used for this contract |
| OS46 | jsonschema | <https://github.com/python-jsonschema/jsonschema> | MIT | Independent | A3, B1 | **Adopt** | Second, independent check |
| OS47 | Zod, Valibot | <https://github.com/colinhacks/zod> | MIT | – | Lead | **Reject** | A second definition of the same shapes |
| OS48 | Pydantic | <https://github.com/pydantic/pydantic> | MIT | – | A3, B1 | **Reject** | As Zod; JSON Schema and dataclasses suffice |
| OS49 | FastAPI, Express, Fastify | <https://github.com/fastapi/fastapi> | MIT | – | Lead | **Reject** | There is no server |
| OS50 | ws, websockets | <https://github.com/websockets/ws> | MIT; BSD-3-Clause | – | Lead | **Reject** | No second process. Browsers bring WebSocket themselves |

### Testing and infrastructure

| ID | Resource | Official URL | Licence | EOG suitability | Team | Recommendation | Reason |
|---|---|---|---|---|---|---|---|
| OS51 | Node.js test runner with tsx | <https://github.com/privatenumber/tsx> | MIT | – | all | **Adopt** | Already in use. A second test runner would only add work |
| OS52 | pytest | <https://github.com/pytest-dev/pytest> | MIT | – | A2, A3, B1 | **Adopt** | Standard |
| OS53 | Ruff | <https://github.com/astral-sh/ruff> | MIT | – | A2, A3, B1 | **Adopt** | Replaces several tools |
| OS54 | GitHub Actions | <https://github.com/actions> | Actions: MIT | – | Lead | **Adopt** | The repositories are on GitHub |
| OS55 | Gitleaks | <https://github.com/gitleaks/gitleaks> | MIT | – | Lead | **Adopt** | Small, independent of the app |
| OS56 | pip-audit | <https://github.com/pypa/pip-audit> | Apache-2.0 | – | Lead | **Adopt** | Counterpart of `npm audit` |
| OS57 | Playwright | <https://github.com/microsoft/playwright> | Apache-2.0 | – | Lead | **Evaluate** | Own Chrome runner with 150 tests exists |
| OS58 | Vitest | <https://github.com/vitest-dev/vitest> | MIT | – | all | **Reject** | Would replace 348 working tests without gain |
| OS59 | ESLint with typescript-eslint | <https://github.com/typescript-eslint/typescript-eslint> | MIT | – | Lead | **Reject** | 8.79.0 asks for TypeScript below 6.1; the project uses 7.1.2 |
| OS60 | Oxlint | <https://github.com/oxc-project/oxc> | MIT | – | Lead | **Evaluate** | Possible later. Does not depend on the TypeScript version |
| OS61 | json-schema-to-typescript | <https://github.com/bcherny/json-schema-to-typescript> | MIT | – | Lead | **Evaluate** | Worked for all 21 schemas; for new shapes |

## 7. Limits of this review

- **Not run here:** NeuroKit2, scikit-learn models and the export from scikit-learn to ONNX. Windows application control blocked parts of these packages on the computer used; it was tried again for version 1.0.1 with the same result and not circumvented. The path to ONNX was tried with a hand-made linear model.
- Chords Web and Chords Python were read, not run. No board was connected.
- Versions age; check them again before use.

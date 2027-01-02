# NeuroBridge architecture

| | |
|---|---|
| Status | **Proposed.** Becomes binding when the project lead approves it ([D-001](../decisions/NEUROBRIDGE_TECHNICAL_DECISION_REGISTER.md)) |
| Contract version | 1.0.0 |
| Audited | 2026-12-31 and 2027-01-01, the working folder on top of commit `67548ff` |
| Authority | This document decides **who owns which file** and **how the folders look**. Field definitions are in the [data contract](../contracts/NEUROBRIDGE_DATA_CONTRACT.md) |

## 1. The existing system

NeuroBridge is a browser application without a server. React 19 and TypeScript (strict) show it, Vite builds it. One `EogEngine` owns the signal; screens only read from it.

![Runtime pipeline and owners](diagrams/runtime-pipeline.svg)

### 1.1 How it was checked

| Check | Result |
|---|---|
| Type check `npm run lint` | passed |
| Unit tests `npm test` | 309 of 309 passed |
| Production build | passed, written to a folder outside the project |
| Browser tests `npm run e2e` | 150 tests, run as two halves at the same time: 147 passed, 3 ran into a time limit. Each of the 3 passed when repeated alone. They depend on real time, so load is the likely cause |
| `npm audit` | 0 known vulnerabilities |
| Import cycles | One, for types only: `engine/calibration.ts` and `utils/gestureCalibration.ts`. None at run time |
| Output against the new schemas | Recording file, calibration file, samples, quality report, events and commands of the real code all fit |

Everything above used generated signals. **No real eye signal has ever been recorded with NeuroBridge**, and no recognition rate for people is known.

### 1.2 Inventory

Size counts lines of TypeScript without tests.

| Part | Files, lines | State | Decision |
|---|---|---|---|
| `src/engine` pipeline, gate, recogniser, recording | 13, 2336 | Works, well tested on synthetic signals | **Reuse.** The reference for every contract |
| `src/device` NPG Lite by USB and Bluetooth | 3, 1280 | USB worked with one real board, without electrodes. Bluetooth only with an artificial board | **Reuse** |
| `src/hardware` USB diagnosis, signal checks | 6, 971 | Works, Windows only | **Reuse** |
| `src/dsp` spectra, display filters, history | 10, 1172 | Works; filters and spectra were checked against SciPy by the project | **Reuse for display only** |
| `src/utils/eogSignalProcessing.ts` offline lab | 1, 1094 | Works | **Reuse for exploration only**, never for training data |
| `src/utils/gestureCalibration.ts` | 1, 963 | Works, but holds both calibration (B3) and classification (B1) | **Split before the teams start**, [D-012](../decisions/NEUROBRIDGE_TECHNICAL_DECISION_REGISTER.md) |
| `src/utils/eogSimulator.ts` | 1, 342 | Works | **Reuse** as test signal |
| `src/components`, `src/hooks`, `src/three` | 93, about 16,300 | Work; READ, WRITE, HELP tested in Chrome | **Reuse** |
| `src/utils/storage.ts`, `recordingStore.ts` | 2, 1020 | Work; data is not encrypted | **Reuse**, limits in the master specification, section 8 |
| `scripts` benchmark, browser tests, USB tools | | Work | **Reuse** |
| Python code for data or models | none, except `scripts/usb-validation/dsp-check.py` | Missing | New |
| Dataset management, annotations, splits | none | Missing | New, A3 |
| Machine learning | none | Missing on purpose: no data to learn from | New, B1, only as an experiment |
| Server, HTTP or WebSocket interface | none | Not needed | Do not add, [D-004](../decisions/NEUROBRIDGE_TECHNICAL_DECISION_REGISTER.md) |
| Automatic checks on GitHub | none | Missing | New, lead |
| Licence of NeuroBridge | none | **Missing. Blocks reuse by others** | Lead decides, [D-002](../decisions/NEUROBRIDGE_TECHNICAL_DECISION_REGISTER.md) |

### 1.3 Findings that can break integration

| # | Finding | Where | Consequence |
|---|---|---|---|
| F-01 | The audited state is not committed. 128 paths are changed or new, among them all of `src/dsp` and `src/hardware` | `git status` | Teams that start from commit `67548ff` start from another program |
| F-02 | Fields ending in `Uv` hold converter counts when the board is used | `ExperimentalThresholds`, `EogSample` | Numbers look like microvolts and are not |
| F-03 | Absolute limits written for microvolts are also used for counts: 20, 22, 30, 40, 60 | `gestureCalibration.ts` | Recognition with the board may refuse or accept wrongly. Listed as known issue 11 |
| F-04 | `diffRmsNoiseUv` is a difference between neighbours, so it depends on the sample rate | `computeRmsDiff` | Values from 250 Hz and 500 Hz cannot be compared |
| F-05 | Three filter chains exist: real-time (notch Q 6, one direction), lab (notch Q 24, both directions), display (0.1 Hz high-pass, other notch) | `engine/filters.ts`, `utils/eogSignalProcessing.ts`, `dsp/displayFilter.ts` | A model trained on the wrong one sees other signals in use |
| F-06 | Four names for the origin of data: `SIMULATED`/`LIVE`, `SIMULATED`/`NPG_LITE`, `simulated`/`live`/`manual`, `SIMULATED`/`IMPORTED_CSV` | several | Wrong comparison of strings |
| F-07 | Three names for a movement: `left`, `look_left`, `LEFT` | recogniser, simulator and calibration steps, markers | Labels that never match |
| F-08 | Live samples are marked `source: 'SIMULATED'` inside the calibration capture and the recogniser window | `engine.ts:509`, `streamingRecognizer.ts:266` | That field must not be trusted. The saved profile carries the right source |
| F-09 | A recording of unknown unit is replayed as `uV` | `recordingSource` in `recording.ts` | The screen shows a unit nobody confirmed |
| F-10 | A JSON export cannot be opened again by the app, only a CSV file | `recordingToJson` | JSON is for other programs |
| F-11 | A recording keeps the two chosen channels, not all six inputs | `RecordedFrame` | Other channels cannot be chosen afterwards |
| F-12 | `rawH` and `rawV` are stored after channel choice and mirroring | `routeSample` | Applying the routing again turns the signal round |
| F-13 | A recording that begins with a movement is recognised wrongly in replay. In a test without rest, the first three of four movements were lost; with 1 s of rest, none | `StreamingRecognizer` | Every recording needs at least 2 s of rest first |
| F-14 | `assessQuality` (A2) needs numbers from the recogniser (B1), and the recogniser needs filtered samples (A2) | `quality.ts`, `streamingRecognizer.ts` | Would become a circular dependency between the teams. Solved in the [API contract](../contracts/NEUROBRIDGE_API_CONTRACT.md), section 2 |
| F-15 | Same names for different things: `QualityInput` and `Finding` exist twice, `ChannelMap` equals `ChannelRouting`, `SessionRecord` is the history of the app and not a recording session | several | Wrong imports |
| F-16 | The `npm` version number is still 0.0.0, and `.env.example` names keys that nothing uses | `package.json`, `.env.example` | No way to name a version |

These are findings, not orders to change code. Changes need their own pull request.

## 2. Target architecture

Nothing in the running application has to be rebuilt. The target adds three things around it: shared contracts, an offline Python workspace, and a place where a model can later replace one function.

![Offline flow](diagrams/offline-data-flow.svg)

**Principles**

1. Everything that runs for the user is TypeScript in the browser. Python is for work with files and never needed to use NeuroBridge.
2. The lead composes the stages. A team delivers functions with agreed inputs and outputs.
3. Raw samples are never overwritten.
4. The command gate belongs to the lead alone. No model and no screen may go round it.
5. The present threshold recogniser stays the default and the fallback. A model has to beat it on the same data first.

## 3. Ownership

One module has one owner. "Owner" means: writes it, tests it, answers for it. Everyone else asks by issue or pull request.

![What crosses the boundary](diagrams/team-boundary.svg)

| Module | Owns these paths | Delivers |
|---|---|---|
| **A1** Hardware, acquisition | `src/device/**`, `src/hardware/**`, `scripts/usb-validation/**` | Raw samples, source descriptor |
| **A2** Signal processing | `src/engine/filters.ts`, `validation.ts`, `quality.ts`, `ringBuffer.ts`; `src/dsp/**`; `src/utils/eogSignalProcessing.ts`, `qualityGauge.ts`, `signalSummary.ts`; `python/nb_signal/processing/**` | Filtered samples, quality report |
| **A3** Datasets, analytics | `src/engine/recording.ts`; `src/utils/recordingStore.ts`, `recordingExport.ts`, `eogSimulator.ts`; `src/hooks/useRecordings.ts`; `src/data/eogLabSamples.ts`; `python/nb_signal/datasets/**` | Recordings, annotations, dataset manifests, test signals |
| **B1** Recognition | `src/engine/streamingRecognizer.ts`, `scenarios.ts`; the classification part of `src/utils/gestureCalibration.ts`; `scripts/bench.ts`; `python/nb_recognition/**` | Recognition events, models, evaluation |
| **B2** Communication website | `src/components/**` except the files of B3; `src/hooks/useSpeech.ts`, `useScanHistory.ts`, `useDiagnostics.ts`; `src/utils/communications.ts`; `src/data/documents.ts`; `src/three/**`; `src/motion.ts`, `src/motionFeatures.ts`; `src/index.css` | READ, WRITE, HELP and all other screens |
| **B3** Calibration, accessibility | `src/engine/calibration.ts`; `src/utils/calibrationFiles.ts`, `appearance.ts`; the calibration part of `src/utils/gestureCalibration.ts`; `src/components/CalibrationView.tsx`; `src/components/advanced/CalibrationSection.tsx`, `GestureSection.tsx`, `TimingSection.tsx`, `AccessibilitySection.tsx`; `scripts/audit.js`, `touch-audit.js` | Calibration profiles, accessibility rules and checks |
| **Lead** | `schemas/**`; `src/engine/types.ts`, `engine.ts`, `pipeline.ts`, `commandGate.ts`, `react.tsx`; `src/App.tsx`, `main.tsx`, `src/types.ts`; `src/utils/storage.ts`, `diagnostics.ts`, `systemInfo.ts`; `scripts/e2e.ts`, `browser.ts`; `package.json`, lockfile, all configuration; `docs/**`; `.github/**` | Contracts, composition, releases |

A test belongs to the owner of the file it tests. `engine.test.ts` and `deviceSafety.test.ts` belong to the lead.

Three rules remove doubt:

- **Team A writes no screens.** If a hardware or signal screen must change, A1, A2 or A3 writes an issue for B2. React hooks listed above under A1 and A3 are state, not screens.
- **The test signal and the recogniser have different owners.** A3 owns the simulator, B1 the recogniser, so nobody tunes the exam to the answer.
- **A path that is not in the table belongs to the lead.**

## 4. Repositories

![Three repositories](diagrams/repositories.svg)

Files keep the **same relative path** in all three repositories. Integration is then a comparison of files, not a move.

**Each team repository starts as a complete copy of the baseline tag.** So the application builds and every test runs there, and nobody has to imitate the other team's parts. The trees in 4.2 and 4.3 show where the team works. **Everything else in the copy is read-only** and is replaced with each new tag of the original.

### 4.1 Original NeuroBridge (lead)

```text
NeuroBridge/
  schemas/                 the only source of contracts
    manifest.json          contract version, status, checksums
    v1/*.schema.json       21 schemas
    examples/v1/           valid and invalid documents
    fixtures/v1/           reference numbers, e.g. the filter
    tools/                 validate.mjs, validate.py, conformance.mjs, docs.mjs
  src/                     the application, folders as they are today
  python/                  new, filled from the teams
    nb_signal/             from Team A
    nb_recognition/        from Team B
  models/                  new: approved model files with their manifests, no others
  scripts/  public/  docs/
```

### 4.2 NeuroBridge-EOG-Engine (Team A)

```text
NeuroBridge-EOG-Engine/
  schemas/                 unchanged copy of a contract release
  src/device/  src/hardware/  src/dsp/
  src/engine/              own files
  src/utils/               own files
  python/nb_signal/        processing/, datasets/, tests/
  python/pyproject.toml    exact versions
  tests/boundary/          writes sample files and checks them with schemas/tools
  docs/  README.md  CHANGELOG.md
```

### 4.3 NeuroBridge-Communication (Team B)

```text
NeuroBridge-Communication/
  schemas/                 unchanged copy of a contract release
  src/engine/              own files
  src/components/  src/hooks/  src/three/
  src/utils/               own files
  python/nb_recognition/   features/, training/, export/, tests/
  python/pyproject.toml    exact versions
  tests/boundary/          reads Team A fixtures, writes events and model outputs
  docs/  README.md  CHANGELOG.md
```

`package.json`, the lockfile and all configuration are part of the read-only copy. Build output (`dist/`), `node_modules/`, environments, datasets, recordings and unapproved models are never committed.

Exported file names must not begin with `neurobridge-` inside a repository: `.gitignore` excludes `neurobridge-*.json` and `neurobridge-*.csv` to keep recordings out, and would silently leave them out of a commit.

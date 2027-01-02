# NeuroBridge team responsibility and handoff

| | |
|---|---|
| Date | 2027-01-01 |
| Status | **Proposed**, for specification 1.0.1 |
| Authority | Who owns which file, what each module delivers, and when it is finished |

## 1. Owners

One module has one owner. "Owner" means: writes it, tests it, answers for it. Everyone else asks by issue or pull request. The people are not named yet (D-013).

| Module | Owns these paths |
|---|---|
| **A1** Hardware, acquisition | `src/device/**`, `src/hardware/**`, `scripts/usb-validation/**` |
| **A2** Signal processing, graphs | `src/engine/filters.ts`, `validation.ts`, `quality.ts`, `ringBuffer.ts`; `src/dsp/**`; `src/utils/eogSignalProcessing.ts`, `qualityGauge.ts`, `signalSummary.ts`; `python/nb_signal/processing/**` |
| **A3** Datasets, recording, analytics | `src/engine/recording.ts`, `insight.ts`, `analysis.ts`; `src/utils/recordingStore.ts`, `recordingExport.ts`, `sessionReport.ts`, `movementTable.ts`, `sampleTimes.ts`, `signalTable.ts`, `eogSimulator.ts`, `recognitionReport.ts`, `recordingLook.ts`; `src/hooks/useRecordings.ts`; `src/data/eogLabSamples.ts`; `python/nb_signal/datasets/**` |
| **B1** Recognition, learning | `src/engine/streamingRecognizer.ts`, `scenarios.ts`; the classification part of `src/utils/gestureCalibration.ts`; `scripts/bench.ts`; `python/nb_recognition/**` |
| **B2** Communication website | `src/components/**` except the files of B3; `src/hooks/useSpeech.ts`, `useScan.ts`, `useScanHistory.ts`, `useDiagnostics.ts`; `src/utils/communications.ts`, `phraseBoard.ts`; `src/data/documents.ts`; `src/three/**`; `src/motion.ts`, `src/motionFeatures.ts`; `src/index.css` |
| **B3** Calibration, accessibility | `src/engine/calibration.ts`, `calibrationState.ts`; `src/utils/calibrationFiles.ts`, `appearance.ts`; the calibration part of `src/utils/gestureCalibration.ts`; `src/components/CalibrationView.tsx`; `src/components/advanced/CalibrationSection.tsx`, `GestureSection.tsx`, `TimingSection.tsx`, `AccessibilitySection.tsx`; `scripts/audit.js`, `touch-audit.js` |
| **Lead** | `schemas/**`; `src/engine/types.ts`, `engine.ts`, `pipeline.ts`, `commandGate.ts`, `react.tsx`; `src/App.tsx`, `main.tsx`, `src/types.ts`, `src/navigation.ts`; `src/utils/storage.ts`, `diagnostics.ts`, `systemInfo.ts`; `scripts/e2e.ts`, `browser.ts`; `package.json`, lockfile, all configuration; `docs/**`; `.github/**` |

- A test belongs to the owner of the file it tests. `engine.test.ts` and `deviceSafety.test.ts` belong to the lead.
- **Team A writes no screens.** A2 is responsible for what a graph shows: values, units, spectra, scaling. B2 draws it. If a signal screen must change, Team A writes an issue for B2.
- A3 owns the simulator, B1 the recogniser, so nobody tunes the exam to the answer.
- **A path that is not in the table belongs to the lead.**

Files used by several owners, and the order of merging: [ownership and merge plan](../integration/NEUROBRIDGE_OWNERSHIP_AND_MERGE_PLAN.md).

![What crosses the boundary](../architecture/diagrams/team-boundary.svg)

## 2. Where two owners meet

| Place | Who decides | Rule |
|---|---|---|
| `gestureCalibration.ts` | B1 until it is split (D-012) | B3 sends pull requests; no change of behaviour during the split |
| Quality needs numbers of the recogniser | Lead, in `pipeline.ts` | Plain numbers only, no import between A2 and B1 |
| Filter settings | A2 the filter, B3 the setting, lead the default | A change makes calibrations invalid |
| Features | B1 | A2 confirms that they are calculated from the real-time signal |
| Annotations | A3 the form and the data, B1 the use | A second person checks a sample |
| Waiting times for choosing | B3 the values, B2 the behaviour | Test with the same list of commands |
| Words on screens about safety | Lead | B2 does not change them alone |

## 3. Order of dependencies

![Order of integration](../architecture/diagrams/integration-dependencies.svg)

Nobody has to wait: examples in `schemas/examples/v1` stand in for a module that is not finished.

## 4. The modules

What already exists for every task, and what each developer does next: [work plan](NEUROBRIDGE_WORK_PLAN.md).

"Evidence" is what the pull request has to show. The gates G1 to G14 are in the [integration standard](../integration/NEUROBRIDGE_INTEGRATION_STANDARD.md), section 12.

### 4.1 A1: Hardware and acquisition

| | |
|---|---|
| Responsible for | Connection by USB and Bluetooth, reading frames, lost and damaged samples, reconnection, description of the source |
| Receives | Bytes of the board; routing chosen by the user |
| Delivers | `raw-eog-sample`, `sourceDescriptor`, bench reports |
| Depends on | Answer of the manufacturer (D-027) for everything about people and microvolts |
| First work | Turn recorded bytes of a bench test into a fixture; boundary test for raw samples |
| Later | Hardware checklist, section 3 of the [release checklist](../quality/NEUROBRIDGE_RELEASE_ACCEPTANCE_CHECKLIST.md) |
| Research | [OS01], [OS02], [OS03] |
| Tests | G1, G2, G3, G4; G14 when the lead agrees |
| Accepted when | Every sample fits the schema; a lost sample leaves a gap in time; nothing is filled in; unplugging ends in "disconnected"; cable connections always say `benchOnly` |
| Evidence | Report with date, firmware answer, duration, received, lost, damaged; class `bench` |
| Must not change alone | `benchOnly`, unit, offset, rate, firmware of the board |

### 4.2 A2: Signal processing and graphs

| | |
|---|---|
| Responsible for | Checking samples, real-time filter, quality report, spectra and values for graphs |
| Receives | `raw-eog-sample`; `unrest` and `referenceAmplitude` as plain numbers from the pipeline |
| Delivers | `processed-eog-sample`, `signal-quality-report`, the same filter in Python |
| Depends on | A1 or the simulator; filter fixtures of the lead |
| First work | Rebuild the filter in Python and pass the four fixtures (50 and 60 Hz, 250 and 500 samples per second) |
| Later | Drift test with the method of [R03] on D01, after permission |
| Research | [R03], [R16], [OS04], [OS06] |
| Tests | G1, G2, G3, G4, G6, G7, G13 |
| Accepted when | All fixtures agree within 1e-6; filters start again after a gap; display filters never reach the recogniser; benchmark not worse |
| Evidence | Output of the fixture test; benchmark before and after; class `synthetic` |
| Must not change alone | Type, Q, limits or order of filters; limits of quality; meaning of `good`, `fair`, `poor`, `none` |

### 4.3 A3: Datasets, recording and analytics

| | |
|---|---|
| Responsible for | Recording, CSV and JSON, simulator, readers for public data, annotations, splits, tables of results |
| Receives | Samples; public files after clearing |
| Delivers | `recording-file`, CSV, `gesture-annotation`, `dataset-entry`, `dataset-manifest` |
| Depends on | Permission (D-026); rule for oblique jumps (D-035) |
| First work | Text for D-026; reader and manifest for a cleared set; until then a synthetic manifest |
| Research | [D01] to [D09], [OS05], [OS21], [OS25] |
| Tests | G1, G2, G3, G4, G8 |
| Accepted when | No person is in two parts; one evidence class; checksums fit; order, sign and rate are written in `transforms`; the original is unchanged; 50 marks per class checked by a person |
| Evidence | Manifest, number of people, sessions and movements per class, licence text |
| Must not change alone | `useCleared`; labels; CSV columns; deleting or repairing samples |

### 4.4 B1: Recognition and learning

| | |
|---|---|
| Responsible for | Resting level, segments, decision, refusal, features, training, evaluation, export |
| Receives | `processed-eog-sample`, `calibration-profile`, `dataset-manifest` |
| Delivers | `recognition-event`, `model-input`, `model-output`, `model-manifest`, benchmark |
| Depends on | A2 for the signal, A3 for data, B3 for limits |
| First work | 12 features in TypeScript and Python with at least 20 reference segments; idle test for D-034 with the simulator; test for a third blink through recogniser and gate (F-17) |
| Later | Logistic regression on a cleared set; export; parity |
| Research | [R02], [R03], [R05], [R08], [R10], [OS07], [OS08], [OS26], [OS27] |
| Tests | G1, G2, G3, G4, G6, G7, G13 |
| Accepted when | Features agree within 1e-5; doubt gives `uncertain`; benchmark not worse; a model fulfils the [integration standard](../integration/NEUROBRIDGE_INTEGRATION_STANDARD.md), sections 7 and 10 |
| Evidence | Counts per person: trials, correct, wrong, missed, refused, false commands, minutes; confusion matrix; seed; class of data |
| Must not change alone | Labels, class order, features, `rejectBelow` after the test, the command gate |

### 4.5 B2: Communication website

| | |
|---|---|
| Responsible for | READ, WRITE, HELP, all screens, speech, history |
| Receives | `communication-command`, state of the engine |
| Delivers | Screens that react to four commands, to keyboard, mouse and touch |
| Depends on | The gate of the lead; timing of B3. Not on finished recognition |
| First work | Test READ, WRITE, HELP with the example commands only |
| Later | Comparison of the options of D-034 on the screen; local voice first (D-036) |
| Research | [R02], [R08], [R17], [OS10], [OS31], [OS38], [OS43] |
| Tests | G1, G2, G3, G9, G10, G11 |
| Accepted when | No screen reads samples to decide; no message from WRITE or HELP is spoken without confirmation in the default settings; nothing is sent anywhere; each refusal is visible; undo works; HELP says that it is no alarm |
| Evidence | Browser tests, pictures of changed screens in all themes |
| Must not change alone | Meaning of the four commands, questions before speaking, safety texts |

### 4.6 B3: Calibration, personalisation and accessibility

| | |
|---|---|
| Responsible for | Guided calibration, profiles, timing, contrast, motion, keyboard, size of targets |
| Receives | Samples during calibration, source, filters |
| Delivers | `calibration-profile`, `calibration-file`, reasons for refusal, accessibility checks |
| Depends on | B1 for what the recogniser needs; A2 for quality |
| First work | Boundary test for profiles; list of checks that need people |
| Later | Guided choice of scanning speed from a measurement, as in [R17]; advice to calibrate again when the quality falls |
| Research | [R11], [R12], [R17], [R19], [S02], [S03], [S04] |
| Tests | G1, G2, G3, G4, G10, G11 |
| Accepted when | A profile of another source, unit, rate, filter or channel is refused with a reason; calibration can be stopped at any time; page check without findings |
| Evidence | Test output; list of what was checked by a person and what was not |
| Must not change alone | Conditions for a valid profile, limits in the recogniser |

### 4.7 Project lead

| | |
|---|---|
| Responsible for | Architecture, contracts, pipeline, gate, priorities, integration, approval, releases |
| Receives | Pull requests, questions, decisions to take |
| Delivers | Contract releases, tags, decisions, the original repository |
| First work | D-001, D-002, D-003, D-012, D-013; letters for D-026 and D-027 |
| Tests | All gates in the original repository |
| Accepted when | The release checklist is filled in |
| Must not do alone | Loosen the gate: a second person reads every change there. Allow electrodes without the confirmation of D-025 |

## 5. Handing over

1. Your module passes its gates in the team repository.
2. Write a pull request with: purpose, shapes, commands and their real results, evidence class, what was **not** tested, way back.
3. The reader in the other team runs the boundary test with your output.
4. The lead repeats all gates in the original and merges one module at a time.
5. Both teams take the new tag.

**Not accepted:** "works for me", a screenshot without commands, results without the class of data, a test that was changed so that it passes.

## 6. For an AI assistant

Give it the master specification, this document, and your module's row in section 4. Its first answer should name the module, the files it may change, the shapes it uses and the tests it will run. It stops and asks when the work needs something from the line "Must not change alone".

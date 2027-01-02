# NeuroBridge master technical specification

| | |
|---|---|
| Version | 1.0.0 |
| Contract version | 1.0.0 |
| Research date | 2026-12-31 and 2027-01-01 |
| Approval | **PROPOSED. Not yet approved by the project lead** |
| For | The six developers A1, A2, A3, B1, B2, B3, their AI coding assistants, and the project lead |

## 1. Start here

NeuroBridge helps people communicate with eye movements. Electrodes beside the eyes pick up small voltages (EOG). The program finds four movements in them and uses them to read, write and ask for help.

```text
EOG signal → processing → data management → recognition → calibration and check → READ, WRITE, HELP
```

**What is true today**

- A browser application with these stages exists and works with **generated** signals.
- One real NPG Lite board sent data by USB, **without electrodes**.
- **No eye signal of a person has been recorded.** No recognition rate for people is known. Never write otherwise.
- Nobody may attach electrodes to a person at present (section 8).

**The five rules that matter most**

1. Change only files that your module owns. A file that is not in the table belongs to the lead.
2. The files in `schemas/` decide what data look like. Never edit your copy.
3. Order `h, v`. Left is negative, right is positive, a blink is positive. Labels are `left`, `right`, `blink`, `double_blink`. Confidence is 0 to 1. Signal time is `timeMs`.
4. In doubt, do nothing: an uncertain movement is never a command.
5. Say with which data you tested: `synthetic`, `bench`, `public_dataset` or `human_study`.

## 2. Which document decides what

If two documents disagree, the one in this table is right. Report the contradiction to the lead.

| Topic | Authority |
|---|---|
| Names, types, limits of data | `schemas/v1/*.schema.json` |
| Rules over several fields | `schemas/tools/contracts.mjs` |
| Meaning: units, time, channels, labels | [Data contract](contracts/NEUROBRIDGE_DATA_CONTRACT.md) |
| Functions, operations, errors, time limits | [API contract](contracts/NEUROBRIDGE_API_CONTRACT.md) |
| Writing, checking and changing schemas | [JSON Schema standard](contracts/NEUROBRIDGE_JSON_SCHEMA_STANDARD.md) |
| Filters, features, models, repositories, tests, failures, risks | [Integration standard](integration/NEUROBRIDGE_INTEGRATION_STANDARD.md) |
| Present system, findings, owners, folders | [Architecture](architecture/NEUROBRIDGE_ARCHITECTURE.md) |
| Outside tools, datasets, licences | [Open-source research](research/NEUROBRIDGE_OPEN_SOURCE_RESEARCH.md) |
| Sources | [References](research/NEUROBRIDGE_RESEARCH_REFERENCES.md) |
| What is decided and what is open | [Decision register](decisions/NEUROBRIDGE_TECHNICAL_DECISION_REGISTER.md) |
| Technology versions, coding rules, privacy and safety | **This document**, sections 5, 6 and 8 |

The PDF contains this document and the others as annexes A to H. The Markdown files are the source; the PDF is produced from them.

## 3. Who does what

| Module | Task | Receives | Delivers |
|---|---|---|---|
| **A1** | Hardware and acquisition | Bytes of the board | Raw samples, source descriptor |
| **A2** | Signal processing | Raw samples | Filtered samples, quality report |
| **A3** | Datasets and analytics | Samples, public datasets | Recordings, annotations, manifests, test signals |
| **B1** | Recognition | Filtered samples, manifests, calibration | Recognition events, models, evaluation |
| **B2** | Communication website | Commands, state of the engine | READ, WRITE, HELP, all screens |
| **B3** | Calibration and accessibility | Samples during calibration | Calibration profiles, accessibility rules and checks |
| **Lead** | Contracts, composition, gate, releases | Pull requests | The original NeuroBridge |

The exact paths are in the [architecture](architecture/NEUROBRIDGE_ARCHITECTURE.md), section 3.

![What crosses the boundary](architecture/diagrams/team-boundary.svg)

Three repositories: the original NeuroBridge (only the lead merges), NeuroBridge-EOG-Engine (Team A), NeuroBridge-Communication (Team B).

## 4. Interfaces in short

| From → to | Shape | Key facts |
|---|---|---|
| A1 → A2 | `raw-eog-sample` | After channel choice and mirroring, in the unit of the source |
| A2 → B1 | `processed-eog-sample` | `offset` subtracted, notch and 20 Hz low-pass; `baseH`, `baseV` added by the pipeline |
| A2 → gate, B2 | `signal-quality-report` | `good`, `fair`, `poor`, `none` |
| A3 → B1 | `dataset-manifest` | Split by person, one evidence class |
| B3 → B1, gate | `calibration-profile` | Valid only for the same source, unit, rate, filter and channels |
| B1 → gate | `recognition-event` | Label or `uncertain`, confidence 0 to 1 |
| B1 → B1, lead | `model-input`, `model-output`, `model-manifest` | 12 features in, 5 scores out |
| Gate → B2 | `communication-command` | Only after all safety checks |

An accepted movement:

<!-- example: recognition-event recognition-event -->
<!-- schema: recognition-event -->
```json
{
  "id": 4,
  "startMs": 1416,
  "endMs": 2096,
  "result": {
    "gesture": "left",
    "activatedCommand": true,
    "requiresConfirmation": false,
    "confidence": 0.94,
    "confidenceBreakdown": { "thresholdMargin": 1, "noiseSeparation": 0.8, "channelPurity": 1 },
    "reason": "Detected left with defined confidence 0.94.",
    "metrics": {
      "peakH": -163.4,
      "peakV": 11.1,
      "baselineH": 0,
      "baselineV": 0,
      "diffRmsNoiseUv": 4.2,
      "crossTalkRatio": 0.07,
      "peakCountV": 0,
      "peakGapMs": null
    },
    "source": "SIMULATED"
  },
  "blinkWidthMs": null
}
```

The command that follows from it:

<!-- example: communication-command communication-command -->
<!-- schema: communication-command -->
```json
{
  "format": "neurobridge-command",
  "version": 1,
  "command": "left",
  "ageMs": 742,
  "eventId": 4,
  "confidence": 0.94,
  "sourceKind": "SIMULATED",
  "calibrationProfileId": null
}
```

## 5. Technology

**No team adds or updates a package without the lead.**

### 5.1 Existing and verified

Versions are those installed on 2027-01-01. The lockfile decides. Licences allow the use.

| Area | Technology | Version | Licence | Owner | Why, and limits |
|---|---|---|---|---|---|
| Runtime for tools | Node.js | **24 LTS** (at least 22.12) | MIT | Lead | Tested with 24.22.1 |
| Packages | npm with `package-lock.json` | 11.19.1 | Artistic-2.0 | Lead | No yarn or pnpm |
| Language | TypeScript, strict | 7.1.2 | Apache-2.0 | all | typescript-eslint and TypeDoc do not support 7 yet |
| Screens | React, React DOM | 19.3.1 | MIT | B2 | |
| Build | Vite, `@vitejs/plugin-react` | 8.4.5, 6.4.0 | MIT | Lead | |
| Styles | Tailwind CSS | 4.3.5 | MIT | B2 | |
| Icons | lucide-react | 0.546.0 | ISC | B2 | 1.x exists; change separately |
| Motion, 3D | motion, three | 15.0.3, 0.188.0 | MIT | B2 | Decoration only; respects reduced motion |
| Tests | Node test runner with tsx | tsx 4.23.16 | MIT | all | 309 tests |
| Browser tests | own runner with installed Chrome | 150 tests | own | Lead | Chrome only, depends on real time |
| Storage | IndexedDB and localStorage | browser | – | A3, lead | Not encrypted |
| Board | Web Serial, Web Bluetooth | browser | – | A1 | Tested in Chrome only |
| Speech | Web Speech API | browser | – | B2 | Voices depend on the computer |
| Files | CSV version 2, JSON version 1 | own | – | A3 | The app opens CSV only |

### 5.2 Proposed

| Area | Technology | Version | Licence | Owner | Reason | Alternative, risk |
|---|---|---|---|---|---|---|
| Contracts | JSON Schema; Ajv; ajv-formats | 2020-12; 8.21.0; 3.0.1 | BSD; MIT; MIT | Lead | One source for both languages | Zod: second definition. Kept in its own folder, not in the app |
| Contracts in Python | jsonschema | 4.26.0 | MIT | A3, B1 | Independent check | Pydantic |
| Language for offline work | Python | **3.12**, allowed `>=3.12,<3.15` | PSF | A2, A3, B1 | Tested with all packages below | 3.15 has no `onnxruntime` package |
| Arrays | NumPy | 2.6.0 | BSD | A2, A3, B1 | Standard | |
| Filters | SciPy | 1.18.1 | BSD | A2, A3, B1 | Standard | Wrong function looks into the future |
| Tables | pandas | 3.1.2 | BSD | A3, B1 | Standard | Polars: no need |
| Learning | scikit-learn | 1.10.0 | BSD | B1 | Few data, clear models | PyTorch: later perhaps |
| Model files | onnx, skl2onnx | 1.24.0, 1.21.0 | Apache-2.0 | B1 | One format for both languages | pickle: unsafe. **Set opset 21, IR 10** |
| Running models | onnxruntime | 1.32.0 | MIT | B1 | Check after export | |
| Python tests, style | pytest, Ruff | 9.2.0, 0.17.8 | MIT | A2, A3, B1 | Standard | |
| Automatic checks | GitHub Actions | see integration standard | MIT | Lead | Same gates for all | |
| Security | npm audit, pip-audit, gitleaks | –, 2.10.1, 8.30.1 | –, Apache-2.0, MIT | Lead | | |

These Python versions were installed together without conflicts.

### 5.3 Optional

Use only after the lead has agreed in an issue: `onnxruntime-web` 1.31.1, NeuroKit2 0.3.0, MNE 1.13.2, pylsl 1.20.1, axe-core 4.14.1, Playwright 1.66.1, Oxlint 1.100.0.

### 5.4 Not used

Server frameworks, a database server, WebSocket, PyTorch, TensorFlow, Zod, Pydantic, Vitest, ESLint, code of Chords-Web, Cboard, OptiKey or AsTeRICS. Reasons: [research, section 9](research/NEUROBRIDGE_OPEN_SOURCE_RESEARCH.md).

### 5.5 Waiting for the lead

Everything in 5.2 and 5.3 is a proposal. The most urgent decisions are D-001, D-002, D-003, D-012 and D-013 in the [decision register](decisions/NEUROBRIDGE_TECHNICAL_DECISION_REGISTER.md).

## 6. Coding rules

The existing code is the model. Do not reformat files you do not change.

### 6.1 Names

| Thing | TypeScript | Python |
|---|---|---|
| Folder | `lowercase`, `kebab-case` if two words | `snake_case` |
| File | `camelCase.ts`; component `PascalCase.tsx`; hook `useName.ts` | `snake_case.py` |
| Test | `name.test.ts` beside the file | `tests/test_name.py` |
| Class, interface, type | `PascalCase`, no `I` in front | `PascalCase` |
| Function, variable | `camelCase` | `snake_case` |
| Constant | `UPPER_SNAKE_CASE` | `UPPER_SNAKE_CASE` |
| Fixed set of values | union of strings, **no `enum`** | `Literal` or `StrEnum` with the same text |
| JSON field | `camelCase` | the same in the file, `snake_case` inside |
| JSON and schema files | `kebab-case.json` | the same |
| Documents | `UPPER_SNAKE_CASE.md` | |

A number carries its unit in the name: `timeMs`, `sampleRateHz`, `durationS`. Yes-or-no values read like a statement: `benchOnly`, `isReady`. Write out words; `h`, `v`, `hz`, `ms` are allowed.

### 6.2 TypeScript

```ts
import { useEffect, useState } from 'react';
import type { FilterSettings } from './types';
import { ChannelFilter } from './filters';

/** Longest step between samples before filters start again. */
const MAX_GAP_MS = 40;

export type ReadResult = { ok: true; value: number } | { ok: false; error: string };

/** Reads a sampling rate typed by a person. Never throws. */
export function readRate(text: string): ReadResult {
  const value = Number(text);
  if (!Number.isFinite(value) || value <= 0) return { ok: false, error: 'Enter a number above 0.' };
  return { ok: true, value };
}
```

- `strict` stays on. No `any`, no `@ts-ignore`. Data from outside is `unknown` until checked.
- Named exports. Types with `import type`. Order: packages, then own files. No import from a folder above the owner's contract.
- Signal code has no React, no DOM and no clock of its own; time comes with the sample.
- A file above about 400 lines is a reason to split it.

### 6.3 Python

```python
"""Reads recordings of the Malta dataset."""

from __future__ import annotations

import logging
from dataclasses import dataclass
from pathlib import Path

import numpy as np

log = logging.getLogger(__name__)

SAMPLE_RATE_HZ = 256.0


class DatasetError(ValueError):
    """The file does not have the documented form."""


@dataclass(frozen=True, slots=True)
class Recording:
    participant_key: str
    h: np.ndarray
    v: np.ndarray


def split_channels(data: np.ndarray, participant_key: str) -> Recording:
    """Return horizontal (row 1) and vertical (row 2) as float64."""
    if data.ndim != 2 or data.shape[0] != 2:
        raise DatasetError(f"expected 2 rows, got shape {data.shape}")
    log.info("read %d samples", data.shape[1])
    return Recording(participant_key, data[0].astype(np.float64), data[1].astype(np.float64))
```

Type hints on every public function, `ruff check` and `ruff format` without findings, seeds fixed (`np.random.default_rng(7)`). No notebook is a deliverable.

### 6.4 Errors, logging, settings

| Topic | Rule |
|---|---|
| Expected problem | Result with `ok: false` in TypeScript, own exception in Python. Codes: API contract, section 5 |
| Mistake in the program | Exception; never swallowed silently |
| Text for users | What happened and what to do, in plain words |
| Logging in the app | No `console.log` in finished code. Use the existing diagnostics |
| Never in a log | Samples, messages of the user, names, identifiers of boards, file paths |
| Settings of the app | `useSettings` and `src/utils/storage.ts`, with checks when reading |
| Settings for experiments | One JSON file per run, stored with the result |
| Keys and passwords | None are needed. Never in code |

### 6.5 Comments, documents, tests

- A comment says **why**, or names the unit or source of a number. It does not repeat the code.
- A change for users also changes the [user guide](USER_GUIDE.md); a change for developers the [developer guide](DEVELOPER_GUIDE.md). In a pull request to the original, the lead approves both.
- Each error that was repaired gets a test that failed before. Tests do not use the network, real time or chance without a seed.

## 7. Signal, model, tests

The exact values are in the [integration standard](integration/NEUROBRIDGE_INTEGRATION_STANDARD.md): filter chain (4), segments (5), features (6), models (7), calibration (8), data for evaluation (10), gates (12), failures (14), risks (15).

![Offline flow](architecture/diagrams/offline-data-flow.svg)

Every pull request runs at least:

```powershell
npm.cmd run lint
npm.cmd test
node schemas\tools\validate.mjs
```

## 8. Safety, security and privacy

### 8.1 People and hardware

**This specification allows no recording of a person, no electrode and no change to hardware.** A tutorial on the internet is no permission either.

| Rule | Reason |
|---|---|
| No electrodes on a person until the manufacturer has confirmed safety in writing and every point of the [validation plan](hardware/FINAL_REAL_EOG_VALIDATION_PLAN.md) is ticked | Isolation is not documented |
| Never electrodes with a USB cable or charger attached | Connection to the mains |
| By USB no calibration and no eye control. Do not remove `benchOnly` | Existing lock in the program |
| No electrode directly at a pin of the ESP32, no change to the battery | Protection is missing |
| New firmware only when the lead decides | It replaces the working state |
| Before recording people: approval of the institution where required, informed adults, written consent, the right to stop | Ethics |
| NeuroBridge is not a medical device and not an alarm | No test, no approval |

The command gate blocks: recordings, missing signal, USB, eye control switched off, missing or unfitting calibration, poor signal, late movements, low confidence, and movements too close together. **No team weakens one of these.** HELP always asks before it speaks.

### 8.2 Data

| Topic | Rule |
|---|---|
| Participants | Code only: `participantCode`, for example `P001`, in a session; `participantKey`, for example `malta-d1:S3`, in datasets. The list with names is outside all repositories, with the supervisor |
| Recordings of people | Never in Git, chat, issues or an AI assistant. On an encrypted drive |
| In the browser | At most five recordings, **not encrypted**. After a session: export, then delete |
| Public datasets | Outside Git, with address, date and checksum, used only as the licence and consent allow |
| Time of deletion | Set with the institution before the first recording (D-031) |
| Withdrawal | Delete the recordings of this `participantCode`, all copies, and manifests that name them. Train affected models again |
| Trying to recognise people in data | Forbidden |

### 8.3 Program

- No connection to other servers, no analytics, no fonts or models from outside.
- Everything from a file, board or person is checked at the entrance: type, size, range. Text is shown as text, never as HTML.
- Never open a `pickle`, `joblib` or `.pt` file from somebody else.
- Least rights: developers write to their team repository, only the lead merges into the original. Two-factor login for all.
- A key that reached Git is replaced at once. Deleting the commit is not enough.
- AI assistants work on code, schemas and synthetic data only.

## 9. For AI coding assistants

Give your assistant this document, the work plan of your module and the project history. It should then follow these steps:

1. Name the module (A1 to B3) and read its paths in the [architecture](architecture/NEUROBRIDGE_ARCHITECTURE.md), section 3. Without a module, ask.
2. Read the shapes of that module in the [data contract](contracts/NEUROBRIDGE_DATA_CONTRACT.md) and its functions in the [API contract](contracts/NEUROBRIDGE_API_CONTRACT.md).
3. Read the existing code before writing new code. Most stages exist.
4. Write the boundary test first, then the change, then run the gates.
5. Report: what changed, which tests ran with which result, which evidence class, what was not tested.

**Stop and ask a person** when the work would need: a file of another owner, a change in `schemas/`, a new package, a weaker safety check, electrodes or firmware, a dataset with `useCleared: false`, or a decision marked *Open*.

**Never**: invent an accuracy, a source, a version or a licence; mix synthetic and real data; copy code without a checked licence; call a test passed that did not run; replace a missing value by 0.

## 10. First work of each module

| Module | First | Shapes | Finished when |
|---|---|---|---|
| A1 | Write recorded bytes of a bench test as fixture; boundary test for raw samples | `raw-eog-sample`, `sourceDescriptor` | Every sample fits, lost samples leave a gap |
| A2 | Rebuild the filter in Python; boundary test for quality | `processed-eog-sample`, `signal-quality-report` | Both fixtures within 1e-6 |
| A3 | Draft letters for D-026; reader for one cleared dataset; first manifest | `recording-*`, `gesture-annotation`, `dataset-*` | `validate.mjs` accepts the manifest |
| B1 | Features in TypeScript and Python with 20 reference segments | `model-*`, `recognition-event` | Equal within 1e-5 |
| B2 | Test READ, WRITE, HELP with examples of commands only | `communication-command` | No screen reads samples to decide |
| B3 | Boundary test for profiles; list of accessibility checks that need people | `calibration-*` | Profile fits; refused ones name a reason |
| Lead | Decisions D-001, D-002, D-003, D-012, D-013; baseline tags; repositories; automatic checks | all | Checklist "Before the work starts" is ticked |

Checklists for pull requests are in the [integration standard](integration/NEUROBRIDGE_INTEGRATION_STANDARD.md), section 17.

## 11. What remains uncertain

This specification lowers the risk of a failed integration. **It cannot guarantee success.**

1. Nobody knows whether recognition works with a real person and this board.
2. Amplification, input range and electrical safety of the NPG Lite are not published.
3. Several absolute limits in the recogniser were made for microvolts and are also used for counts.
4. No licence was found for the best dataset.
5. Features, model form and time limit for models were tried only with a hand-made model.
6. Export from scikit-learn to ONNX was not run on the computer used for the audit.
7. The automatic checks for GitHub are a draft and have not run there.
8. Work in two repositories can still drift apart. Small, early integration is the best protection.

## 12. Glossary

| Word | Meaning |
|---|---|
| AAC | Ways to communicate besides speech |
| Annotation | Mark that says when which movement happened |
| Baseline, resting level | Signal while the eyes rest |
| Bench test | Test of the board without a person |
| Calibration | Measuring how large the movements of one person are |
| Contract | Agreed form and meaning of data between modules |
| Counts | Numbers of the converter, 0 to 4095 |
| Crosstalk | Part of a movement that appears in the other channel |
| EOG | Electrooculography: voltage changes around the eyes when they move |
| Evidence class | Kind of data behind a statement |
| Feature | Number that describes a movement |
| Fixture | Stored input and expected output for a test |
| Gate | Part of the program that allows or refuses a command; also a check before merging |
| Manifest | List with checksums |
| Notch | Filter against the hum of the mains |
| ONNX | File format for models |
| Opset, IR | Version numbers inside an ONNX file |
| Saccade | Fast jump of the eyes |
| Segment | Stretch of signal with one movement |
| `uncertain` | The recogniser refuses to decide |

## 13. Change history

| Version | Date | Change | Approved by |
|---|---|---|---|
| 1.0.0 | 2027-01-01 | First version: audit, research, 21 schemas, contracts, standards | **not yet approved** |

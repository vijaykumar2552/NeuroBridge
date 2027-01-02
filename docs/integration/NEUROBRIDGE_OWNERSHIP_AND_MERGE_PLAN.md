# Ownership, branches and order of merging

| | |
|---|---|
| Date | 2027-01-01 |
| Status | **PROPOSED**, with D-012, D-037 and D-038 |
| Authority | For shared files, order of merging and dependencies. The table of owners is in the [team handoff](../team/NEUROBRIDGE_TEAM_RESPONSIBILITY_AND_HANDOFF.md), section 1; rules for branches in the [integration standard](NEUROBRIDGE_INTEGRATION_STANDARD.md), section 11 |

## 1. Boundaries

| Who | Owns | Hands over |
|---|---|---|
| A1 | Hardware, acquisition | Samples to A2 and A3; **state of the connection to B2** |
| A2 | Signal processing; drawing of graphs (with D-037) | Filtered samples to B1; **signal quality to B2** and to the gate |
| A3 | Data, origin, permission, splits | Manifest to B1 |
| B1 | Recognition, count of false commands | Recognition events to the gate |
| B2 | READ, WRITE, HELP, speech | Requirements in writing to B1 |
| B3 | Calibration, personal settings, accessibility | Calibration profile to B1 |
| Lead | Architecture, contracts, **command gate**, integration, release | `communication-command` to B2 |

Checked with a script on 2027-01-01: 226 files in `src` and `scripts`. Every file has an owner. **Exactly one has two: `gestureCalibration.ts`.** Files without a row belong to the lead; a test belongs to the owner of what it tests.

## 2. Files that several developers use

One owner changes the file. The others ask by issue. "Used by" means their code imports it.

| File | Owner | Used by | Before a change |
|---|---|---|---|
| `src/engine/types.ts` | Lead | A2, A3, B1, B2, B3 | Contract check G5 |
| `src/utils/gestureCalibration.ts` | B1 until the split | A2, A3, B2, B3, Lead | **Split first** |
| `src/engine/filters.ts` | A2 | A1, B1, B2, Lead | Lead agrees: calibrations become invalid |
| `src/utils/eogSignalProcessing.ts` | A2 | A1, A3, B1, B2 | G6, G7 |
| `src/device/npgLiteProtocol.ts` | A1 | A3, B2, B3, Lead | B3 agrees when channels are concerned |
| `src/engine/engine.ts`, `react.tsx` | Lead | A1, A2, A3, B2, B3 | Only the lead |
| `src/engine/insight.ts` | A3 | A2, B2, B3, Lead | Must never be read by the gate |
| `src/utils/eogSimulator.ts` | A3 | B1, B2, B3, Lead | B1 agrees: the benchmark changes |
| `src/engine/calibration.ts` | B3 | A3, B1, B2, Lead | B1 agrees |
| `src/engine/recording.ts` | A3 | A1, B2, Lead | Old files must open |
| `src/utils/storage.ts`, `src/types.ts` | Lead | A1, A3, B2, B3 | New setting: issue to the lead |
| `src/components/ui.tsx`, `Toaster.tsx` | B2 | A3, B3, Lead | Pictures in all themes |
| `src/index.css` | B2 | all screens | B3 checks contrast |
| `scripts/e2e.ts` | Lead | all | Append tests at the end; never change a test of another module in the same pull request |
| `package.json`, lockfile | Lead | all | Issue first |

`scripts/e2e.ts` is the likeliest place for conflicts: one file, 170 tests, six writers. Recommendation: the lead divides it by module after the baseline, before the third browser test of a team.

## 3. The split of `gestureCalibration.ts`

First change after the baseline. B3 writes, B1 reads and approves, the lead merges. Nobody else opens a branch that touches the file.

| File | Owner | Content |
|---|---|---|
| `src/utils/gestureCalibration.ts` | B3 | Steps, captures, limits, problems of a measurement, profiles, comparison |
| `src/utils/gestureRecognition.ts` (new) | B1 | `recognizeGestureFromWindow`, `detectPositivePeaks`, `MIN_CONFIDENCE`, result types, test windows, and the small calculations that both use |

Calibration may import from recognition, never the other way round; types that both need go to the lead's `types.ts`.

**Accepted when:** no line of logic changed; same tests, only import paths differ; `npm.cmd run bench` gives equal numbers for recognition; no cycle of imports; G1, G2, G5 and G10 pass.

## 4. Branches

One purpose, one branch, at most about three days. Name `a1/reconnect-usb`. Squash merge. No long branch for a person.

## 5. Order of merging

| Step | Branch | Waits for | Checks after merging |
|---|---|---|---|
| 1 | `lead/baseline`: tag | D-001, D-002, D-003, D-013 | all |
| 2 | `b3/split-calibration` | step 1, D-012 | G1, G2, G5, G7, G10 |
| 3 | `b2/phrase-question` (F-18) | step 1 | G1, G2, G10 |
| 3 | `a1/bench-fixture` | step 1, board | G2, G3, G4 |
| 3 | `a2/python-filter` | step 1 | G6 |
| 3 | `a3/segments-splits` | step 1 | G2, G8 |
| 3 | `b1/idle-test` | step 1; step 2 before it changes recognition | G2, G7 |
| 4 | `lead/contract-1.2.0` | D-039, agreement of both teams | all |
| 5 | readers of 1.2.0: A3, B1, B2 | step 4 | G3, G4 |
| 6 | writers of 1.2.0: lead, A1 | step 5 | all |

Steps with the same number run at the same time. They touch different files. The lead merges **one at a time** and repeats the checks each time.

## 6. What depends on what

![Order of integration](../architecture/diagrams/integration-dependencies.svg)

| Task | Waits for | Outside the project |
|---|---|---|
| A2-T08, B1-T03 | A2-T03 | |
| B1-T04 | B1-T03 | |
| A3-T07 | A3-T06, A3-T02 | |
| A3-T09 | A3-T05, A3-T07 | **Permission of the dataset authors, D-026** |
| B1-T05 | A3-T09, B1-T04 | |
| B1-T10 | B1-T05 | |
| A1-T01, B3-T03 with people | | **Manufacturer, D-027; ethics and consent** |
| A1-T04, B3-T05, B2-T02 | contract 1.2.0 | |
| A1-T02, T03, T07 | | **Board at the bench** |

**Longest chain:** permission → data → split → first model → delivery. It starts with a letter, not with code.

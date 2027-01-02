# G0: baseline audit and readiness

| | |
|---|---|
| Date | 2027-01-01, 22:29 to 22:50 India time |
| Verdict | **BLOCKED** |
| Why | Six names are missing, the licence needs the owner of the rights, and no decision is approved |
| The program itself | No failure in the last run. **Nothing technical that was tested stands against the baseline** |

**Later, at 23:10:** the program is being changed again, screens and navigation only. The results below belong to the audited code. Present state: [execution tracker](../team/NEUROBRIDGE_EXECUTION_TRACKER.md).

## Part 1: Baseline

### 1.1 State of the repository

| Point | Found |
|---|---|
| Other development session | Idle since its last change to the program at 22:19. No process of it was running |
| Branches, commits | `main` only, one commit `67548ff`, equal on GitHub as last fetched. No stash |
| Not committed | 69 changed and 109 new entries. The new ones hold more than 450 files |
| **Identity of the audited state** | 332 files with checksums in `docs/quality/evidence/2027-01-01-2230-g0-audit/code.sha256`. Equal before and after the run. Later this audit changed one of them, `schemas/tools/docs.mjs`, which only builds the PDF, and added `schemas/proposals` |
| Left over | Three files `scripts/.look-tmp-*.ts` of the other session. Measuring aids; nothing uses them. **Not for the commit** |
| Secrets | Simple search for keys and passwords: none found. `gitleaks` was not run |

### 1.2 Results

| Check | Earlier code, 20:39 | Audited code, 22:30 |
|---|---|---|
| Types | passed | passed |
| Unit tests | 370 of 370 alone; 369 of 370 under load | **380 of 380** |
| Browser tests | 163 of 163 | **170 of 170**, three parts at the same time |
| Contract 1.1.0, conformance | passed | passed |
| Build | passed | passed |
| Known weaknesses in packages | 0 | 0 |
| Evidence, never overwritten | `evidence/2027-01-01-2039-earlier-code` | `evidence/2027-01-01-2230-g0-audit` |

All signals were generated, all boards artificial. **No real eye signal exists.**

### 1.3 Changes since the last review

Since the first review the other session changed nine files that count for the program or its tests, and added two.

| Part | What changed | Judgement |
|---|---|---|
| Speech | A second press on "Stop" no longer starts the text again. A voice that never starts, or falls silent without a report, ends in an error | Better; new browser tests for each case |
| READ, WRITE | Use the new "Stop" | As above |
| Graphs | The line is kept and only new samples are added; `strip.ts` is new | Tests prove the same line as before and no lost sample |
| Signal processing, recognition, gate | **Not changed** | Checksums equal |
| Browser tests | 163 became 170. No test name was lost in the earlier comparison with the commit | |
| Measuring scripts | `pages.ts`, `performance.ts` | No influence on the program |

### 1.4 Failures of the last days

Nothing is hidden; each of these passed in the audited run.

| Failure | When | Cause | State |
|---|---|---|---|
| `performance on the busiest screen`: 60.1 %, limit 60 % | 20:43, other session, processor full | Load; drawing was made cheaper afterwards | Passed in later runs. **The margin is small** |
| `read aloud continues by itself`: stopped too early | 20:43, other session | Not proven. The speech part was changed afterwards | Passed since. Watch it |
| `reduced motion slows the chart`: 0 redraws in 2 s | 22:18, other session | Not proven; the chart had just been changed | Passed since. Watch it |
| `diagnosis.test.ts`, one test | 20:45, under load | The test waits only a short time | **Open.** Repair before `npm test` becomes a gate |

### 1.5 Open defects

| Defect | Weight | Owner |
|---|---|---|
| F-18: the question of the phrase board has no time limit; with "Ask before: Nothing" one blink speaks. **Not repaired** | Medium. The default asks | B2, first task |
| D-034, F-17: natural blinks can choose | High for use with people, none for a start of the work | B1, first task |
| Reconnect after a pulled cable | Medium | A1 |
| Evidence of the other session ends in `.log`, and `.gitignore` leaves out `*.log` | Low. A commit would silently miss it | Lead, before the commit |

No defect stands in the way of a baseline. Use by a person stays forbidden.

## Part 2: Readiness for G0

| # | Condition | State |
|---|---|---|
| 1 | Latest state identified | **Done**, by checksums. Not committed |
| 2 | Tests run, results kept | **Done** |
| 3 | Critical failures looked into | **Done.** None open; two causes not proven |
| 4 | Eight decisions with the right state | **Recorded, none approved**, see the [register](../decisions/NEUROBRIDGE_OPEN_DECISIONS_AND_APPROVALS.md), section 2 |
| 5 | Developers confirmed | **Missing** |
| 6 | Owners of files | **Done as a proposal**, [ownership and merge plan](../integration/NEUROBRIDGE_OWNERSHIP_AND_MERGE_PLAN.md) |
| 7 | Contracts and dependencies understood | **Written down.** The six have not confirmed it |
| 8 | Conditions for the first tasks | **Done as a proposal**, [work plan](../team/NEUROBRIDGE_WORK_PLAN.md), section 3 |
| 9 | Safety rules told to everybody | **Written in section 2.1. Not told yet**: there are no names |

### 2.1 Safety rules, to be confirmed by each developer

1. **No electrodes on a person**, also not on yourself, also not "only for a moment". First the written answer of the manufacturer, the ethics approval and the consent.
2. The board by USB is for the bench only. Protection against static discharge is **not** isolation.
3. The ESP32-S3 Feather is not used for signals.
4. Generated data never counts as a human signal. Say which class of data a number comes from.
5. In doubt the program refuses. Nobody loosens the gate; the lead decides, and a second person reads.
6. Nothing is spoken or sent by itself. A suggested word is not a chosen word.
7. HELP calls nobody and is no alarm.
8. No names, recordings or keys in the repository.

| Developer | Read and understood, date |
|---|---|
| A1 to B3 | *open* |

### 2.2 The way to G0

| Step | Who |
|---|---|
| Answer D-001, D-003, D-012, D-037, D-038; D-039 can follow | Lead |
| Clear the rights and choose the licence, D-002 | Lead, institution |
| Give six names and a deputy, D-013 | Lead |
| Each developer confirms the safety rules and the row in the work plan | Six developers |
| Compare the code with `code.sha256`. If it differs, run everything again | Before the commit |
| Commit and tag | **Only after explicit authorisation** |

Then the verdict can become READY FOR PROJECT-LEAD APPROVAL.

## What this audit does not prove

Real board, real eyes, other browsers than Chrome, phone, screen reader, speech by ear, hours of use, `gitleaks`, automatic checks on GitHub. The causes of two earlier failures. The review of the code covered the changed parts, not every line.

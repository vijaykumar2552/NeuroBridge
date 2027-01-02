# NeuroBridge specification validation report

| | |
|---|---|
| Date | 2027-01-01, last run 20:45 India time |
| Checked | Specification 1.0.1, contract 1.1.0 |
| Result | **Ready for review by the project lead.** Not approved |
| State of the application | Working folder on top of `67548ff`, not committed. `src/` and all tests did not change during the last run |

A newer state of the program was checked afterwards: [G0 audit](NEUROBRIDGE_G0_AUDIT.md).

## 1. Commands and results

Run in the main folder on Windows 11.

| Command | Result |
|---|---|
| `npm run lint` | No errors |
| `npm test` | 370 of 370 passed when run alone. Started together with other checks, one run had 1 failure in `diagnosis.test.ts`, as two tests there had in an earlier run under load. That file gives an artificial board only a short time to answer. **Repair this before `npm test` becomes a gate (G2)**: a gate that fails by chance is soon ignored |
| `npm run e2e`, two halves at the same time | 163 of 163 passed (82 and 81), none repeated. Simulator and artificial devices only |
| `node schemas/tools/validate.mjs` | 72 checks, 0 failures: schemas, checksums, valid and invalid examples, JSON in the documents, pairs of request and answer |
| `python schemas/tools/validate.py` | 61 checks, 0 failures: the same schemas with a second validator; four filter fixtures calculated again, largest difference below 1e-9 |
| `npx tsx schemas/tools/conformance.mjs` | 29 checks, 0 failures: the real application code keeps the contract |
| `node schemas/tools/docs.mjs --check` | Generated parts are up to date |
| `node schemas/tools/docs.mjs` | PDF built; it stops if a link inside the PDF has no target |
| `npm audit`, also in `schemas/tools` | 0 known vulnerabilities |
| `npx vite build` into a folder outside the project | Built |

Checks made with own small scripts, not part of the repository:

| Check | Result |
|---|---|
| Links between documents | 103, none dead |
| Named sections, decisions, findings, risks, corrections | All exist |
| Citations | 65 different sources cited, none undefined; every [R], [D] and [S] is used outside its register |
| Web addresses | 156. 142 opened. 13 answered with a refusal for programs or a check for robots (IEEE, Hindawi, Taylor & Francis, ARVO, Figshare, PubMed); their DOI led to the right publisher. 1 did not answer: the authors' page for [R05]; its DOI works |
| PDF | No text outside the margins; pages looked at as pictures; tables, diagrams and links present |
| Behaviour of gestures | Ten generated signals through the real recogniser (held looks, one to four blinks, up and down) and 16 with three blinks through recogniser and gate. Result in the integration standard, section 20, and F-17 |

## 2. Points of the assignment

| Point | State |
|---|---|
| Every section of 1.0.0 reviewed | Yes |
| Every correction recorded | Yes, C-01 to C-30 |
| Claims supported by their source | Yes, as far as the source was read. "Read" in each paper says how far |
| Licences of datasets | Checked at the source. D01 and D09 blocked; D03 unclear; D02 limited |
| Licences of projects | Checked on GitHub or in the registry |
| No accuracy without support | Searched. Percentages of papers are marked as not transferable |
| No invented hardware values | Amplification, input range, order of inputs and direction are marked open |
| Safety not weakened | No rule removed; rules added |
| Examples fit their schemas | Yes, automatic |
| Contract change visible | Yes, correction register, section 3, and D-033 |
| Responsibilities consistent | One table, all others point to it |
| Valuable content kept | Yes; the old version is in the archive |
| Application code unchanged **by this work** | Yes. Only `docs/` and `schemas/` were written. Files in `src/` and `scripts/` changed at the same time through another session |

## 3. Not checked, and why

| What | Why |
|---|---|
| Two measuring scripts, `scripts/usb-validation/pages.ts` and `performance.ts` | Another session changed them during the browser tests. Neither the application nor any test uses them |
| Export from scikit-learn to ONNX; NeuroKit2 | Windows application control blocks parts of the packages. Not circumvented |
| Any board | None was connected |
| Anything with people | Forbidden |
| Automatic checks on GitHub | Only a draft; nothing was pushed |
| Time from a movement to speech | Needs measuring points in the application |
| Malta part 4, D06, D07 | No working download; D06 and D07 were judged by their pages |
| Full text of several papers | Publisher access |

## 4. Remaining risks

The tested state is not committed, and another session is still working in the same folder. The results hold only for the files as they were. Before the tag (D-003), work has to stop, and all commands of section 1 run again on exactly the files that are committed.

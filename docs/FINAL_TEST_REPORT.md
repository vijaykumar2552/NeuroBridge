# Final test report

2026-12-25, Windows 11, Node 24.22.1, Chrome. **All signals and all board data in these tests are artificial.**

## Results

| Check | Command | Before the final changes | After |
|---|---|---|---|
| Types, strict | `npm.cmd run lint` | pass | pass |
| Unit tests | `npm.cmd test` | 110 of 110 | **111 of 111** |
| Production build | `npm.cmd run build` | pass | pass |
| Browser tests | `npm.cmd run e2e` | 65 of 65 | **67 of 67** |
| Known vulnerabilities | `npm.cmd audit` | 0 | 0 |

The browser suite was run in two halves at the same time: `npm.cmd run e2e -- --part=1/2` and `--part=2/2`, under a minute each.

**Clean installation:** a copy without `node_modules` was installed with `npm.cmd ci` (17 seconds). Types, 111 unit tests, build and development server all worked, and the lockfile did not change.

**Benchmark:** repeated; every recognition result was the same as [published](research/ALGORITHM_BENCHMARKS.md). Only the computing time differed (6.7 instead of 6.6 µs per sample).

## Defects found in this audit

Both were first shown by a failing test, then fixed.

| Defect | Effect | Fix |
|---|---|---|
| A running recording was thrown away when its source ended | Pulling the board's cable, or connecting another source, silently lost the recording | It is now kept, with a message. Files: `engine.ts`, `App.tsx` |
| Read wrote "Read aloud" into the history even when speech was switched off or unavailable | The history claimed something that had not happened | It is entered only when the browser accepted the speech. File: `ReadModeView.tsx` |

Filters, recogniser, limits, gate and calibration were not changed.

## Warnings

`npm ci` reports that the install script of `esbuild` was not run. This is harmless: all checks pass without it.

## Tests that failed at times

During earlier work, with other heavy tasks running at the same time:

| Test | Times | Cause |
|---|---|---|
| "write scanning selects what was highlighted during the blink" | once | The test blinked too close to the end of a step. Its timing was corrected; what it checks is the same |
| One test whose name was not noted | once | **Unknown** |
| "settings persist, and deleting all data works" | once | A dialog did not open in time. **Cause unknown.** Passed 24 repetitions and every full run since |

None failed in the two full runs of this audit.

## Not tested

- The real NPG Lite, and real eye signals
- Whether a person hears the voice: the tests replace the browser's speech function
- Screen readers, real phones, and browsers other than Chrome
- Sessions lasting hours

What each browser test covers: [test report](testing/TEST_REPORT.md).

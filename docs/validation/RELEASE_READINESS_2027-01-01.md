# Release readiness, 2027-01-01

All signals in this report are **simulated or come from artificial boards**. No real NPG Lite, no electrodes and no person were involved. Nothing here says how accurately NeuroBridge reads real eye movements, and nothing here is a clinical validation.

## A. Summary

**Verdict: CONDITIONAL PASS** for the code of run 3, as software with simulated signals (see N).

The final code of these fixes passes every browser test and every unit test. The chart is no longer over its limit, and the 30-minute run ended without an error. Two things keep this from being a full pass: the cause of the original READ failure is unknown, and no real board was used.

This report describes the code of run 3, fixed by 185 file fingerprints. The redesign made after it has its own report and its own test runs.

| Check | Result |
|---|---|
| Browser tests, final code (run 3) | 170 of 170 passed, 0 failed, 0 skipped |
| Unit tests, final code | 380 of 380 passed, 0 skipped |
| Types and production build | both exit code 0, no warnings |
| Production build opened on 16 screens, three ways | no errors, no missing files, no empty charts |
| Main-thread load, busiest screen, limit 60 % | 60.1 % in the baseline, 45.0 % in run 3 |
| 30 minutes in the browser | 29.9 min on mains power: 416,947 samples checked one by one, 0 missing, 0 in the wrong order, 120 of 120 line checks right, no error |
| Real hardware | not tested, no board was connected |

## B. Commit and working tree

- Commit `67548ffe0c0a94fe83bbec0a8c7accdef125c3e8` on `main`, the only commit. Nothing was staged, committed or pushed.
- The work is in the working tree: 69 changed and 109 new files at 22:18, including documents. The commit alone does not contain it.
- The tested code is fixed by SHA-256 of 185 files: `evidence/suite-2027-01-01-after-fix-run3/CODE_SHA256.txt`. After run 3 the files were compared again and were identical.
- No package was added or changed in this work.

## C. Original baseline, 20:43

**163 browser tests: 161 passed, 2 failed, 0 skipped. 20:43:07 to 20:47:34, 4 min 27 s.** Kept unchanged, checksums verified.

1. `performance on the busiest screen`: main thread 60.1 % busy, limit 60 %.
2. `read aloud continues by itself and stops when speech fails`: the reading reached its end before Stop took effect.

## D. Changes

| Defect | Cause | Change | Test |
|---|---|---|---|
| The Signal Monitor chart was over the limit | For every picture, 60 times a second, each line was calculated again from all of its about 1,250 samples. In addition, putting samples together by columns drew up to four corners for two samples | `visualizer/strip.ts` (`Strip`, `StripFeed`) keeps the lines and adds new samples only. `visualizer/trace.ts` (`Tracer`) never draws more corners than samples. `EogWaveformCanvas.tsx` draws no picture twice | `strip.test.ts`, `trace.test.ts`, browser test "the chart draws new samples only" |
| A press or blink meant for Stop, just after the text had ended, read the last sentence again | The same button had already become "Read aloud" | `useSpeech.ts`, `meantStop`: what began before, or within 0.5 s after, the end is not a new start. Used in Read and Write | "a press or blink meant for Stop ..." |
| Stop pressed twice quickly started the speech again, in Read and in Write | As above | `pressStop` | "Stop before the voice has begun ...", "write: pressing Stop speaking twice ..." |
| "Waiting for the voice to start" stayed for ever | Some voices neither start nor report an error | After 10 s: an error in words | "a voice that never starts ..." |
| "Reading aloud" stayed for ever | A voice can fall silent without a report | The browser says for 3 s that nothing is being spoken: an error in words | "a voice that falls silent ..." |
| With reduced motion the Dashboard chart was not drawn until somebody scrolled to it | **A mistake in the first version of the chart change, found by run 2** | Out of sight the chart is drawn twice a second | the existing test "reduced motion slows the chart ..." |

Every new test for a defect was also run on the code before its fix and failed there. The test for late reports passed before as well: that protection already worked.

No existing test was removed or weakened and no limit was changed. Compared with the copy made before this work, one older line of the browser tests differs: the list of screens, which has two more.

## E. Reading aloud

The voice is replaced by a stand-in, because a test run has no loudspeaker. This shows what NeuroBridge asks for, not what is heard.

| Situation | Speech stays off | Screen is right | Checked by |
|---|---|---|---|
| Stop before the voice has started | yes | yes | Stop before the voice has begun ... |
| Stop during a sentence | yes | yes | original test; late reports ... |
| Stop between two sentences, also in the same moment as the end | yes | yes | Stop before the voice has begun ... |
| Stop after the last sentence | yes | yes | a press or blink meant for Stop ... |
| Stop several times | yes | yes | Stop before the voice has begun ...; write: pressing ... |
| Late reports after Stop, and during the next reading | no effect | yes | late reports of the voice ... |
| Voice never starts | ends after 10 s | error in words | a voice that never starts ... |
| Voice reports an error | does not read on | error in words | original test; late reports ... |
| Natural end | – | "Finished reading." | a press or blink meant for Stop ... |
| New reading after Stop | starts as asked | yes | all of these |

**The original failure: cause UNKNOWN.** The original test is exactly as it was, with its times and checks. It failed once and passed in runs 2 and 3. Stop was traced with the computer under load, with a slowed processor and in the arrangement of the full suite, and always silenced the voice. So the press must have reached the page more than 3 s late. A virus scanner was being installed in those minutes, which fits in time but proves nothing. The defects fixed above were found during the search. **They are not shown to be the cause.**

## F. The chart of the Signal Monitor

| Situation | Result |
|---|---|
| Ten minutes of the real engine, 150,000 samples, history overwritten many times | the strip held exactly the samples of the engine, in their order, in every step |
| Paused, going on, disconnected, connected again, late packets of the old connection | the same |
| Missing samples, no numbers, times that stand still or go back, irregular times, long silences, empty packets, 16 s at once | the same. Every hole in the signal is a hole in the line, and there is no other |
| Line added bit by bit against the line drawn in one go, at three widths | the same corners |
| Shortest peaks | always drawn |
| Lines really drawn in the browser against the samples of the engine | 555 of 555 pictures right |
| Received and filtered signal | separate lines from separate values |
| Stopped picture | not drawn again, apart from twice a second |
| 30 minutes in the browser | 29.9 min on mains power: 416,947 samples checked one by one, 0 missing, 0 in the wrong order, 120 of 120 line checks right, no error |

## G, H, I. Tests, types, build

| Run | Code | Time | Total | Passed | Failed | Skipped |
|---|---|---|---|---|---|---|
| Baseline | before | 20:43:07–20:47:34 | 163 | 161 | 2 | 0 |
| Run 2 | first fixes | 22:10:05–22:14:01 | 167 | 166 | 1 | 0 |
| **Run 3** | **final** | 22:21:23–22:25:06 | **170** | **170** | **0** | **0** |

- Each browser test also fails when the page reports an error in the console or an exception that nobody handled.
- Exit codes of the three parts of run 3 were not written down one by one. The result is taken from their complete logs.
- Unit tests: 380 of 380. `npm run lint`: no errors. `npm run build`: exit code 0, no warnings, 2.0 MB.

## J. Performance, old against new

Same computer (AMD Ryzen 7 260, 16 threads), Chrome 159.0.8154.113 without window, 1440 × 1000, Signal Monitor with unfiltered input, simulator at 250 samples/s, 8 s per value, order OLD NEW NEW OLD and again. **On battery** (32 to 30 %, Balanced, energy saver off), 22:33 to 22:38, processor 7 to 9 % busy before.

| | Old | New |
|---|---|---|
| Main thread, drawn by the processor, % | 31.4, 28.4, 36.4, 29.0 (mean 31.3) | 19.9, 26.5, 22.9, 33.7 (mean 25.8) |
| Main thread, graphics card, % | 20.4, 30.3 | 19.1, 29.4 |
| Script, drawn by the processor, % | 16.2, 14.8, 19.6, 15.5 | 8.7, 11.5, 9.6, 15.1 |
| Corners given to the browser per second | 534,146 | 13,580 |
| Pictures of the chart per second | 60.1 | 48.6 (none without a new sample) |
| Frames longer than 25 ms | 8 of 485 | 6 of 487 |
| Sample to picture, middle / 95 % / longest, ms | 9.6 / 14.4 / 60.7 | 10.3 / 16.4 / 38.9 |
| Memory, MB | 6.69 to 6.79 | 6.73 to 6.79 |
| Stop: voice told to be silent, 20 presses, longest ms | 2.3 | 4.8 |
| Stop: button changed, 20 presses, longest ms | 75.4 | 19.2 |

How to read this:

- The work saved is certain: **97.5 % fewer corners**, counted, not estimated. An earlier message named 3,500 per second. That count had missed the corners added to stored lines and was too low.
- The gain in main-thread time is real but smaller, and its size is uncertain: on battery the speed of the processor changes by itself, and the values of both versions overlap. With a graphics card, two pairs show no clear difference.
- Under the load of the full suite, where the limit applies, the values were 54.8 and 60.1 % before, 50.1 and 45.0 % after.
- "Sample to picture" ends when the picture is drawn. The time until the screen shows it, and the time on the cable, are not in it.

## Long session

2027-01-02, 00:00:59 to 00:30:53, production build of the run 3 code, Chrome 159 without window, 1440 × 1000, simulator at 250 samples per second. Six rounds of five minutes. At the end of each round: picture stopped, signal paused, all 16 screens visited, source disconnected and connected again.

**Conditions**, noted every 28 s: mains power all the time, energy saver off, no other NeuroBridge test. The processor was 4.9 to 17.6 % busy, with four exceptions: 35.5 % while the test started, 65 % once at 00:27:43, and 45.9, 78.1 and 63 % in the last 80 seconds. In those 80 seconds seven programs of another project ran on the same computer. The test was set to stop itself after three readings in a row above 60 %. There were two, so it ran to its end. **Minutes 28 to 30 are therefore not measurements on an idle computer.** They are kept in the table and marked.

| | Minutes 1 to 27 | Minutes 28 to 30, computer busy |
|---|---|---|
| Main thread, % (smallest, mean, largest) | 12.6 / 17.8 / 24.2 | 20.9 / 31.0 / 42.6 |
| Pictures of the chart per second | 46.1 to 50.0 | 49.0 to 49.9 |
| Sample to picture, middle value, ms | 7.7 to 13.4 | 7.8 to 9.0 |
| Sample to picture, 95 %, ms | 15.0 to 16.7 | 13.9 to 14.6 |
| Sample to picture, longest, ms | 38.0 | 106.1 |

| Over the whole run | |
|---|---|
| Samples checked one by one | 416,947 |
| Missing, or in the wrong order | 0 and 0 |
| Lines in the picture against the samples of the engine | 120 of 120 right |
| Frames longer than 25 ms | 377 of 102,559 (0.37 %) |
| Memory at the end of each round, MB | 8.00, 11.35, 11.48, 11.57, 11.68, 11.76 |
| Page elements and listeners after every screen had been loaded once | 1,923 and 278, the same until the end |
| Errors in the console | none |

How to read this:

- The step from 8 to 11 MB comes from loading the 16 screens for the first time. After that the memory rose by 0.41 MB in 20 minutes. That is no sign of a leak in 30 minutes. A very slow growth cannot be excluded by a test of this length.
- The chart overwrote its history many times. Order and completeness were checked after every overwriting.
- Why there were more long frames in the first 13 minutes than later is not known.


## K. Review of the other parts

| Part | Result |
|---|---|
| All 16 screens, desktop, phone and reduced motion | opened in the production build: no errors, nothing wider than the window, no empty chart |
| Dashboard, Read, Write, Help, calibration, device, recordings, history, analytics, settings, themes, contrast, keyboard, touch | covered by run 3, all passed |
| Races and late callbacks | every report of a voice that is not the current one is ignored. Only one waiting time exists at a time, and it ends with the speech |
| Clean-up | the chart ends its frame loop and both observers when it is closed; speech stops when the screen is left |
| Limits of memory | the strip holds at most the window, a tenth more, and about a second |
| Contracts | recognition, command gate, board protocol and format of recordings are unchanged by these fixes |
| Release folder and the two backups with known fingerprints | unchanged |

Possible side effects: within half a second after Stop or after the end of a text, a press that really was meant as "Read aloud" has to be repeated. A voice that needs more than 10 s to begin is given up with an error.

## L. Open points and risks

1. **No real board, no electrodes, no person.** Everything about real signals is open.
2. **Cause of the original READ failure unknown.** It could happen again on a very busy computer.
3. A voice that stays silent while the browser says it is speaking cannot be noticed. Stop works.
4. Performance was compared on battery only.
5. Speech was tested with a stand-in, not with the voices of Windows.
6. Only Chrome was tested, and no screen reader or real phone.
7. The work is not committed. It exists only in this folder.
8. **Flaws in the display, found after run 3** while the redesign was made. They are in the code this report describes, and corrected in the redesign: the bars that show the confidence of a movement always looked full (the number beside them was right); the logo in the phone menu had the wrong colour; free places for recordings were hard to see in high contrast; some 3D pictures were cut at the edge; a recording that reached its limit changed the screen; and "No recordings" was shown while the recordings were still being read.

## M. Evidence

| What | Where, below `docs/validation/evidence/` |
|---|---|
| Original baseline | `suite-2027-01-01-baseline/` |
| Run 2 | `suite-2027-01-01-after-fix-run2/` |
| Run 3, unit tests, types, code fingerprints | `suite-2027-01-01-after-fix-run3/` |
| Build, start of the production build, performance, power, long session | `final-2027-01-01/` |

To repeat it: `npm test`, `npm run lint`, `npm run build`, `npm run e2e`, `npx tsx scripts/usb-validation/monitor-load.ts --dist=OLD,NEW`, `npx tsx scripts/usb-validation/long-session.ts`.

## N. Verdict

**CONDITIONAL PASS**, for the code of run 3 and for simulated signals.

| Mandatory check | Result |
|---|---|
| All browser tests, none skipped | passed, 170 of 170 |
| All unit tests | passed, 380 of 380 |
| Types, production build, start of the production build | passed |
| Busiest screen below 60 % | passed, 45.0 % |
| Chart against the samples | passed |
| Reading aloud, all ten situations | passed, with a stand-in for the voice |
| 30 minutes | passed, the last three minutes on a busy computer |

Why it is not a PASS:

1. The cause of the original READ failure is **unknown**.
2. Nothing was tested with a real board, with electrodes or with a person.
3. The flaws in L 8 are in this code.

**Recommended next stage:** use the redesigned code only after its own complete test run. Then repeat the connection tests with the real board by USB, without electrodes. Before any test on a person, the manufacturer has to confirm the exact setup in writing.

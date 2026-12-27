# Three-defect reliability report

| | |
|---|---|
| Date | 2026-12-25 |
| Defect 1, calibration after a change of settings | FIXED |
| Defect 2, false lost samples | FIXED |
| Defect 3, storage warning disappears | FIXED |
| Tested with | Automated tests and artificial devices. The final code has **not** run with the physical board |

## A. Summary

All three defects were real, and all three are fixed. The work was done in two steps:

1. **08:44 to 08:52:** an earlier session made a backup and a first correction. It left no report.
2. **From 09:29:** this session made a second backup, reviewed that work and tested it against the mission. Defect 1 was nearly complete, defect 2 was only partly fixed, and defect 3 lacked recovery and names. These gaps were closed.

Final result: 136 of 136 unit tests, 70 of 70 Chrome tests, type check and production build passed.

## B. Original state and backups

Project root: the folder that contains this `docs` folder. It is not a Git repository.

| Backup in `backup/` | Contents |
|---|---|
| `2026-12-25_084406-before-three-fixes` | The files changed in step 1, as they were before any correction |
| `2026-12-25_092951-before-reliability-review` | All source, scripts, build output and configuration as they were before step 2 |

## C. Backup verification (SHA-256)

Each backup has its list of hashes in `ORIGINAL_SHA256.txt`.

| Check | Result |
|---|---|
| Backup of 08:44 | 42 of 42 files match |
| Backup of 09:29 | 112 of 112 files match |
| All 52 backup files that existed before step 2 | Unchanged at the end |

## D. Defect 1: calibration stayed valid after a change

**Original behaviour.** After calibrating a device, someone could switch on Reverse direction and the calibration stayed valid. Looking right then sent "left". A regression test reproduces this on the original code.

**Root cause.** A calibration did not record which channels and directions it was made with. The app also found other mismatches (filter, sample rate, unit) but only displayed them. The command gate did not ask about them.

**Correction.**

- A device calibration now stores its channels and directions, next to the sample rate, unit and filters it already stored.
- The command gate refuses every command while any of these differs from the current signal. The reason is shown, with "Please calibrate again".
- Changing a channel or direction restarts the signal processing at once, so no half-seen movement continues under the new setting.
- Device calibrations saved before this correction do not say which channels they used. They are refused, not guessed.
- *Step 2:* the same now holds for simulator calibrations that do not say how they were made.
- Saved profiles, recordings and other preferences are kept. If the setting is changed back to what the calibration was made with, that calibration fits again.

**Files.** `src/engine/calibration.ts`, `commandGate.ts`, `pipeline.ts`, `engine.ts`, `types.ts`; `src/device/useNpgLite.ts`; `src/components/CalibrationView.tsx`, `NpgLitePanel.tsx`; `src/utils/calibrationFiles.ts`.

**Tests.**

| Required | Covered by |
|---|---|
| Normal, reversed horizontal, reversed vertical, other channels | All commands work when calibrated that way |
| No opposite command | 4 calibrations, each with all 11 other channel and direction settings: no command passed |
| Filter, sample rate, unit | Each blocks commands |
| Reload | Chrome test: still blocked after a restart |
| Old or damaged calibration | Refused, with a reason |
| Recalibration | Commands work again |

## E. Defect 2: samples counted as lost that were only late

**Original behaviour.** After the page was busy for about half a second or more, hundreds of samples could be reported as lost although all arrived.

**Root cause.** The board numbers its samples from 0 to 255 and starts again. The app also used the clock: if too much time had passed, it added blocks of 256 lost samples. A busy page looks the same.

**First correction, and why it was not enough.** Step 1 waited to see whether the data caught up. A page that catches up *slowly* still produced the fault. Measured on that version, with nothing lost:

| Situation | Reported lost |
|---|---|
| 1 s freeze, then 10 samples every 17 to 19.5 ms | 512 |
| One repeated sample after a 0.5 s freeze | 255 |

**Final correction.**

- **Lost** contains only samples that the board's own counter skipped. Time never adds to it.
- If time is missing and is not made up for, the connection log says that samples *may* be missing, or that the page was busy, and that they are not counted. This text is part of the exported report.
- Repeated and out-of-order samples are not used and are counted as unreadable, not as lost.
- After a long pause, gesture recognition starts afresh, so a movement cannot be pieced together across it.
- The protocol, the commands and the firmware are unchanged.

**Files.** `src/device/npgLiteProtocol.ts`, `src/device/npgLiteConnection.ts`, `src/engine/validation.ts`, `src/engine/types.ts`.

**Tests.** Continuous data; pauses from 0.1 to 3 s; slow catch-up at 9 speeds; 300 varied patterns of a busy page; really missing, repeated and out-of-order samples; full buffer; recovery; one hour of data with a freeze every minute and three samples really missing (result: exactly 3). In Chrome: late delivery, a page frozen for 1.2 s, a real loss, and the exported report.

**Expectations that were changed.** Some tests expected blocks of 256 to be counted from the time alone. Two of them, in `npgLite.test.ts` and `npgLiteHardware.test.ts`, are older than this mission. That expectation is exactly what the mission rules out. They now check the exact loss shown by the counter and, separately, the suspected rest. The Chrome test for a real loss now drops fewer than 255 samples for the same reason. No test was removed or skipped.

## F. Defect 3: storage warning disappeared too early

**Original behaviour.** If saving the messages failed and the draft was saved next, the warning vanished although the messages were not stored.

**Root cause.** The app remembered only whether the *latest* save had worked.

**Correction.**

- Every record that failed is remembered separately. The warning stays until all of them are stored.
- *Step 2:* the warning names them, for example "Not saved: saved messages."
- *Step 2:* the newest version of each failed record is kept, and tried again after the next successful save. Before, it was stored only if the person changed it again.
- *Step 2:* a browser without storage no longer counts as a successful save.
- A failed save leaves the previously stored version untouched.

**Files.** `src/utils/storage.ts`, `src/App.tsx`.

**Tests.** Normal, failed and partly failed saves; several failures at once; storage full; recovery of one of two; newest version wins; warning state; reading back as after a reload. In Chrome: warning, name, recovery and a real reload.

## G. Test results

| Check | Before the mission | After step 1 | Final |
|---|---|---|---|
| Unit tests | 111 of 111 (earlier report) | 129 of 129 | **136 of 136** |
| Chrome tests | 67 of 67 (earlier report) | Not run in this session | **70 of 70** |
| Type check | Passed (earlier report) | Passed | **Passed** |
| Production build | Passed (earlier report) | Not run in this session | **Passed** |

- **Skipped:** none.
- **Failures on the way:** one older unit test with the expectation described in E, and one step in a new Chrome test that exported the report before starting diagnostics. Both were corrected in the tests; the app was right.
- **Proof that the tests find the faults:** the final unit tests were run against both backups. For each of the three defects, tests fail on the original code and on the code after step 1.
- The Chrome tests cover READ, WRITE, HELP, Session History, connection, simulator, recording and export. They fail on any browser console error; there was none.
- **Not executed:** the physical board with the final code, Bluetooth with a real board, Firefox, Safari, tests with a person.

## H. Files

**Changed in the mission (20):** the product files named in D, E and F, and `src/device/npgLite.test.ts`, `src/device/npgLiteHardware.test.ts`, `src/engine/engine.test.ts`, `src/utils/storage.test.ts`, `src/utils/controlCenter.test.ts`, `scripts/e2e.ts`.

**Of these, changed in step 2 (10):** `src/App.tsx`, `src/utils/storage.ts`, `src/engine/calibration.ts`, `src/device/npgLiteProtocol.ts`, `src/device/npgLiteConnection.ts`, four test files (all but `controlCenter.test.ts`) and `scripts/e2e.ts`.

**Created:** this report and the two backup folders. **Deleted:** no source file or backup. `dist/` was built again; its previous contents are in the backups.

## I, J, K. Confirmations

- **Backups:** every earlier backup is preserved and unchanged.
- **Firmware and hardware:** not changed by this mission. The board was not contacted by it.
- **Git:** no Git operation. No repository was created.
- **Dependencies:** `package.json` and `package-lock.json` are identical to the backup.

## L. Remaining risks and limits

1. **Large losses are not fully counted.** The counter cannot show whole blocks of 256 missing samples (about half a second). A loss of 600 shows as 88, plus the note in the connection log. **"Lost: 0" therefore means: the counter shows no loss.** Compare it with samples per second, which should stay near 500.
2. **After such a loss, times in a recording are too short** by the uncounted part.
3. **A changed board or electrode position is not noticed.** The app compares settings, not wiring. Calibrate again after touching either.
4. **Unsaved changes are lost if the page is closed** while the warning is shown. The warning says so.
5. **Signal recordings stay in memory only,** as before. Download them to keep them.
6. **Noticed, not changed:** changing the channel direction during a recording leaves both directions in one recording. This is outside the three defects and needs your approval.

## M. Readiness for the next stage

**Ready for another USB test without electrodes. Not cleared for electrodes on a person.**

The exported report of 2026-12-25 03:54 UTC shows real USB communication: 37,232 samples, 499.5 per second, no loss shown. It proves the connection and the six raw channels, not eye signals. It was made after step 1 but before step 2, so the final code should first repeat it.

Before any electrode test: confirmed electrical safety from the manufacturer, and isolated, battery-powered operation.

## N. Conclusion

All three defects are fixed and covered by regression tests. None remains open. This does not show that eye movements are recognised correctly on a person, and it is no medical or clinical validation.

# Final recording safety report

> **Update 2026-12-27, later the same day:** "every second" was true only for a visible tab. In a background tab the saved copy was up to 60 seconds behind. This is fixed for connected devices: arriving data now starts the saving. The browser can still pause a page. A real board was also tested by USB, without electrodes. See the [project status](../FINAL_PROJECT_STATUS.md) and [known issues](../FINAL_KNOWN_ISSUES.md).

2026-12-27. For the project owner and anyone who continues NeuroBridge.

**The defect is fixed.** Recordings are now stored in the browser while they run, come back after a refresh, and the browser asks before you leave while one has not been downloaded. All tests passed with synthetic data. **No real hardware was tested.**

## 1. Defect and root cause

Refreshing or closing the page destroyed all recordings without a question.

- Recordings existed only in the memory of the page. The Session History keeps an entry about a recording, never its samples.
- Nothing listened for the page being left.
- Nothing knew whether a recording had been downloaded. A failed export showed no message.
- A sixth recording removed the oldest, even if it had never been downloaded. This was a second way to lose data.

## 2. How the protection works

| Layer | What it does |
|---|---|
| Storage | A running recording is written to the browser’s database (IndexedDB) every second, and once more when it stops |
| Question | The browser asks before refresh, closing the tab, or leaving, while a recording runs or one is not downloaded |
| Warning | A notice with a download button stays on every screen until each recording is downloaded |
| No replacement | With five recordings, a new one does not start until you delete one |

IndexedDB is part of the browser, so no package was added. Local storage, used for settings, is too small for a ten-minute recording.

## 3. States of a recording

| State | How it is known | Shown as |
|---|---|---|
| In progress | The engine is recording | Stop button with the time |
| Completed | The recording has ended | Entry in the list |
| Stored locally | The browser reported the whole write as complete | “Kept in this browser” |
| Not stored | The write failed | “Not kept: …” with the reason |
| Export generated | The data was checked and the file text was made | No own label; a failure is named |
| Download started | The browser took the file without an error | “CSV download started” with the time |
| Acknowledged | NeuroBridge noted it for this one recording | The warning for it ends |

## 4. Storage and recovery

- Id, start time, direction, inputs, filter and order of samples stay the same. A finished recording exports the identical file before and after a refresh.
- An interrupted recording is recovered once, marked “Interrupted”, and entered once in the Session History.
- Every write is all or nothing. After a failed write, the next one includes everything that is missing.
- If stored data is damaged, the recording ends at the last sound sample, and the list says how many are missing. An unreadable one is reported and not deleted. Nothing is filled in.
- A recording that runs in another tab is left alone. It appears here when that tab has stopped it or is closed.
- An existing recording with the same id is never overwritten.
- Only you delete recordings. A download does not remove the stored copy.

## 5. Export

The recording is checked first: it must have samples, valid numbers and rising times. Then the file is made and handed to the browser. A failure at any step is shown, and the recording still counts as not downloaded.

**“Download started” does not mean “saved”.** You can cancel a download, or the disk can be full, and a web page is never told. Check your downloads folder. JSON counts as a download too, but only CSV can be opened in NeuroBridge again.

## 6. Limits set by the browser

- The browser chooses the words of its question.
- Chrome asks only after you have clicked or typed on the page. If you refresh twice without touching it, it does not ask the second time. The stored copy is still there.
- An interruption can cost the samples since the last write, usually up to about one second.
- A browser can delete stored data when space runs out, and you delete it yourself when you clear site data. In a private window it is gone when the window closes.
- **Killed browser:** Chrome was ended by force three times while recording. After 2.4, 3.7 and 5.1 s, it recovered 2.0, 3.0 and 5.0 s without a gap. This is evidence for these cases, not a guarantee. **Power loss and a crash of Windows were not tested.**

## 7. Decisions you should know

- **Changing screens shows the warning but does not ask.** The mission asked for a warning before internal navigation. A recording continues on every screen, so nothing can be lost there. A question would stand between a person and HELP. The warning is therefore visible on every screen instead.
- **A sixth recording no longer starts** instead of replacing the oldest. One existing test expected the replacement and now checks the new rule.
- **Recordings now stay in the browser, without encryption,** until you delete them. Before, they were gone when the page closed. Anyone who uses this browser profile can open them. “Delete all my data” removes them.
- Recordings opened from a file are not stored again, because the file exists.

## 8. Changed files

| File | | Change |
|---|---|---|
| [src/App.tsx](../../src/App.tsx) | Changed | Uses the new parts; no recording is replaced |
| [src/components/DeviceView.tsx](../../src/components/DeviceView.tsx) | Changed | Passes the list on |
| [src/components/RecordingGuard.tsx](../../src/components/RecordingGuard.tsx) | New | Warning on every screen |
| [src/components/RecordingsCard.tsx](../../src/components/RecordingsCard.tsx) | Changed | State of each recording, export errors, texts |
| [src/components/SettingsView.tsx](../../src/components/SettingsView.tsx) | Changed | Warning before deleting everything; text |
| [src/components/advanced/AdvancedView.tsx](../../src/components/advanced/AdvancedView.tsx) | Changed | Passes the list on |
| [src/components/advanced/DataSection.tsx](../../src/components/advanced/DataSection.tsx) | Changed | Passes the list on; texts |
| [src/components/ui.tsx](../../src/components/ui.tsx) | Changed | A button in a notice moves below the text on phones |
| [src/engine/engine.ts](../../src/engine/engine.ts) | Changed | Lets the running recording be read for saving. No change to signals |
| [src/hooks/useRecordings.ts](../../src/hooks/useRecordings.ts) | New | State of every recording, question before leaving |
| [src/types.ts](../../src/types.ts) | Changed | Comment only |
| [src/utils/recordingExport.ts](../../src/utils/recordingExport.ts) | New | Checking and exporting |
| [src/utils/recordingSafety.test.ts](../../src/utils/recordingSafety.test.ts) | New | 9 unit tests |
| [src/utils/recordingStore.ts](../../src/utils/recordingStore.ts) | New | Storing and recovering |
| [scripts/browser.ts](../../scripts/browser.ts) | Changed | Test tool: answers the browser’s question, opens a second tab |
| [scripts/e2e.ts](../../scripts/e2e.ts) | Changed | 17 new tests, one adapted, one unstable step fixed |
| [docs/USER_GUIDE.md](../USER_GUIDE.md) | Changed | Recording paragraph |

The build in `dist` was renewed, which replaces its generated files. The old build is in the backup. Signal processing, calibration, gesture rules, device protocol, firmware and packages were not changed.

## 9. Backup and checksums

- Backup: `backup/2026-12-27_131724-before-recording-safety`, 236 files, with `ORIGINAL_SHA256.txt`.
- Checksums of each changed file before and after: [SHA256_BEFORE_AFTER.txt](recording-safety-evidence/SHA256_BEFORE_AFTER.txt).
- All earlier backups are unchanged.

## 10. Tests added

Nine unit tests and 17 Chrome tests whose names start with “keep:”.

| Required scenario | Tested by |
|---|---|
| 1–3 Refresh, tab closed, leaving while recording | Chrome, with the real question answered “stay” and “leave” |
| 4–5 The same with a finished recording | Chrome |
| 6 Nothing at risk | Chrome: no question |
| 7 Repeated changes of screen | Chrome: never more than one listener |
| 8–9 CSV and JSON | Unit, and Chrome with real files on the disk |
| 10–11 Failed CSV and JSON | Unit, and Chrome with forced errors |
| 12–13 Several recordings | Chrome, also beside a running one |
| 14 Empty or damaged | Unit |
| 15–16, 20, 22 Recovery, no duplicates, repeated visits | Chrome |
| 17–18 Storage full, partial failure | Chrome with its real storage limit lowered |
| 19 Damaged stored data | Unit and Chrome |
| 21 Cable pulled | Chrome with an artificial board |
| 23–25 Warning, keyboard, announcement | Chrome: audit in light and dark, Tab and Enter, live region |

**Cannot be tested automatically here:** the wording of the browser’s question, a real screen reader, deletion by the browser when space runs out, power loss, and other browsers.

## 11. Results

| Check | Result |
|---|---|
| Unit tests | 166 of 166, none skipped |
| Chrome, final code, three complete runs | 94 of 94 each time (282 of 282), none skipped |
| Type check, production build | Passed |
| Ten minutes from an artificial board | 300,001 samples stored, no gap, identical file after a refresh |
| Five recordings of ten minutes | Listed 2.6 s after opening the page; 150 MB of memory |
| Work for the page while recording | 11.6 %, before the change 11.3 % |

### Faults found on the way

The tests found three faults in the first version of this work. All are fixed.

1. A stored piece could hold more samples than counted, so recovery ended too early.
2. “Delete everything” reported success before the browser had finished.
3. An interrupted recording stayed hidden if the old tab was still closing.

The ten-minute run was made before the third fix, which only changes how recordings are found at the start.

### Unstable Chrome tests

- **Known cause, fixed:** the phone menu was clicked while Read was still scrolling. The test now waits until the page stands still. It expects the same as before.
- **Second cause:** some tests measure blinks and scanning to fractions of a second. While other programs used the computer, six earlier complete runs of the unfinished work had 7, 4, 3, 3, 3 and 0 failures. Some of these came from the faults above and from mistakes in the new tests. The old version failed one test in each of two runs.
- **Comparison:** the same 77 tests three times on each version gave 230 of 231 for both. So the change did not make the app less stable.
- **Change:** the new tests write to the disk all the time and now run last. After that, all three runs passed. On a busy computer, single timing tests can still fail.

Details: [final runs and earlier failures](recording-safety-evidence/).

## 12. Remaining risks

- Only a downloaded file is safe outside the browser.
- If the browser cannot store at all, a recording exists only on the page. NeuroBridge says so within about a second and asks before leaving.
- If you delete a recording in one tab, another open tab still shows it until its next refresh.
- The other defects in the [defect register](../MASTER_TESTING/DEFECT_REGISTER.md) are unchanged. MT-02 and MT-07 are solved by this work.

## 13. Try it yourself

In PowerShell, in the project folder. If another program uses port 3000, Vite shows a different address.

```powershell
npm.cmd run dev
```

1. Open the address in Chrome and press **Record signal**.
2. After five seconds, press F5. Chrome asks. Choose **Cancel**: the recording continues.
3. Press F5 again and choose **Reload**. Open **Device**: the recording is there, marked “Interrupted”.
4. Press **CSV** and check the file in your downloads. The warning disappears.
5. Press F5. Chrome does not ask, and the recording is still in the list.
6. Record again and close the tab. Chrome asks. Leave, open NeuroBridge again, and look under **Device**.

Expected each time: at most about the last second is missing. For the later test with the real board, use the [USB procedure](POST_FIX_USB_HARDWARE_VALIDATION_REPORT.md#5-your-test-with-the-real-board), without electrodes.

## 14. Project status

| Area | Status | Reason |
|---|---|---|
| Software demonstration | PASS | Works with simulated signals |
| Automated software validation | PASS | All checks passed on the final code |
| Recording data integrity | PARTIAL | Verified in Chrome with synthetic data. Real board, power loss and other browsers are open |
| Physical NPG Lite USB validation | NOT TESTED | With this version. An older version passed on 2026-12-25 |
| Genuine EOG signal acquisition | BLOCKED | Electrical safety is not confirmed by the manufacturer |
| Genuine gesture recognition | BLOCKED | Needs genuine EOG |
| READ, WRITE, HELP with genuine EOG | BLOCKED | Needs genuine EOG |
| Accessibility validation | PARTIAL | Automatic checks and emulated phones only |
| Supervised usability validation | BLOCKED | Needs the steps above and people |

**Real hardware tested in this mission: none.** No electrodes, no person, no flashing, no Git operation.

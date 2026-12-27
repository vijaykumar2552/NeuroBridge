# Defect register

> **Update 2026-12-27, later the same day:** MT-02 (lost recordings), MT-07 (unstable test step) and MT-08 (out-of-date texts) are fixed. The other defects are open.

2026-12-27. **No critical defect was found, and nothing was changed.** All items were found with synthetic data or by reading the code. "Known" means that an earlier report already names it.

| Order | ID | Severity | Defect | Known |
|---|---|---|---|---|
| 1 | MT-02 | Medium | Closing or refreshing the page deletes recordings without asking | Yes |
| 2 | MT-01 | High before use with a person | Natural blinks and strong drift cause unwanted commands | Yes, new numbers |
| 3 | MT-03 | High before use with a person | Reading wide lines causes commands | Yes |
| 4 | MT-04 | High before use with a person | A long look may cause a second, opposite command | Yes |
| 5 | MT-05 | Medium | A wrong sample rate is shown, but nothing warns | Yes |
| 6 | MT-06 | Low | "Reconnect" fails after a pulled USB cable | Yes |
| 7 | MT-07 | Low, tests only | Four Chrome test failures with one cause | Cause now confirmed |
| 8 | MT-08 | Low | Out-of-date texts | Yes |
| 9 | MT-09 | Medium | Calibration limits made for microvolts; one try per movement | Yes |

MT-02 comes first because it can cost the data of your next hardware test, and the fix is small. MT-01, MT-03, MT-04 and MT-09 should wait for real recordings: tuning them on synthetic signals could make them worse with real eyes.

## MT-01: unwanted commands from natural blinks and drift

- **Steps:** simulator signal with drift, natural blinks between the movements (seeds 9101 to 9110). Or: two natural blinks of 70 % of the deliberate length within 350 ms.
- **Result:** 31 unwanted commands in 20.8 minutes with drift, 20 with artifacts, 4 with a clean signal. The pair counts as a deliberate double blink in 10 of 10 cases.
- **At rest:** 3 commands in 60 minutes with drift, 3 with artifacts, 0 with a clean signal.
- **Cause:** a blink is judged only by size and length, and a natural one can reach both limits. The 75 % limit is applied to the length the app measures, so a pair of 70 % still passes.
- **Place:** [streamingRecognizer.ts](../../src/engine/streamingRecognizer.ts) (blink pairs), [gestureCalibration.ts](../../src/utils/gestureCalibration.ts) (limits).
- **Effect:** wrong selections. WRITE and HELP still ask before speaking, but a double blink also answers "yes" to that question.
- **Smallest fix:** measure natural blinks during calibration and set the limits between both kinds. Needs real data.

## MT-02: recordings are lost without a question

- **Steps:** record, refresh the page, open Device.
- **Result:** the recording is gone. The page did not ask.
- **Cause:** recordings are held in memory only, and no handler for leaving the page exists.
- **Place:** [App.tsx](../../src/App.tsx#L164) (list of recordings).
- **Smallest fix:** ask before leaving while a recording runs or one has not been downloaded.
- **Until then:** press **CSV** before closing or refreshing.

## MT-03: reading causes commands

- **Steps:** artificial reader, lines at least 80 % as wide as a calibrated look.
- **Result:** 12 to 20 commands in 24 lines. Up to 60 %: none.
- **Cause:** the jump back to the next line looks like a deliberate look.
- **Place:** [streamingRecognizer.ts](../../src/engine/streamingRecognizer.ts). In Read, the commands change the sentence.
- **Smallest fix:** narrower lines in Read, or eye control paused while reading silently.

## MT-04: long look with an opposite echo

- **Steps:** see point 8 of the [audit](../reliability/FINAL_PRE_EOG_HARDWARE_READINESS_REPORT.md). Not repeated today; the fixes since then do not address it.
- **Cause:** if the amplifier lets a steady signal sink back, the return looks like the opposite movement. The NPG Lite's limit is unknown.
- **Smallest fix:** ask the manufacturer for the frequency range first (question 8 of the inquiry), then decide.

## MT-05: no warning for a wrong sample rate

- **Steps:** see point 10 of the audit. The present code still only shows the rate.
- **Effect:** at 250 or 1,000 per second, times would be wrong by a factor of 2. The real board sent 499.5, so it is not affected.
- **Place:** `measuredRate` in [engine.ts](../../src/engine/engine.ts).
- **Smallest fix:** a warning outside 475 to 525 per second. These limits are a proposal.

## MT-06: "Reconnect" after a pulled USB cable

- **Steps:** connect by USB, pull the cable, plug in, press **Reconnect**. Shown with an artificial board that follows Chrome's rules.
- **Cause:** Chrome treats the port as a new one.
- **Place:** [useNpgLite.ts](../../src/device/useNpgLite.ts). **Connect by USB** works.
- **Smallest fix:** say so at once, or offer only **Connect by USB** after a pulled cable.

## MT-07: unstable Chrome tests

- **Steps:** run the Chrome tests several times. Affected: "smallest phone…" and three "every screen and section…" tests.
- **Result:** 4 failures in 231. Always the same step: opening the menu directly after Read.
- **Cause:** Read scrolls smoothly to the current sentence. The test measures the button, the page moves, and the click lands beside it. A menu button in view opened in 24 of 24 tries from 0.15 s after Read appeared. It missed only when pressed in the instant the screen opened, while the page was moving.
- **Place:** helper `go` in [e2e.ts](../../scripts/e2e.ts).
- **Smallest fix:** wait until the page stands still, as other tests already do. Not changed here, so that no expectation or test was touched.

## MT-08: out-of-date texts

- [DeviceView.tsx:43](../../src/components/DeviceView.tsx#L43) and [ConnectionSection.tsx:50](../../src/components/advanced/ConnectionSection.tsx#L50) say no real board was tested.
- [NpgLitePanel.tsx:206](../../src/components/NpgLitePanel.tsx#L206) calls Bluetooth "the only way to use the device on a person" without saying that safety is not confirmed.
- Several documents in `docs/hardware` and the `FINAL_…` files still describe the state before 2026-12-25.
- **Smallest fix:** correct the wording.

## MT-09: calibration limits

- See points 12 and 13 of the audit. Fixed limits were chosen for microvolts but are applied to counts, and each movement is measured only once.
- **Place:** [gestureCalibration.ts](../../src/utils/gestureCalibration.ts).
- **Smallest fix:** decide after the first real recordings.

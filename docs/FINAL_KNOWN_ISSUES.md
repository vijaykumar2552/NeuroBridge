# Known issues

2026-12-25, updated 2026-12-27. No known defect stops the software demonstration.

## Open

| # | Issue | Effect | What to do |
|---|---|---|---|
| 1 | A real NPG Lite was tested by USB only, for 136 and 83 seconds. On the first day three attempts failed before one worked, for a reason that was not recorded | Bluetooth, long sessions and eye signals are unknown | Longer USB test, then Bluetooth without a person |
| 2 | Recognition is known only from generated signals | Real performance unknown | Real recordings, later |
| 3 | Natural blinks with strong drift cause about one false command per minute | Unwanted selections; speaking still asks first | Improve with real data |
| 4 | We found no manufacturer document that confirms electrical safety with electrodes, by USB or by Bluetooth on battery | No electrodes on a person | Ask the manufacturer |
| 5 | Browser tests depend on real time. On 2026-12-27 six of them failed now and then on a busy computer, because the test program clicked too late; the app had reacted correctly. Their timing was corrected on the same day. "settings persist, and deleting all data works" failed twice before that; its cause is not established | A run may still fail on a very busy computer | Close other programs, repeat, and note the name if it happens again |
| 6 | Speech was never checked by ear | The sound may fail on a particular computer | Check before each demo |
| 7 | No test with a screen reader, a real phone, or browsers other than Chrome | Unknown problems possible | Test with Narrator or NVDA first |
| 8 | Stored messages and recordings are not encrypted | Others with the same browser profile can read them | Use a separate Windows account |
| 9 | A recording comes back after the page is closed, but usually about its last second is missing. The browser can pause a background page or delete its data. Five recordings at most | Data loss | Keep the tab visible, download what you need |
| 10 | With simulated signals, reading wide lines causes commands, and a long look may cause a second, opposite one | Unwanted selections | Do not use for eye control by a person |
| 11 | The calibration limits were made for microvolts and never checked with a real signal; the board sends counts | Calibration may be refused or fit badly | Check with real recordings |
| 12 | A wrong sample rate is shown, but nothing warns | Movements may be judged wrongly | Compare the rate in the diagnostics with 500 |
| 13 | **Reconnect** fails after a pulled USB cable | One more step | Use **Connect by USB** |
| 14 | An unreadable stored recording can be removed only with "Delete all my data" | It stays in the list | Download the others first |
| 15 | Interface and word suggestions in English only | – | – |

## Still to decide

- No licence has been chosen for NeuroBridge. Until then others have no clear right to reuse it.
- The version in `package.json` is still 0.0.0.

## Fixed in the final audit

A recording lost when the cable was pulled, and a wrong "Read aloud" entry in the history.

On 2026-12-27: pressing a simulator button inside a question by keyboard closed the question. It counted as cancelled, so nothing was spoken by mistake.

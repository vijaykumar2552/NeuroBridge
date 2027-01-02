# Known issues

2026-12-25, updated 2027-01-02. No known defect stops the software demonstration.

## Open

| # | Issue | Effect | What to do |
|---|---|---|---|
| 1 | A real NPG Lite was tested by USB only, for 136 and 83 seconds. On the first day three attempts failed before one worked, for a reason that was not recorded | Bluetooth, long sessions and eye signals are unknown | Longer USB test, then Bluetooth without a person |
| 2 | Recognition is known only from generated signals | Real performance unknown | Real recordings, later |
| 3 | Natural blinks with strong drift cause about one false command per minute | Unwanted selections; speaking still asks first | Improve with real data |
| 4 | We found no manufacturer document that confirms electrical safety with electrodes, by USB or by Bluetooth on battery | No electrodes on a person | Ask the manufacturer |
| 5 | Browser tests depend on real time. On 2026-12-27 six of them failed now and then on a busy computer, because the test program clicked too late; the app had reacted correctly. Their timing was corrected on the same day. "settings persist, and deleting all data works" failed twice before that; its cause is not established | A run may still fail on a very busy computer | Close other programs, also a second test run, repeat, and note the name if it happens again |
| 6 | Speech was never checked by ear | The sound may fail on a particular computer | Check before each demo |
| 7 | No test with a screen reader, a real phone, or browsers other than Chrome | Unknown problems possible | Test with Narrator or NVDA first |
| 8 | Stored messages and recordings are not encrypted | Others with the same browser profile can read them | Use a separate Windows account |
| 9 | A recording comes back after the page is closed, but usually about its last second is missing. The browser can pause a background page or delete its data. Five recordings at most | Data loss | Keep the tab visible, download what you need |
| 10 | With simulated signals, reading wide lines causes commands, and a long look may cause a second, opposite one | Unwanted selections | Do not use for eye control by a person |
| 11 | The calibration limits were made for microvolts and never checked with a real signal; the board sends counts | Calibration may be refused or fit badly | Check with real recordings |
| 12 | A wrong sample rate is warned about only in the Hardware Centre, under **Signal quality** | Movements may be judged wrongly | Look there before a session |
| 13 | **Reconnect** fails after a pulled USB cable | One more step | Use **Connect by USB** |
| 14 | An unreadable stored recording can be removed only with "Delete all my data" | It stays in the list | Download the others first |
| 15 | Interface and word suggestions in English only | – | – |
| 16 | If the browser's storage is full or refuses to write, the note "download started" of a recording cannot be stored. The app says so | After a reload the recording says "Not downloaded yet" again. No samples are lost | Check your downloads folder, make room, download again if needed |
| 17 | The Signal Visualizer, the Hardware Centre and the comparison with Chords have run only with an artificial board | Differences with the real board are unknown | [Real test](hardware/REAL_NPG_LITE_USB_VALIDATION.md#9-doing-the-real-test) by USB, without electrodes |
| 18 | The browser never tells the app whether a download was finished or cancelled | "Download started" does not mean that the file exists | Look into your downloads folder |
| 19 | The board’s counter does not count samples that its firmware skips. Both real sessions are short by about 60 samples, which “0 lost” does not show | The time axis can lag by about 0.12 s | `npm.cmd run usb -- --connect` finds such pauses by the clock. [Details](hardware/USB_DETECTION_DIAGNOSIS.md#4-what-the-real-board-has-shown-so-far) |
| 20 | The Hardware Centre sees USB sockets only on Windows and with the local server of this project | From a published page, steps 1 to 4 of the connection check say that nobody could look | Run NeuroBridge on this computer, or use `npm.cmd run usb` |
| 21 | A recording does not hold the packet counter, the version of the processing, the answer of the board, or the ends of the converter | A replay cannot say whether samples were clipped. Two versions of the program cannot be told apart by the file | Needs a [decision about the format](decisions/EOG_GRAPH_TECHNICAL_DECISIONS.md#g-12-waiting-more-facts-inside-the-recording) |
| 22 | The smallest noise limit of the recognition is the number 22, whatever the unit is. It was chosen for microvolts | With a board that sends counts, movements may be refused too often or too rarely | Check with real recordings, together with number 11 |
| 23 | In a recording made while calibrating with the simulator, the movements of the calibration count as asked for and not used | Session Analytics shows too many missed movements for such a recording | Do not record while calibrating |
| 24 | The advice to calibrate again follows two simple limits that were never checked with people | It may come too early or too late | Calibrate again whenever movements are missed |
| 25 | With one movement only, the phrases cannot be reached from the texts | Somebody has to choose **Phrases** or **Quick Needs** once. Read then opens there | – |
| 26 | On 2027-01-01 the browser test "read aloud continues by itself and stops when speech fails" failed once: the text was over before **Stop** took effect. The cause is unknown. The test is unchanged and has passed in every complete run since | It could happen again on a very busy computer | [What was examined](validation/RELEASE_READINESS_2027-01-01.md#e-reading-aloud). Note the time and what else was running |
| 27 | A voice that stays silent while the browser says that it is speaking cannot be noticed | The screen says "Reading aloud" and nothing is heard. **Stop** works | Choose another voice |
| 28 | Everybody who uses this browser shares the same settings. Only calibrations can be kept per person | Speed, text size and voice have to be changed when the person changes | One Windows account or browser profile for each person |
| 29 | The Recordings screen lists only the first 200 marks of a recording | Later ones are not in the list | The downloaded file has all of them |

## Still to decide

- No licence has been chosen for NeuroBridge. Until then others have no clear right to reuse it.
- The version in `package.json` is still 0.0.0.

## Fixed in the final audit

A recording lost when the cable was pulled, and a wrong "Read aloud" entry in the history.

On 2026-12-27: pressing a simulator button inside a question by keyboard closed the question. It counted as cancelled, so nothing was spoken by mistake.

On 2026-12-28: when a recording had found no room in the browser, was downloaded and could be stored only later, it said "Not downloaded yet" again after a reload. No samples were lost. On the same day: when the browser refused to store that note, the app kept silent. It now says so.

On 2026-12-29 and 2026-12-30: the theme "System" sometimes did not follow the computer. Cards moved while scrolling, so a click near the edge of the screen could miss its button. A browser that refused 3D graphics at the last moment left an error in its console; the still picture appeared as intended. When a new sentence began while someone was pressing **Stop** in Read, the page moved and the press was lost; it now waits for the release.

Also on 2026-12-30: while a text was read aloud, **Stop** could leave the window; it now stays below the page header. The FFT Visualizer named tiny calculation remains as the highest peak. With a fixed height, narrow lanes of the Signal Visualizer showed only the number 0. Details: [USB validation](hardware/REAL_NPG_LITE_USB_VALIDATION.md#6-faults-found-and-fixed). The top of the page called the signal of a board by USB "Good signal" although no electrodes were attached. It now says "Bench signal". For a moment after pausing, the Signal Visualizer named the time of an earlier picture. After a reload or Back the page could glide by itself to an old place while someone was pressing a button. “Skip to main content” opened the Dashboard instead of staying on the screen. Opening a question near the end of a page moved the page by 24 pixels.

On 2027-01-01: a tap on the Processing Lab was lost while its picture was still appearing. On a phone, links between its steps pointed out of the card. Pressing **Stop** just after a text had ended, or twice quickly, began to read again. "Waiting for the voice to start" and "Reading aloud" could stay for ever when a voice never began or fell silent; now an error says so. The chart of the Signal Monitor calculated every line anew for every picture. Details: [release readiness](validation/RELEASE_READINESS_2027-01-01.md#d-changes).

Also on 2027-01-01, found during the [redesign](UI_PRODUCT_TRANSFORMATION_REPORT.md#8-faults-found-on-the-way): the bars of the confidence always looked full, whatever the number beside them said. The logo had no colour in the menu of a phone. With high contrast, free places for recordings looked taken. In narrow windows, the panels beside the 3D picture were cut off. When a recording reached its 10 minutes, the app left the open screen by itself, even while somebody was writing. While the browser was still reading the stored recordings, the app said "No recordings".

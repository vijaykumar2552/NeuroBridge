# EOG Control Centre, Session Analytics and the phrase board

2027-01-01. This report follows the [graph accuracy work](validation/EOG_GRAPH_ACCURACY_REPORT.md) and the earlier [interface](UI_MOTION_UPGRADE_REPORT.md) reports.

![EOG Control Centre](ui/control-centre.jpg)

All pictures show the simulator. **No board and no person was involved.** Nothing here says how well NeuroBridge recognises a real eye movement.

## 1. What is new

| Screen | Change |
|---|---|
| **EOG Control Centre** (new) | Signal as received and filtered, recognised movements, confidence and quality on one time axis. For every movement: the signal it was judged on, the limits, and why it was used or not |
| **Session Analytics** (new) | Length, missing samples, quality and movements of the running signal or a recording, a second session beside it, and a quality report as a file |
| **Read** | New part **Phrases**: eight groups, then whole sentences on large tiles. By eye it asks before speaking |
| **Calibration** | One of five states with its reason, and signal, noise, drift and both channels as measured now |
| **Help** | Looks and works as before. Scanning and the speech status are now shared with the phrases |

Write was checked against the request and already had what it asks for: large keys, word suggestions, sentence preview, editing, and a question before speaking.

## 2. Research and what followed from it

Seven projects were read: OpenBCI GUI, BrainFlow, OptiKey, Iris AAC, EyeLS, Oculy and py-openbci. Three of them have no licence and one is GPL. No code, picture or data was taken from any. The [comparison](research/NEXT_GENERATION_INTERFACE_RESEARCH.md) also lists where Chords ends and NeuroBridge goes further.

| Decision | Reason |
|---|---|
| One time axis for signal, movements, confidence and quality | In the programs that were read, these are separate parts. Here the eye can go straight down from a movement to its cause |
| A reason for every movement that was not used | The safety rules hold commands back. Without a reason that looks like a fault |
| Groups, then sentences | Fewest steps to a whole sentence, an idea of Iris AAC |
| No choosing by looking at a place | EOG here tells left, right and blinks, not where somebody looks |
| No emergency tile | NeuroBridge cannot call anybody |
| No free arrangement of windows | More to operate, nothing gained with two channels |
| No overall mark, no accuracy badge | None was ever checked with people |

## 3. Graphs

| Requested | Where |
|---|---|
| Horizontal and vertical, received and filtered | Control Centre, **Raw**, **Filtered** or **Both**; **Separate** or **Together** |
| Amplitude over time | **Over time**: highest minus lowest value of every second |
| Trend of the quality | **Over time**, with the worst value of every second |
| Timeline of movements | Below the signal, on its time axis |
| History of the confidence | In the timeline, and in **Over time** |
| Movements laid on their beginning | **Movements laid over each other**, newest 12 of a kind. Nothing is averaged |
| Comparison of sessions | Session Analytics, **Compare with** |
| Quality report | Session Analytics, on screen and as a JSON file |
| Spectrogram | Stays in the FFT Visualizer. Eye movements are single events, so it adds nothing to the Control Centre |

Zoom, moving a stopped picture, pointing, markers, full screen and saving work in the signal itself. The trend is read by pointing or with the arrow keys.

## 4. What is measured, and what is not

- **Confidence** is the number the recognition itself uses, a sum by fixed rules. The screen says that it is neither a probability nor an accuracy.
- **Right, wrong, missed, precision and recall** appear only for simulated sessions, because only the simulator knows what was meant. Otherwise the screen says "Not measured". A rate per hour needs at least five minutes.
- **Three kinds of numbers are kept apart**: from training (none, there is no trained model), from stored signals, and from the running session.
- **Electrodes**: an open connection only says that samples arrive. The screen says that contact is not measured.
- **Converter limit**: "limits not known", unless the source states them.
- **Model version**: the fixed rules have no version number, and a recording does not hold the version of NeuroBridge. The screen says so.
- **Natural and intended blinks**: the length of a blink is shown. The recognition does not tell them apart beyond its existing rules, so no such label was invented.

## 5. Structure

```
pipeline ─> recogniser ─> command gate ─> app
                │               │
                └── SessionInsight (listens only, limited size) ─> screens
```

- `SessionInsight` keeps 300 movements, the signal of the newest 40, and 600 seconds. It decides nothing.
- A recording is analysed by the same pipeline as a live signal, in steps of 4,000 samples, so that eye control goes on meanwhile. The recording is only read.
- Recognition, command gate, board protocol and the format of recordings are unchanged. **Mark this moment** uses the free text that markers already had.
- New: `ControlCentreView.tsx`, `SessionAnalyticsView.tsx`, `PhraseBoard.tsx`, `ReadTabs.tsx`, `SpokenNotice.tsx`, ten files in `components/control/`, `engine/insight.ts`, `engine/analysis.ts`, `engine/calibrationState.ts`, `hooks/useScan.ts`, `utils/movementTable.ts`, `utils/phraseBoard.ts`, `utils/sessionReport.ts`, and their tests.
- Changed: Read, Help, Calibration, signal pictures, navigation, `engine.ts`, `storage.ts`, `index.css`.
- No new package.

## 6. Movement and accessibility

- The same times and curves as before: 120, 200 and 280 milliseconds. New movements: the answer of the recognition arrives, bars grow to their value, the mark beside "Watching a movement" lights up, calibration states change.
- Numbers and words are there from the first moment. Nothing waits for an animation, and nothing moves a line of the signal.
- Reduced motion stops all of it.
- Phrases work by looking and blinking, **by one movement alone**, by keyboard, mouse and touch. Read opens with the part used last.
- State is never shown by colour alone. Trends and timeline can be read with the keyboard and name their values for screen readers.
- The automatic check ran on both new screens in light and dark, standard and high contrast, at four widths.

## 7. Tests

| Check | Before | Now |
|---|---|---|
| Types (`npm run lint`) | no errors | no errors |
| Unit tests (`npm test`) | 350 of 350 | 380 of 380 |
| Browser tests in Chrome (`npm run e2e`) | 154 of 154 | 170 of 170. In the first complete run 2 of 163 had failed, see below |
| Production build (`npm run build`) | no errors | no errors, no warnings |

What was found on the way:

- A new surface had the name of an existing style. The signal stood beside its heading instead of below, and the readings of the FFT Visualizer would have changed too. Seen in the first screenshot and renamed.
- A recording that stopped less than a second after a movement showed a table of zeros. Leaving that movement out is right, because its decision could still be open. The screen now says so.
- Two new tests were wrong themselves: one expected other words, one did not wait long enough for a whole round of scanning.
- The first complete run had two failures: the chart of the Signal Monitor was just over its limit of processor time, and a reading ended before **Stop** took effect. The chart was made cheaper. Several faults around **Stop** were found and repaired, but the cause of that one failure is **not known**. Everything about it: [release readiness](validation/RELEASE_READINESS_2027-01-01.md).
- Found only later, during the [redesign](UI_PRODUCT_TRANSFORMATION_REPORT.md): the bars of the confidence in the Control Centre always looked full. The numbers beside them were right. Repaired, with a test.

## 8. Performance

{{PERF}}

## 9. Known limits

- **No real board was connected**, so all of this has run only with the simulator and an artificial board.
- The advice to calibrate again follows two simple limits that were never checked with people.
- The phrases cannot be reached from the texts with one movement alone. Somebody has to choose them once.
- In a recording made while calibrating with the simulator, the movements of the calibration count as missed.
- No test with a screen reader, a real phone, or a person who depends on such a program.
- All others: [known issues](FINAL_KNOWN_ISSUES.md).

## 10. Protected things

{{PROTECTED}}

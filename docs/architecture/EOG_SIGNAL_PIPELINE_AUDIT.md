# EOG signal pipeline: audit before the changes

| | |
|---|---|
| Date | 2027-01-01 |
| State examined | The working folder on branch `main`, on top of commit `67548ff`, with 140 changed or new paths that are not committed |
| Method | The code was read from the cable to the picture. Every suspected fault was then reproduced with the unchanged program |
| Baseline | Unit tests 309 of 309, type check without errors. Browser tests 150 of 150, from 2026-12-31 on the same code |
| What came of it | [Design](EOG_SIGNAL_PIPELINE_DESIGN.md), [report with measurements](../validation/EOG_GRAPH_ACCURACY_REPORT.md) |

**In short:** received samples reach the picture unchanged and in the right order. The faults are at the edges: one wrong number about missing samples, files that are opened with a guessed rate, a replay that differs after a pause, and lines that leave the picture without a word.

No board was connected. Statements about a real board come from the session of 2026-12-27 and are marked.

## 1. The way of a sample

| Step | File and function | What happens |
|---|---|---|
| Device, transport | `src/device/npgLiteConnection.ts`, `openUsb`, `openBluetooth` | `WHORU` gives the number of channels, `START` begins. USB at 230400 baud, or Bluetooth notifications |
| Bytes to packets | `src/device/npgLiteProtocol.ts`, `SerialFrameParser.push`, `parseBleNotification` | Looks for `C7 7C … 01`, keeps an unfinished packet for the next read |
| Counter to index | same file, `CounterUnwrapper.next` | Turns the 8-bit counter into a number that keeps rising. Skipped numbers are lost samples |
| Channels and time | same file, `routeSample` | `timeMs = index · 1000 / 500`. Chooses the horizontal and vertical input and mirrors a reversed one. All inputs travel along unchanged |
| Into the program | `src/device/useNpgLite.ts`, `onSamples`, then `src/engine/engine.ts`, `accept` | One path for device, simulator and replay |
| Buffer for looking | `src/dsp/signalHistory.ts`, `SignalHistory.push` | 60 seconds of every input, each sample with its own time |
| Recognition and recording | `src/engine/pipeline.ts`, `SignalPipeline.push`; `engine.ts`, recorder | Checks, filters, recognises, records |
| Filters of the picture | `src/dsp/displayFilter.ts`, `FilteredHistory.follow` | Writes into its own memory |
| Picture | `src/components/visualizer/WaveScope.tsx`, `paint`, `trace` | Canvas, once per frame of the screen |

## 2. The twenty questions

| # | Question | Answer | Evidence |
|---|---|---|---|
| 1 | Are bytes decoded correctly? | **Yes**, high byte first | Example frames in `npgLiteHardware.test.ts`; 291,102 of 291,102 values equal to the bytes in the [comparison of 2026-12-30](../hardware/REAL_NPG_LITE_USB_VALIDATION.md) |
| 2 | Packets cut at any place? | **Yes** | Test "serial frames decode identically however the bytes are split" |
| 3 | Recovery after damaged packets? | **Yes**, byte by byte to the next valid frame | Test "recovers after garbage, a cut frame and sync bytes inside data" |
| 4 | Is unreadable data refused? | **Yes, as far as it can be seen.** The packets carry no checksum: a changed bit inside a value is not noticed unless the value is impossible | `SerialFrameParser`, limit 5161 by USB and 4095 by Bluetooth |
| 5 | Is the order kept? | **Yes.** Late packets are dropped, never sorted in | `createIntake.accept` |
| 6 | Are the channels right? | **Yes, in the order of the packet.** Which input is horizontal depends on the wiring and is a setting | `routeSample`, `inputName` |
| 7 | Is the rate verified? | **Measured, not verified.** 500 is a constant of the firmware. The running rate is measured against the clock of the computer and shown beside it | `RateMeter` |
| 8 | Do times come from the acquisition? | **Yes**, from the counter, never from drawing | `routeSample` |
| 9 | Can samples be doubled? | **No.** A repeated counter is dropped | `createIntake.accept` |
| 10 | Are losses noticed? | **Up to 255 in a row, exactly.** Whole turns of 256 and samples the firmware itself skips leave no trace in the counter | `CounterUnwrapper`, field `suspected` |
| 11 | Does the picture leave out samples? | **No.** Dense pictures keep first, lowest, highest and last value of every screen column | `trace` |
| 12 | Are there invented points? | **No.** But the *number* of missing samples was invented in one case: fault A1 | |
| 13 | Is the line smoothed? | **No.** Straight lines between samples, none across holes | `trace` |
| 14 | Are drawing and acquisition separate? | **Yes.** A slow screen gives fewer pictures, never fewer samples | `useBrush` |
| 15 | Are the buffers limited? | **Yes:** 60 s for looking, 15 s for recognition, 10 minutes for a recording, less than one frame in the parser | `HISTORY_SECONDS`, `BUFFER_SECONDS`, `MAX_RECORDING_MS` |
| 16 | Is anything lost during a pause of the picture? | **No.** The picture works on a copy, the source goes on | `SignalView.pause` |
| 17 | Do filters start anew with every bundle? | **No.** Only after a pause of more than 40 ms | `FilteredHistory.follow`, `SignalPipeline.push` |
| 18 | Do filters change raw values? | **No** | `rawH`, `rawV` and `SignalHistory` are never written again |
| 19 | Does a recording keep the received values? | **Yes, for the two eye channels.** A channel set to "reversed" is stored mirrored (4096 − value), and the file says so | `toRecordedFrame`, `recordingToCsv` |
| 20 | Does a replay show the same signal? | **Raw: yes. Filtered: not after a pause without a skipped counter.** Fault A3 | |

## 3. Faults found

Each was reproduced before anything was changed.

| # | Fault | Shown by | Consequence |
|---|---|---|---|
| A1 | A pause of unknown length is reported as "21 samples missing" | 1,500 samples, one marked as coming after a pause, none skipped: "21 samples missing, 1.4 %" | A number that was never measured |
| A2 | Such a pause cannot be seen in the picture, only as a small break in the line | Time goes on by one step, so the coloured strip has no width | The person does not notice it |
| A3 | A recording does not keep such a pause | Replay: raw values equal, filtered values up to 545 counts away | The replay is not the same signal |
| A4 | A file without a stated rate is opened without a word about it | `time_ms,ch1,ch2` opens with 500 Hz, no note | A guess looks like a fact |
| A5 | Holes, uneven time steps and unused columns of a file are not mentioned | 50 rows removed: no note. Steps of 2.9 and 1.1 ms: "344.83 Hz". Six channels: four dropped | The person trusts a file that has gaps |
| A6 | The Processing Lab takes 250 Hz for a file from Chords | A file of 500 samples per second: 250 Hz, without a warning. A file of 4,000 per second: 2,000 | Time and every frequency are wrong by a factor of two |
| A7 | Files from Chords cannot be opened as a recording | "No time column was found" | No comparison with the same data |
| A8 | With a fixed height or zoom, a line can leave its lane without a sign | `WaveScope`: the lane is cut, nothing is written | A cut-off peak looks like a flat one |
| A9 | Samples at the end of the converter look like any other in the picture | Only the table below says so | Saturation is easy to miss |
| A10 | A single sample between two holes is not drawn | `trace` moves the pen and draws no line | A received sample is invisible |
| A11 | Repeated and late packets share one count, and the places where the counter jumped are not counted | `LinkTraffic.repeated` | Three different faults look alike |
| A12 | Findings do not say when they happened | `judgeSignal` | The person cannot look at the place |
| A13 | Values of unknown unit are labelled µV in a replay | `recordingSource` | A unit nobody confirmed. Also finding F-09 of the [architecture](NEUROBRIDGE_ARCHITECTURE.md) |

### Found later, while the changes were made

The first reading missed these. They belong to the same state of the program.

| # | Fault | Shown by | Consequence |
|---|---|---|---|
| A14 | The smaller chart on Monitor, Dashboard, Calibration and Device pressed samples flat at the edge of its scale | `EogWaveformCanvas`: each value was limited to the scale before drawing | A high peak looks like a flat top, as if the converter had clipped |
| A15 | The same chart drew a straight line across missing samples: always up to 40 ms, and over any length when many samples share a pixel | Reading, then a picture with a hole | A signal that was never received |
| A16 | The name of a lane covered the oldest part of the signal, also in the Signal Visualizer | Pictures of 1440 and 390 pixels width | Received samples that cannot be seen |
| A17 | The chart of the Processing Lab drew only every n-th sample, limited values to its scale and crossed holes | 20,000 samples on show: 88.9 % of the peaks of one sample were not drawn | Short peaks disappear without a word |
| A18 | The Processing Lab read an empty cell as the number 0 | A file with an empty cell: 200 samples, one of them 0 | An invented sample |
| A19 | The refusal "high-frequency noise (30.1 µV)" appeared for a device that delivers counts | `recognizeGestureFromWindow` wrote µV always | A unit nobody confirmed. Only the wording was wrong |
| A20 | The program did not say how much its filters delay the picture | Nothing in the filter panel | Times read from a filtered curve are about 29 ms late, unnoticed |

## 4. What already worked and stays

Packet parser, counter, one path for all sources, raw and filtered signal apart, filters with memory, frequency analysis that leaves holes open, pause and looking back 60 seconds, recording in pieces with recovery. None of it was rewritten.

## 5. What cannot be answered without the board

- Whether the board really samples at 500 per second. The session of 2026-12-27 showed 499.3, possibly because of one pause of 0.12 s.
- Whether the firmware skips samples. Its counter does not count them.
- Microvolts per count. The manufacturer does not publish the amplification.
- Anything about eye signals. No electrodes were ever used.

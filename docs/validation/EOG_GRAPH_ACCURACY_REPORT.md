# Accuracy of the signal pictures: report

| | |
|---|---|
| Date | 2027-01-01 |
| Result | **PARTIALLY VERIFIED.** The software is proven with artificial data. Nothing was proven with the real board, because it was not connected |
| Plan | [Test plan](EOG_GRAPH_ACCURACY_TEST_PLAN.md) |
| Background | [Audit](../architecture/EOG_SIGNAL_PIPELINE_AUDIT.md), [Chords research](../research/CHORDS_TECHNICAL_RESEARCH.md), [design](../architecture/EOG_SIGNAL_PIPELINE_DESIGN.md), [decisions](../decisions/EOG_GRAPH_TECHNICAL_DECISIONS.md) |

**In short:** the same recording, opened in NeuroBridge and in the Chords CSV Plotter, gives the same 11,922 samples with the same values, times and holes. Before the changes, NeuroBridge hid some peaks, drew lines across missing samples and guessed the rate of some files. That is repaired.

## A. At the start

| Already right | Inaccurate | Missing |
|---|---|---|
| Reading of packets, order of channels, counter, one path for all sources, received and filtered values apart, filters with memory | A number of missing samples that nobody had measured; lines across holes; peaks pressed flat or left out; a guessed rate; µV without a source | Question for the rate; marks for samples outside the scale; place of a fault; delay of the filters; a table for other programs; comparison with Chords on the same recording |

## B. Causes

The [audit](../architecture/EOG_SIGNAL_PIPELINE_AUDIT.md#3-faults-found) lists all 20 faults with their proof. The most serious:

| Cause | Proof | Consequence |
|---|---|---|
| The chart of the Processing Lab drew every n-th sample | With 20,000 samples on show, 88.9 % of the peaks of one sample were not drawn | Short peaks disappeared |
| The smaller charts limited values to the scale and joined lines over holes | Code and pictures | Flat tops and signals that never existed |
| The Lab took 250 per second for files from Chords | A file with 500 per second | All times and frequencies wrong by a factor of two |
| An empty cell was read as 0 | 200 samples, one of them 0 | An invented sample |
| Pauses without a known length were counted as 21 missing samples and not kept in the recording | 1,500 samples, none skipped. Replay up to 545 counts away | A wrong number, and a replay that differs from the live signal |

## C. Chords

The [research](../research/CHORDS_TECHNICAL_RESEARCH.md) has every feature with its class, the versions read and the licences. Chords-Web has no licence and the CSV Plotter is under GPL-3.0, so **no code was taken over**.

## D. What was changed

The structure stayed. No package was added, and the recording format is the same.

| Part | Files |
|---|---|
| Counting | `npgLiteProtocol.ts`, `npgLiteConnection.ts`, `signalHistory.ts`, `spectrumHistory.ts`, `overview.ts` |
| Drawing | `visualizer/trace.ts` (new), `WaveScope.tsx`, `EogWaveformCanvas.tsx`, `LabWaveformCanvas.tsx` |
| Files | `sampleTimes.ts` (new), `signalTable.ts` (new), `FileQuestionForm.tsx` (new), `recording.ts`, `eogSignalProcessing.ts`, `RecordingsCard.tsx` |
| Quality checks | `signalQuality.ts`, `QualityPanel.tsx`, `UsbDiagnostics.tsx` |
| Units and delay | `gestureCalibration.ts` (wording only), `streamingRecognizer.ts`, `pipeline.ts`, `displayFilter.ts`, `FilterPanel.tsx` |
| Proof | `signalPath.test.ts`, `fileImport.test.ts`, `trace.test.ts` (new); more tests in four other files; `plotter-compare.ts`, `performance.ts`, `dsp-check-plain.py` (new) |

## E. Proof

### Comparison with the Chords CSV Plotter

One recording of 24 seconds, made by calculation and sent through the real packet reader. It contains peaks of one sample, steps, drift, hum, noise, both ends of the converter and four holes. Both programs opened it and both pictures were measured. Times count from the start of the recording.

| | NeuroBridge | Chords CSV Plotter | Difference |
|---|---|---|---|
| Samples | 11,922 | 11,922 | 0 |
| Samples per second, from the file | 500 | 500 | 0 |
| Duration | 23.998 s | 23.998 s | 0 |
| Missing samples | 78 | 78 | 0 |
| Horizontal: highest | 3900 at 4.000 s | 3900 at 4.000 s | 0 |
| Horizontal: lowest | 130 at 6.000 s | 130 at 6.000 s | 0 |
| Vertical: highest | 4095 at 20.802 s | 4095 at 20.802 s | 0 |
| Vertical: lowest | 1709 at 1.428 s | 1709 at 1.428 s | 0 |
| Largest difference of a sample | | | 0 counts |
| Order of the channels | horizontal, vertical | horizontal, vertical | same |
| Window of 1 s | every sample at its place | every sample at its place | below 10⁻¹¹ pixel |
| Window of 10 s | every pixel column reaches its lowest and highest sample | the same | below 10⁻¹¹ pixel |

All 16 checks agree. Numbers: [plotter-comparison.json](evidence/plotter-comparison.json).

| NeuroBridge | Chords CSV Plotter |
|---|---|
| ![One second with a hole and a step in NeuroBridge](evidence/neurobridge-1s-until-17s.png) | ![The same second in the Chords CSV Plotter](evidence/plotter-1s-until-17s.png) |
| ![Ten seconds with peaks and holes in NeuroBridge](evidence/neurobridge-10s-until-23s.png) | ![The same ten seconds in the Chords CSV Plotter](evidence/plotter-10s-until-23s.png) |

The curves look different in height because the Plotter fits its scale to the whole file and NeuroBridge to the part on show. The values are the same.

**With a recording from the real board: PENDING.** There is none. The session of 2026-12-27 left only a report with counts, no samples.

### The other parts

| Part | Result |
|---|---|
| Sample integrity | Nine kinds of test signal arrive with every number, time and channel as sent. One hour of six inputs, 1,800,000 samples each: 0 wrong, 0 missing |
| Losses | Up to 255 missing samples in a row are counted exactly. 256 or more cannot be: in a trial, 520 were dropped and the counter showed 8. The program says so |
| Time | Equal to the counter of the packets for every sample. The true rate of the board is unverified |
| Amplitude | 0 counts difference from byte to picture. Counts, not microvolts |
| Filters and spectra | An independent calculation agrees to 6.4·10⁻¹⁰. 12 of its spectra with 2048 and 4096 points were left out to save time; the unit tests compare the transform with its definition |
| Recording and replay | Received and filtered values of the replay equal the live ones, also with holes and unknown pauses |

### Speed

AMD Ryzen 7 260 with Radeon 780M, Windows 10.0.26300, Chrome 159, window of 1440 × 1000, six inputs, received and filtered, artificial data.

| | |
|---|---|
| From the arrival of a sample to its picture | 82 ms in the middle, 101 ms at most, in 15 trials. Most of it is intended: the edge glides so that the picture does not jerk |
| Pictures per second | 30 |
| Main thread busy | 27 % |
| Processing without a picture | 5,000 to 8,000 times as fast as the data arrives |
| Memory of samples | Always the last 60 seconds |
| Long run, 8 minutes, six inputs, received and filtered | Sample to picture: median 84 ms, longest 114 ms; 27 pictures per second; main thread 28 % busy; memory 9.6 to 9.9 MB every minute, without growth; 30,000 samples held, 0 missing, 0 rejected, 0 page errors |
| One hour of data, processed without a picture | 1,800,000 samples, 0 wrong, 0 missing |

The time in the cable and in the board is not included.

## F. Tests

| Command | Result |
|---|---|
| `npm run lint` (type check) | No errors |
| `npm test` | 350 of 350 passed, 0 skipped |
| `npm run build` | Completed |
| `npx tsx scripts/e2e.ts` in Chrome, in three parts at the same time | 154 of 154 passed (52, 51 and 51), 0 skipped |

Earlier runs of this task did not all pass. Every failure was looked into, and none was hidden:

- **Counter of the board:** under load the artificial board of the test dropped 520 samples, and the one-byte counter showed 8. This is a real limit of the protocol, see section G. The test now drops exactly 20.
- **Size of a button:** the test measured a button while it was being pressed. It now waits until the press has ended.
- **FFT before there are enough samples:** the test asked several questions one after another while samples kept arriving. It now reads everything at one moment.
- **Changed direction blocks the device:** failed once while other programs used the computer, and passed alone and in the last full run.

No check was removed and no limit was raised.

## G. What is open

| Open | Why |
|---|---|
| Everything with the real board: true rate, samples the firmware skips, noise, comparison with Chords | It was not connected |
| Microvolts | The manufacturer has not published the amplification |
| Losses of 256 samples and more, and damaged numbers inside a packet | The protocol does not show them: a counter of one byte, no checksum |
| Clipping in a replay, packet counter and version of the processing in the file | Needs a new recording format, see [G-12](../decisions/EOG_GRAPH_TECHNICAL_DECISIONS.md#g-12-waiting-more-facts-inside-the-recording) |
| Noise limit 22 of the recognition | Chosen for microvolts, never checked with counts. Changing it would change the recognition |
| Other browsers and a real phone | Only Chrome was used |
| Eye signals | No electrodes, no person. This stays blocked until the written confirmation of the manufacturer and the approvals are there |

## H. Acceptance list

| Point | State |
|---|---|
| Packets decoded correctly | Proven with artificial bytes. Real board: 41,220 samples without an unreadable part on 2026-12-27 |
| Order of channels | Proven |
| Sampling rate | **Unverified**, and marked so: measured beside the nominal value |
| Time axis | Proven against the counter |
| Received values kept | Proven |
| Physical units only with calibration | Proven: counts |
| Losses found where the protocol allows it | Proven |
| Invalid data not shown as valid | Proven for what can be seen without a checksum |
| Received and filtered apart | Proven |
| Filters keep their memory | Proven |
| No peak hidden | Proven |
| Missing samples never shown as real | Proven |
| Recording keeps the original | Proven for the two eye channels. A channel set to "reversed" is stored mirrored, and the file says so |
| Replay equals the recording | Proven |
| Speed measured | Done |
| Automatic tests | See F |
| Comparison with Chords | Done with an artificial recording. **Pending** with a real one |
| Nothing else broken | See F |
| No unsupported claims | No statement about eyes, medicine or a percentage of accuracy |

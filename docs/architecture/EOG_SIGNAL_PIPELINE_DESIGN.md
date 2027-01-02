# EOG signal pipeline: design

| | |
|---|---|
| Date | 2027-01-01 |
| Applies to | The working folder after the changes of this date |
| Before it | [Audit](EOG_SIGNAL_PIPELINE_AUDIT.md) |
| Reasons and alternatives | [Decisions](../decisions/EOG_GRAPH_TECHNICAL_DECISIONS.md) |
| Proof | [Report](../validation/EOG_GRAPH_ACCURACY_REPORT.md) |

**The structure of the program did not change.** The path of a sample was sound. The changes are at its edges: counting, files, and what the picture says about itself.

## 1. The way of a sample

```
 board ──► bytes ──► packets ──► counter ──► channels, time ──► one entrance (engine.accept)
                        │            │                               │
                 unreadable,     missing, jumps,          ┌──────────┼────────────────┐
                 faults          repeated, late,          ▼          ▼                ▼
                                 unknown pauses     SignalHistory  recognition     recorder
                                                    every input,   own filters     received and
                                                    60 s           15 s            filtered values
                                                       │
                                              ┌────────┴────────┐
                                              ▼                 ▼
                                       received values    filtered copy ──► spectrum
                                              └────────┬────────┘
                                                       ▼
                                                    picture
```

| Rule | How it is kept |
|---|---|
| Drawing never slows reception | The picture reads from memory when it has time. A slow screen gives fewer pictures, not fewer samples |
| Received values are never changed | Filters write into memory of their own |
| A hole stays a hole | Missing samples get no value anywhere: picture, filter, spectrum, table |
| What nobody can know gets no number | A silence the counter cannot measure is an "unknown pause", without a count |

## 2. Time

- `time = sample number ÷ nominal rate`. The sample number comes from the counter of the packets, never from the moment of drawing.
- The **nominal rate** for the NPG Lite is 500 per second, a constant of its firmware. It is **not verified**.
- The **effective rate** is measured against the computer's clock and shown with its uncertainty. It is used for frequencies only when it clearly contradicts the nominal one.
- Files: times in the file win. If there are none, the program **asks** for the rate and notes that the answer was entered by hand.

## 3. Amplitude

- The unit is **counts** of the converter for a device, µV only for the simulator and for files that say so, and "unit not known" for everything else.
- There is no factor from counts to µV, because the manufacturer has not published the amplification.
- Each lane has its own scale: automatic, or fixed by the person. Samples outside it are marked with ▲ or ▼ and a count. Samples at the end of the converter are named as clipped.

## 4. Filters

| | Filter of the picture | Filter of the recognition |
|---|---|---|
| File | `src/dsp/displayFilter.ts` | `src/engine/filters.ts` |
| Used for | Looking, spectrum if chosen, filtered columns of "Save this window" | Gestures, filtered columns of a recording |
| On at the start | Yes, drawn together with the received signal. Either can be shown alone | Yes |
| Stages in order | High-pass 0.1, 0.5 or 1 Hz; notch 50 or 60 Hz, 4 Hz wide; low-pass 10 Hz (EOG) | Notch 50 or 60 Hz, Q 6; low-pass 20 Hz |
| Type and order | Each stage second order. High-pass and low-pass are Butterworth, −3 dB at the cutoff | The same |
| Made by | Bilinear transform, calculated for the rate of the source, 64-bit numbers, not rounded | The same |
| Form | Transposed direct form II | Direct form I |
| Phase | Causal, not linear: different speeds are delayed differently | The same |
| Delay at 500 per second | 116 ms at 0.5 Hz, 46 at 1, 29 at 2, 28 at 5, 27 at 8 Hz. The value at 2 Hz is shown in the program | 12 to 13 ms between 0.5 and 8 Hz |
| A bump of 130 ms | 22 ms later, 93 % of its height | 12 ms later, 99.9 % |
| Start | As if the first value had always been there, so there is no jump. The resting level needs about 10 s to fade at 0.1 Hz | The same start; no slow part |
| Between packets | Memory is kept. How the samples are bundled makes no difference | The same |
| After a break | Up to 40 ms missing: goes on. Longer, or an unknown pause: starts again | The same |
| Too low a rate | A stage that the rate cannot carry is left out and named | Left out |

There is no number for the version of the processing in a recording; section 8 says why.

## 5. Picture

- Straight lines between received samples. No smoothing, no curve, no interpolation.
- With more than about one sample per pixel, each pixel column shows its first, lowest, highest and last sample. No peak can disappear.
- No line crosses a break. A single sample between two breaks gets a mark of its own.
- The newest edge glides by up to a few hundredths of a second, so the picture does not jerk with the packets. Only the edge moves; each sample keeps its time.
- Four different things are kept apart: **pausing the picture** (reception and recording go on), **pausing the source** (simulator and replay only), **stopping the recording**, and **disconnecting**.

## 6. Quality checks

The program never says "good". The best result is "No fault found by these checks", because no check can see whether electrodes are attached. All limits are engineering choices in `LIMITS` in `src/hardware/signalQuality.ts`. They are fixed, not settings, so that two people see the same result.

| Check | Calculation | Warning from | Fault from | Place shown |
|---|---|---|---|---|
| Packet integrity | Unreadable parts, repeated and late packets, faults of the stream such as a full buffer | any | 5 % unreadable | no |
| Sample continuity | Numbers the counter skipped ÷ all that should be there | any missing, or an unknown pause | 5 % | yes |
| Time steps (files) | Steps that are no whole number of periods, more than 20 % off | more than 1 % | – | no |
| Effective sample rate | Samples ÷ time of the computer | 1 % off | 5 % off | no |
| Interruptions | Silences over 40 ms, lost connections | any | silent now | yes |
| Channel variation | Correlation of two inputs | above 0.98 | – | no |
| Flatline | Longest stretch without any change | 250 ms | never changes | yes |
| Clipping | Samples at the end of the converter | any | 2 % | yes |
| Signal range | Highest minus lowest | under 8 counts | – | no |
| DC offset | Distance of the mean from the middle of the converter | 50 % of the way to the end | 85 % | no |
| Drift | Size of a straight trend, and the part of the movement it explains | 10 % of the half range and 50 % explained | – | no |
| Mains hum | Power at 50 or 60 Hz ÷ all power | 50 % | – | no |
| Fast noise | Noise from second differences ÷ deviation | 50 % | – | no |
| Sudden jump | Largest step between neighbours | 60 % of the range and 12 times the noise | – | yes |

| Word in the task | Word in the program |
|---|---|
| Good | "No fault found by these checks" |
| Warning | "Something needs attention" |
| Poor | "Not usable as it is" |
| Unavailable | "No signal to check", or a single check as "not known" with the reason |
| Not yet validated | "Not enough samples yet" |

Each warning carries its reason. A warning that stands for two looks becomes an entry of the log, with its place where there is one. Another entry says when it has gone.

## 7. Files

| File | For | Contains |
|---|---|---|
| Recording (CSV, JSON) | Keeping and replaying. **Format unchanged** | Received and filtered values of the two eye channels, times, unit, rate, origin, channel choice, filter settings, markers |
| Table (CSV) | Other programs, such as the Chords CSV Plotter | Names in the first row, one row per sampling period, `NaN` where samples are missing |
| Save this window (CSV) | The part on show | As the table, with **every** input, received and filtered |
| Connection report | Looking for faults | Counts of packets, losses, jumps, silences and faults |

Missing samples and unknown pauses are noted in the recording as ordinary markers, which the format always allowed. A replay therefore restarts its filters at the same places as the live signal.

## 8. What needs a decision before it can be built

These four things were asked for, but each needs a **change of the recording format**, which is not allowed without approval:

1. The counter of every packet.
2. The version of the processing beside the filter settings.
3. The answer of the board (`NPG-LITE-6CH`), the measured rate, and the ends of the converter. Without them a replay cannot check clipping.
4. All inputs instead of the two eye channels.

A possible plan: a format version 3 that only adds lines and columns; the program goes on reading version 2; existing recordings are never converted. Today "Save this window" keeps every input for the 1 to 10 seconds on show, without touching the format.

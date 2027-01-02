# Test plan: accuracy of the signal pictures

| | |
|---|---|
| Date | 2027-01-01 |
| Results | [Report](EOG_GRAPH_ACCURACY_REPORT.md) |
| Data | **Made by calculation.** No board, no electrodes, no person |

## 1. Rules

- The expected value comes from the definition of the test signal or from a second program, never from the routine under test.
- A passed test with artificial data says something about the software only. It says nothing about the board or about eyes.
- Not done is written as "pending", never as "passed".

## 2. Automatic tests

`npm test` runs all of them.

| Part | What must hold | Where |
|---|---|---|
| A. Test signals | Sine, square, impulse, step, drift, several frequencies, noise, clipped and flat signals arrive with every number, time and channel as sent, through the real packet reader | `src/engine/signalPath.test.ts` |
| B. Packets | Any cut of the bytes gives the same samples; damaged, repeated, late and impossible packets are refused and counted apart; the counter may turn over; 255 losses are exact, more are only suspected | `src/device/npgLite*.test.ts`, `signalPath.test.ts` |
| C. Time | Times come from the counter; holes keep their width; rates of files are calculated or asked for; uneven times are named | `signalPath.test.ts`, `src/utils/fileImport.test.ts` |
| D. Amplitude | Same counts at every station; no µV without a source for it | `signalPath.test.ts`, `src/engine/engine.test.ts` |
| E. Filters | −3 dB at the cutoff, 12 dB per octave, delay, start, bundling, breaks, ten minutes of stability | `src/dsp/dsp.test.ts` |
| F. Recording and replay | Received and filtered values of the replay equal the live ones, also with holes and unknown pauses | `signalPath.test.ts` |
| G. Drawing | Every sample has its place; no peak disappears; no line crosses a break; a single sample is visible | `src/components/visualizer/trace.test.ts` |
| H. Quality checks | Each fault is found with its place, and a sound signal raises none | `src/hardware/hardware.test.ts` |
| I. Frequencies | Comparison with the definition of the transform; amplitude, windows, holes, an impossible rate | `src/dsp/dsp.test.ts` |

`npx tsx scripts/e2e.ts` tests the finished program in Chrome. With `--part=1/3`, `2/3` and `3/3` it can run in three parts at once.

## 3. Measurements

| Measurement | Command | Passed when |
|---|---|---|
| Comparison with the Chords CSV Plotter | `npx tsx scripts/usb-validation/plotter-compare.ts --plotter=FOLDER --out=FOLDER` | Same count, rate, duration, highest and lowest value, their times, holes and channels; each sample equal; each sample drawn within 0.5 pixel |
| Filters and spectra, recalculated | `npx tsx scripts/usb-validation/dsp-dump.ts FILE.json`, then `python -I scripts/usb-validation/dsp-check-plain.py FILE.json` | Relative difference below one millionth |
| Speed | `npx tsx scripts/usb-validation/performance.ts --gpu` | No sample lost; memory does not grow with time. Speed is reported, without a limit |
| Long run | the same with `--seconds=480` | The same, over 8 minutes |

For the first one, the [CSV Plotter](https://github.com/upsidedownlabs/Chords-CSV-Plotter) has to be downloaded into a folder outside this project.

## 4. With the board (pending)

USB cable only. **No electrodes, no person, no change to the board or its firmware.**

1. Connect the board and open **Hardware Centre**. All eight steps of the connection check must pass.
2. Let it run for 10 minutes. Note the effective rate with its uncertainty, missing samples, jumps, pauses, unreadable parts.
3. Record 60 seconds. Press "Table" in **Session History**.
4. Open that table in the Chords CSV Plotter with the rate from the file, and the recording in NeuroBridge.
5. Compare the values of section 3. The script does it with `--recording=FILE`, if the option is present, or by hand with the cursor.

Both programs must read **the same recording**. Two live sessions, one after the other, prove nothing.

## 5. Not part of this plan

Accuracy of eye control, electrodes, and anything about people. This stays blocked until the manufacturer has confirmed the exact setup in writing and the approvals are there.

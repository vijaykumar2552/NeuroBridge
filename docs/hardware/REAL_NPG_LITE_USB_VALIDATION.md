# Real NPG Lite by USB: validation and comparison with Chords

2026-12-30. For the owner of NeuroBridge and for students who continue the work.

**Result: the validation with the real board has not taken place yet.** The board was not connected on this day. Windows showed no serial port, neither at the start nor at the end, and a program watched for it in between. Why: [USB diagnosis](USB_DETECTION_DIAGNOSIS.md). Its Windows log also shows that the board was connected until 2026-12-28, 09:53, and on 2026-12-29 from 23:10 to 23:29.

What was done instead:

- A tool now compares NeuroBridge and Chords with the same bytes at the same moment. With an **artificial** board it found no difference in the received values. All remaining differences between the two programs are explained below.
- Four faults in NeuroBridge were found and fixed.
- The stored log of the real board from 2026-12-27 was evaluated again.

Nothing here says that eye signals are recognised or that a person can control the app. No electrodes were used.

| Mark | Meaning |
|---|---|
| **REAL** | Measured with your board on 2026-12-27, with an older version of the app |
| **ARTIFICIAL** | A program that sends the board's format with known, calculated values |
| **OPEN** | Not measured yet |

## 1. Configuration of the board

| Property | Value | Evidence |
|---|---|---|
| USB number | `303A:1001`, the USB port inside the ESP32-C6. Many ESP32 boards share it | REAL |
| Reply to `WHORU` | `NPG-LITE-6CH` | REAL |
| Inputs | 6 | REAL: the reply, and the length of the frames |
| Frame | `C7 7C`, counter, 6 × 2 bytes with the high byte first, `01`: 16 bytes | REAL: the first 64 bytes |
| Values | 12 bits, 0 to 4095 counts | REAL for the first four frames, all from 0 to 2828 |
| Order of the inputs | CH1 to CH6 in the order of the frame, as Chords does it | Read from the Chords source. Which socket is which input: OPEN |
| Speed of the port | 230400 baud | As in Chords |
| Sample rate | 500 per second by the firmware's name. The board does not report it | Measured: see section 3 |
| Firmware version, amplification | Not reported by the board | OPEN |

The first four real frames, decoded by the app and by the separate calculation with the same result:

| Counter | CH1 | CH2 | CH3 | CH4 | CH5 | CH6 |
|---|---|---|---|---|---|---|
| 1 | 847 | 1284 | 1860 | 1094 | 1109 | 1434 |
| 2 | 1 | 1279 | 2798 | 646 | 784 | 1754 |
| 3 | 0 | 1278 | 2828 | 625 | 769 | 1743 |
| 4 | 0 | 1281 | 2770 | 603 | 750 | 1798 |

CH1 falls to the lowest value at once. For an input with nothing connected this is not unusual, but it is worth a look in the next test.

## 2. How the comparison works

One program reads the port and writes down every byte with its time. It passes the same bytes to two browser pages: NeuroBridge, and the public Chords page, version 2.7.2a. Both believe that they are connected to the board. Two connections one after the other would show different moments and could never be compared sample by sample.

The numbers are read from the running programs: what they hold, what they draw and what they calculate. A third calculation, written separately, works from the raw bytes and decides who is right.

Chords has no licence. Its page was used and its source was read, but no code was copied.

## 3. Sample rate and continuity

| | REAL, 2026-12-27 | ARTIFICIAL, 2026-12-30 |
|---|---|---|
| Duration | 83 s | 88 s |
| Samples of each input | 41,220 | 43,868 |
| Lost by the counter | 0 | 0 |
| Damaged frames | 0 | 0 |
| Rate | 499.3 per second | Set: 500. Tool: 500.0004 ± 0.0003. App: 499.99 ± 0.02 |
| Time stamps | Not checked | 5,628 checked, all follow the counter |

**499.3 instead of 500** is a difference of 0.14 %, or 60 samples in 83 seconds. On 2026-12-25 it was 66 samples in 136 seconds. Nearly the same number twice points to a single pause of about 0.12 s and not to a slow board. The board’s counter does not count samples that the firmware skips, so “0 lost” does not rule this out. The tools now look for such pauses. Details: [USB diagnosis](USB_DETECTION_DIAGNOSIS.md#4-what-the-real-board-has-shown-so-far).

If the board did run at 499.3, all frequencies on the screen are 0.14 % too high: 10.00 Hz would be 9.99 Hz. That is far less than one line of the spectrum.

## 4. NeuroBridge and Chords, ARTIFICIAL board

All numbers are in the [result file](usb-validation/artificial-board-result.json). The six inputs carried known signals: a tone of 10.25 Hz, two tones together, a slow wave of 1 Hz, 50 Hz hum, a signal that is too large, and a constant value.

| Raw | Filtered: 0.1 Hz high-pass and 10 Hz low-pass |
|---|---|
| ![NeuroBridge, raw](usb-validation/neurobridge-raw.png) | ![NeuroBridge, filtered](usb-validation/neurobridge-eog.png) |
| ![Chords, raw](usb-validation/chords-raw.png) | ![Chords, filtered](usb-validation/chords-eog.png) |

The pictures of NeuroBridge say "Live device" because the artificial board sits where the real one would be. The app cannot tell them apart.

| Question | Result |
|---|---|
| Received values | NeuroBridge: 291,102 of 291,102 equal the bytes. Chords: 22,278 of 22,278 of its recorded values |
| Channels | Each input shows its own signal in both programs |
| Samples left out | None in either |
| Same filters | NeuroBridge equals the separate calculation. The two programs differ by at most 0.0034 counts, because Chords calculates with fewer digits |
| Drawing | NeuroBridge draws every sample at its place, without smoothing. Chords also draws only recorded values |
| 50 Hz hum | Both remove it. With the hum filter on, they differ by up to 3.7 counts |

**Differences that remain, and why:**

| Difference | Reason | Which is right |
|---|---|---|
| Chords shows −1 to 1, NeuroBridge counts | Chords divides by 2048 | Both. Multiply by 2048 |
| Without filters, Chords cuts off the upper half of a signal | Its lane reaches from −2048 to 2048 counts, but raw values lie around 2048 | NeuroBridge moves the scale to the middle of the converter. In Chords, leave the 0.1 Hz filter on |
| Up to 3.7 counts with the hum filter | Chords uses two filter stages, NeuroBridge one | Both are valid designs |
| NeuroBridge moves to the left, Chords overwrites from left to right | Style of the picture | Both |

## 5. Frequency spectrum, ARTIFICIAL board

| NeuroBridge | Chords |
|---|---|
| ![NeuroBridge, spectrum](usb-validation/neurobridge-fft.png) | ![Chords, spectrum](usb-validation/chords-fft.png) |

Both used the 0.1 Hz high-pass and the 45 Hz low-pass. NeuroBridge agrees with the mathematical definition of the transform to 15 digits. Both programs find the same strongest line in every input that carries a signal:

| Signal sent | Strongest line in both | NeuroBridge, counts | Chords, counts |
|---|---|---|---|
| 10.25 Hz, 400 counts | 10.25 Hz | 399.5 | 399.5 |
| 5 Hz, 300 counts, with a second tone | 4.88 Hz | 289.0 | 271.6 |
| 1 Hz, 500 counts | 0.98 Hz | 499.5 | 498.1 |
| 50 Hz, 600 counts, weakened by the filter | 49.80 Hz | 337.8 | 283.4 |
| 2 Hz, too large, cut off at the limits | 1.95 Hz | 2292.9 | 2269.5 |

- The lines are 0.49 Hz apart. A tone between two lines appears on the nearer one and reads too low. NeuroBridge weights the samples with a Hann window, which makes this error smaller. Chords uses none.
- With this window the error is at most 15 %.

## 6. Faults found and fixed

| Fault | Effect | Now |
|---|---|---|
| **Stop** in Read moved out of the window while the page followed the text | Stopping by mouse or finger needed scrolling first | The bar with **Stop** stays below the page header. A blink still stops |
| A very long sentence showed its end when you went back to it | Its beginning was out of sight | The page shows the beginning |
| The spectrum named calculation remains as "Highest peak", for example 13.18 Hz with 0.05 counts for a pure 1 Hz tone | A frequency that does not exist | A peak must reach 1 % of the strongest line. If the strongest part is too slow to be named exactly, the screen says so |
| With a fixed height, narrow lanes showed only the number 0 | The size could not be read | At least one number above and one below the middle |

| Read before | Read now |
|---|---|
| ![Before: no Stop button](usb-validation/read-before-1440.png) | ![Now: Stop is on the screen](usb-validation/read-after-1440.png) |

With 32-pixel text, **Stop** could be reached at none to three of the five sentences before, depending on the window. Now it can at all five, in the six window sizes of the tests, from 360 to 1440 pixels wide.

Board protocol, recording format, the two recorded eye channels and the recognition of eye movements are unchanged.

## 7. Tests

| Check | Result |
|---|---|
| Types and production build | Passed |
| Unit tests | 237 of 237, one new |
| Browser tests, Chrome | 125 of 125, twice in a row; four are new |

The first complete browser run had 7 failures of 125. Six came from the new **Stop** bar: on small windows it covered other buttons or the first sentence. That was corrected in the app. The seventh was a time-out in a settings test, which passed alone and in the next complete run without a change. In addition, one new test now waits until the page has come to rest before it clicks, and gives each sentence more time.

## 8. What still prevents calling the signal accurate

1. The new screens and the comparison have never run with the real board.
2. Nobody has applied a known signal to an input. Without one, only the numbers from the board can be checked, not what happens before the converter.
3. The amplification is unknown, so counts cannot become microvolts.
4. The exact rate of the board is open, see section 3.
5. Chrome's own reading of the port was not compared with the tool's. A second program for this is written, but it could only be tried up to the point where a board is needed.
6. An open input carries only hum and noise. It cannot show whether eye movements would be measured correctly.
7. The manufacturer has not confirmed electrical safety. Electrodes on a person stay blocked.

## 9. Doing the real test

You need the board, a USB data cable and the internet. **No electrodes, and nobody touches the inputs.**

1. Close Chords, the Arduino program and every other window that uses the board.
2. Connect the board by USB.
3. Find its port: `npm.cmd run usb`. It was COM5 before.
4. In the project folder, run these one after the other:

```
npx.cmd tsx scripts/usb-validation/compare.ts --port=COM5 --out=usb-result
npx.cmd tsx scripts/usb-validation/native.ts --app=neurobridge --out=usb-result
npx.cmd tsx scripts/usb-validation/native.ts --app=chords --out=usb-result
```

The first takes about two minutes and ends with "no differences" or a list of them. The other two take about one minute each and let each program read the port alone. They have never run with a board, so they may need a correction. The folder then holds pictures, results and the raw bytes.

These programs only send the commands that Chords sends too: `WHORU`, `START` and `STOP`. They do not change the firmware.

## 10. Files

| File | Content |
|---|---|
| `scripts/usb-validation/` | The comparison: reading the port, artificial board, both pages, separate calculation |
| [artificial-board-log.txt](usb-validation/artificial-board-log.txt), [artificial-board-result.json](usb-validation/artificial-board-result.json) | Log and numbers of the last run |
| `src/components/ReadModeView.tsx`, `src/index.css`, `src/motion.ts` | **Stop** bar, long sentences |
| `src/dsp/spectrum.ts`, `src/components/visualizer/useAnalysis.ts`, `src/components/FftView.tsx` | Naming of peaks |
| `src/components/visualizer/WaveScope.tsx` | Numbers on narrow lanes |
| `src/dsp/dsp.test.ts`, `scripts/e2e.ts`, `scripts/browser.ts` | Tests |

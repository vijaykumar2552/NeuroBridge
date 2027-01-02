# Signal Visualizer and FFT Visualizer

2026-12-30. Two new screens show every input of the source as waveforms, and one input as a frequency spectrum with band power and a Beta Candle. The model was [Chords Web](https://chords.upsidedownlabs.tech/stream) by Upside Down Labs.

![Signal Visualizer](ui/visualizer-desktop.jpg)

**Read this first**

- Everything is calculated from samples that arrived. Tests feed known signals in and compare the numbers that come out.
- The new screens have **not** been used with your real NPG Lite yet. They were tested with the simulator and with an artificial board that speaks the same protocol.
- The board sends converter counts. Its amplification is not reported, so nothing from it is shown in microvolts.
- No electrodes were used on a person. That stays blocked until the manufacturer confirms in writing that it is safe.

**Added later the same day:** measuring with two markers, a strip of the last minute, five window functions, frequencies over time, and formulas with their present values. They are described in the [Hardware Intelligence Centre report](HARDWARE_INTELLIGENCE_CENTRE_REPORT.md#4-signal-workstation).

## 1. What was there before

| Finding | Consequence |
|---|---|
| The app kept only the two eye channels. The other one or four inputs of the board were dropped after the check | You could not see them. All inputs are now kept for 60 seconds, for looking only |
| Times and frequencies rested on the nominal 500 Hz | The real rate is now measured beside it, see section 5 |
| The Signal Monitor shows 15 seconds of two channels, without a spectrum | Two new screens; the monitor stays as it was |
| Recordings hold the two eye channels | Unchanged, see section 11 |

Eye movement recognition, calibration, the board's protocol and the recording format are unchanged. In the existing engine and device code there are only small additions that copy samples and arrival times to the new screens. A test checks that recognition gives the same result with and without them.

## 2. Signal Visualizer

![Six inputs from an artificial board](ui/visualizer-six.jpg)

*Artificial test board with made-up signals, not a measurement.*

| Function | How it works |
|---|---|
| Inputs | As many as the source sends: 2 from the simulator, 3 or 6 from a board. Each has a lane, a colour and a name |
| Waveforms | Raw, filtered or both, always labelled RAW or FILTERED |
| Time window | 1, 2, 3, 5 or 10 seconds, at the time stamps of the samples |
| Height of a lane | Fits the signal, or fixed from ±50 to ±2048. Zoom from 1× to 10× |
| Pause, previous, next, back to live | Move the picture only. The device, eye control and a recording go on |
| Clear picture | Empties the picture. Recordings are not touched |
| Reading values | With the mouse, by touch, or with the arrow keys |
| Full screen | For each panel. [Picture](ui/visualizer-fullscreen.jpg) |
| Missing samples | A shaded gap instead of an invented line |

More pictures: [light and high contrast](ui/visualizer-themes.jpg), [phone](ui/visualizer-phone.jpg).

Between two samples there is a straight line and nothing else. When there are more samples than pixels, the first, lowest, highest and last value of every pixel column are drawn, so no peak is lost.

## 3. Filters of the picture

They work on copies. Eye control, calibration and recordings use the received samples and their own filters, as before.

| Order | Stage | Choices | Standard |
|---|---|---|---|
| 1 | High-pass, removes the resting level | Off, 0.1, 0.5, 1 Hz | 0.1 Hz |
| 2 | Notch, removes mains hum, 4 Hz wide | Off, 50, 60 Hz | 50 or 60 Hz, as in the settings |
| 3 | Band | None, EOG below 10 Hz, ECG below 30 Hz, EEG below 45 Hz, EMG above 70 Hz | EOG |

- High-pass and low-pass are second-order Butterworth filters: −3 dB at the cutoff, then 12 dB per octave. The notch is one second-order section. All are made with the bilinear transform.
- They can be set for all inputs or for one, switched off and reset. The stages that run are written out in their order.
- They keep their state between data packets, begin at the first sample without a jump, and start again after a pause of more than 40 ms.
- The 0.1 Hz high-pass needs about 10 seconds to settle. The screen says so.
- A stage that the sample rate cannot carry is left out and named.

**Different from your brief:** you named a 1 Hz high-pass. The current Chords source uses 0.1 Hz. 1 Hz also turns a held gaze into a short pulse, so 0.1 Hz is the standard here and 1 Hz can be chosen.

## 4. Frequency spectrum

![FFT Visualizer](ui/fft-desktop.jpg)

A radix-2 FFT, averaged by Welch's method. With N samples per segment, sample rate fs, samples x and window w:

| Step | Formula |
|---|---|
| Remove the straight line of each segment | x[n] − (a + b·n), least squares |
| Hann window | w[n] = 0.5 − 0.5·cos(2πn/N) |
| Transform | X[k] = Σ w[n]·x[n]·e^(−2πi·kn/N) |
| Frequency of a line | f[k] = k·fs/N, resolution Δf = fs/N, highest frequency fs/2 |
| Power density, unit²/Hz | P[k] = c·\|X[k]\|² / (fs·Σw²), averaged over the segments |
| Amplitude, unit | A[k] = c·\|X[k]\| / Σw, from the averaged power |

c is 2, and 1 for the first and last line.

| Setting | Choices | Standard |
|---|---|---|
| FFT size | 256, 512, 1024, 2048, 4096 | At least 2 seconds: 1024 at 500 Hz, Δf 0.488 Hz |
| Averaged segments, half overlapping | 1, 2, 4, 8 | 4 |
| Calculated from | Filtered or raw | Filtered |
| Frequencies up to | 15, 30, 60, 100 Hz, or the highest possible | 60 Hz |
| Height | Power density in dB, or amplitude | Power density |

- There is no result until one whole segment has arrived. Until then the screen counts the samples.
- Segments are never filled up with zeros and never lie across missing samples.
- A peak is named only if it is at least ten times as strong as the middle of the range on show and falls to a sixth or less on both sides. The slope of a slow signal is therefore not taken for a frequency. It must also reach 1 % of the height of the strongest line, so that calculation remains are not named. Below line 4, about 2 Hz at the standard size, no peak is named; if the strongest part lies there, the screen says so. The frequency is exact to ±Δf/2.
- A tone exactly between two lines reads up to 15 % too low in amplitude. This is a property of the Hann window. Band power does not have this error.
- Curves change ten times a second, digits 2.5 times. Both are calculated values; nothing is invented between them.

Chords uses no window function and shows amplitudes as parts of 2048 counts. After multiplying by 2048, tones that lie on a line have the same height in both programs; between two lines Chords reads lower. The [comparison](hardware/REAL_NPG_LITE_USB_VALIDATION.md) has the numbers.

## 5. Sample rate

The board does not report its rate. The app compares the board's sample count with the computer's clock and shows the result with its uncertainty. Frequencies use the nominal rate, unless at least 10 seconds of measurement contradict it by more than 1 %. Then the measured rate is used and named.

## 6. Band power

| Range | Hz |
|---|---|
| Delta | 0.5–4 |
| Theta | 4–8 |
| Alpha | 8–13 |
| Beta | 13–30 |
| Gamma | 30–45 |

Power = Σ P[k]·(width of line k inside the range), in unit². A line across a limit counts only with the part inside. So nothing counts twice, and neighbouring ranges add up exactly. The share is the power of a range divided by that of all five.

These are EEG names. In an eye signal they are only ranges of frequency. The screen says that they mean nothing about the brain, concentration, relaxation or mood. It also shows when a filter has removed most of a range.

## 7. Beta Candle

![Beta Candle](ui/fft-candle.jpg)

The height and light of the flame follow the calculated share of 13 to 30 Hz. Beside it are the number, the input, the state of the calculation and the course of the last minute.

It is labelled as an experimental frequency indicator. The text beside it says that NeuroBridge measures eye movements, not brain activity, and that the flame does not show attention, concentration or relaxation. There is no EEG mode. The slight sway of the flame is decoration and stops with reduced motion.

With the standard filter for eye movements the flame is almost always tiny, because that filter removes this range. Choose **Raw** to see it move.

## 8. Signal check

Five steps are shown one by one, because each says something else: source, data, samples complete, signal checked, findings. A connected board never counts as a good signal.

| Shown | From |
|---|---|
| Rate, samples received, missing, unusable | Time stamps and counter of the board |
| Minimum, maximum, mean, RMS, standard deviation, peak to peak | Received samples in the window, before any filter |
| At the limit | Part of the samples at the end of the converter; "not known" for the simulator |

| Finding | Limit |
|---|---|
| Flat | All samples have the same value |
| Clipped | Any sample at the end of the converter |
| Mostly mains hum | Half of the power or more at 50 or 60 Hz |
| Mostly fast noise | Noise above half of the standard deviation |
| Sudden jump | One step above 60 % of the whole range and 12 times the noise |

These limits are technical choices, not clinical ones. The check cannot tell whether electrodes are attached.

## 9. Tests

| Check | Before this work | Now |
|---|---|---|
| Type check (TypeScript) | passed | passed |
| Production build | passed | passed, no warnings |
| Unit tests | 183 of 183 | 236 of 236 |
| Browser tests, Chrome | 108 of 109 | 121 of 121, twice in a row |

Your brief named 172 unit and 102 browser tests. The numbers in "Before" are higher because the 3D upgrade had already added some.

| Part | What the new tests compare |
|---|---|
| FFT and spectrum | The definition of the transform calculated directly, energy, sines at known frequencies and amplitudes, several sines, resting level and drift, white noise, leakage, too few samples, impossible rates, holes |
| Band power | Limits between ranges, sum of the ranges, shares, a dead signal, ranges above half the sample rate |
| Filters | −3 dB at every cutoff, slope, notch, start-up, stability over ten minutes, independence from the packet size, received samples unchanged |
| History and rate | Limited memory, missing, repeated and unusable samples, measured rate with uneven packets |
| Screens | Inputs, reading a value, zoom, time window, pause and windows, filters, missing samples, spectrum of a known tone, Beta Candle, full screen, reduced motion, unplugging, recording while the picture is stopped |

In the browser, a sine of 20 Hz and 300 counts sent by the artificial board was read as 20.02 Hz and 299.4 counts.

**Failures on the way**

- Real faults in the new parts, now corrected: a table too wide with very large text; an error message when the browser refuses 3D; a stopped picture that still said "Device connected" after unplugging.
- A real fault in Read, older than this work: when a new sentence began while someone was pressing **Stop**, the page moved and the press was lost. The page now waits until the button is released. A new test covers it.
- Faults in the tests: five older tests and some of the new ones acted or looked too late on a busy computer, or expected a fixed number although the artificial board had become slower. They now wait for the right moment, use slower steps, or calculate the number from the shown rate. No test was removed or made less strict.
- Before the two complete runs, the full suite failed in one to three tests per run in most attempts, with changing names. Part of this was overload: four browsers with five pages each. The final runs used three.
- Browser tests depend on real time. On a very busy computer one can still fail. Run it again and note its name if that happens.

## 10. Performance

Production build, development laptop with an AMD Radeon 780M, 1440×900, an artificial board with 6 inputs at 500 samples a second:

| Screen | Pictures per second | Main thread busy | Longest blocks |
|---|---|---|---|
| Signal Visualizer, 6 inputs, 10 seconds, raw and filtered | 60 | 31 % | none over 50 ms |
| The same, processor four times slower | 59 | 66 % | none over 50 ms |
| FFT Visualizer | 60 | 24 % | none over 50 ms |
| The same, processor four times slower | 60 | 69 % | none over 50 ms |

- One calculation of the spectrum with bands and peak takes 0.2 ms at the standard size, and 1.4 ms at the largest. It runs ten times a second, so a separate worker is not needed.
- Samples are taken in when they arrive, independently of drawing. On a slow computer there are fewer pictures, never fewer samples. The signal check shows samples and pictures per second as two different numbers.
- Panels out of sight are not drawn. With reduced motion there are two pictures a second.
- The new screens add 62 kB of code, 25 kB compressed. It is loaded when a screen is opened.
- Memory with an artificial board, measured for 80 seconds after cleaning up: 7.7 to 8.9 MB on the Signal Visualizer, 7.8 to 9.1 MB on the FFT Visualizer. The version before the 3D upgrade rose in the same steps, from 5.0 to 5.8 MB. Longer sessions were not measured.
- The measuring script stopped responding twice. This did not happen again in 15 further page runs with every step logged, nor in any browser test. The cause is not known.

## 11. Limits and open points

| Point | Consequence |
|---|---|
| Not used with a real NPG Lite since the change | First step: [the real test](hardware/REAL_NPG_LITE_USB_VALIDATION.md#9-doing-the-real-test) by USB, without electrodes |
| Recordings hold two inputs, not all | Recording all inputs needs a new recording format. This needs your decision |
| Looking back is limited to 60 seconds | Older samples are only in recordings |
| After a source change, looking back starts anew | Pause first if you want to keep a picture |
| Counts instead of microvolts | Needs a measurement with a known signal and the amplification of your board |
| Not tested | Screen readers, real phones, browsers other than Chrome |

## 12. Open source and licences

No package was added for these screens.

| Project | Licence | Decision |
|---|---|---|
| Chords Web | **None stated** (checked at commit 8646211) | Behaviour and settings studied. No code, text or picture copied |
| webgl-plot | MIT | Not needed: six inputs over 10 seconds are drawn fast enough without WebGL |
| Recharts | MIT | Not suitable: one page element per point is too slow for 500 samples a second |
| React Three Fiber | MIT | Not needed. The 3D pictures use Three.js directly |

The address `steve-mcl/WebGL-Plot` in the brief does not exist. The project is `danchitnis/webgl-plot`.

## 13. Files

| New | Content |
|---|---|
| `src/dsp/fft.ts`, `spectrum.ts` | FFT, Welch spectrum, amplitude, band power, peak |
| `src/dsp/displayFilter.ts` | Filters of the picture |
| `src/dsp/signalHistory.ts` | Last 60 seconds of every input, measured rate |
| `src/dsp/channelCheck.ts` | Statistics and findings |
| `src/dsp/signalView.ts` | Pause, windows, zoom, chosen inputs |
| `src/dsp/dsp.test.ts`, `signalView.test.ts` | 53 tests |
| `src/components/SignalVisualizerView.tsx`, `FftView.tsx` | The two screens |
| `src/components/visualizer/` | Waveform, spectrum, bands, candle, controls, filter panel, signal check |

| Changed | How |
|---|---|
| `src/engine/engine.ts`, `src/engine/types.ts`, `src/device/useNpgLite.ts` | Copies of all inputs and arrival times go to the new history |
| `src/App.tsx`, `src/types.ts`, `src/components/Sidebar.tsx`, `src/components/SignalMonitorView.tsx` | Navigation |
| `src/index.css` | Colours for six inputs, styles of the new parts, a limit for the gliding mark |
| `src/three/Stage3d.ts` | No error message when the browser refuses 3D |
| `scripts/e2e.ts` | 12 new browser tests; steadier timing in five others |
| `src/motion.ts`, `src/components/ReadModeView.tsx` | The page does not move by itself while something is pressed |
| `scripts/browser.ts` | Waits for the next picture after a change of size |

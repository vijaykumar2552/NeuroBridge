# Algorithm comparison

## Candidates

| Method | Purpose | Input → output | Needs | Assumptions | Main limits | Decision |
|---|---|---|---|---|---|---|
| Fixed calibrated limits with segments (NeuroBridge) | Commands from eye movements | live H and V → left, right, blink, double blink, or uncertain | about 60 Hz or more; short calibration | Calibration fits the current electrodes | Misses movements that became much smaller; weaker with strong drift | **Used** |
| Running mean + 2 SD (Chords-Python `eog.py`) | Blink detection | one channel → peaks | 2 s warm-up, 5 s window | Quiet signal most of the time | One sweep can count several times; a clean signal lowers the limit | Benchmark comparison only |
| Mean + 1.5 SD, 100 to 400 ms gap (Chords-Python) | Double and triple blinks | one channel → count | as above | as above | as above | Not used |
| EOGERT (Toivanen et al. 2015) | Fixations, saccades, blinks with probabilities | H and V → event probabilities | 60 s of training per person | Mixture model of the change rate | No ready streaming code for browsers; no data to check it with | Research candidate |
| NeuroKit2 blink finders | Offline blink peaks | whole recording → peaks | complete recording | Blinks only | Not live, no left or right | Not used |
| Blink-Data-Analysis features | Blink duration and speed | segmented blinks → features | clean segments | its own recordings | Offline | Width idea used as a guard |
| Oculy fixed values, CNNs | Movement classes | raw converter values | its hardware, training data | same hardware | No licence, not transferable | Rejected |
| Dwell (Iris) | Selection by looking | gaze position | eye tracker or camera | Position is known | EOG here gives direction only | Rejected |

## What NeuroBridge uses

### Filter
RBJ notch at 50 or 60 Hz (Q 6), then a second-order 20 Hz low-pass. Causal, constant work per sample. If a frequency is above the usable range for the sample rate, the stage is skipped. NeuroKit2's EOG filters have upper limits from 7.5 to 20 Hz; the higher end keeps blinks sharp enough to separate two of them. There is no high-pass, because it would bend a held sideways look back to zero.

### Resting level
Median of the time from 600 to 120 ms ago, without samples that belong to movements. A starting movement therefore does not pull it along. Calibration measures each movement from the resting level of its own step. The limits are distances from the resting level, so they still fit when that level moves.

### Segments
A movement opens at half its limit for three samples. It closes after 100 ms of quiet (below 35 % of the limit), or when the signal has settled at a new level. More than 2.4 s is not a movement. A single blink waits 600 ms + 60 ms for a possible second one. A straight-line trend is removed before classification.

### Classification and guards
Confidence = 45 % distance above the limit + 30 % distance above noise + 25 % single-channel purity. Refused as uncertain: left and right together, vertical swing in both directions, more than two peaks, unusual blink width or gap (in a double blink the shorter blink counts), values near the limit, too much noise.

### Check of a calibration
It is refused, with the reason, unless:

- every movement reaches at least 5 times the noise;
- left, right and blink point the expected way;
- the blink steps hold complete blinks;
- the rating is better than "Too noisy".

The factor 5 is an engineering choice. In 2,400 simulated steps without a movement, plain noise reached at most 4.73 times its own level. A slowly wandering signal exceeded 5 in 8 % of single steps, but in none of 900 whole calibrations did all four steps look like the right movements.

### Command gate
Also refuses: recordings, disconnected, a device connected by USB, eye control off, live without live calibration, a refused calibration, a movement that arrived more than 1 s late, poor quality, fair quality with confidence below 0.7, and a movement within 300 ms (adjustable) of the previous command.

### Quality limits
Fractions of the smallest movement limit, for example noise 0.1 (fair) and 0.2 (poor). They are engineering choices checked on synthetic signals.

Tests: `src/engine/engine.test.ts`, `src/engine/deviceSafety.test.ts`, `src/utils/gestureCalibration.test.ts`. Results: [ALGORITHM_BENCHMARKS](ALGORITHM_BENCHMARKS.md).

## Tried and dropped

A stricter pause after every refused movement was meant to reduce false commands. In tuning runs with drift, correct commands fell from 82 % to 78 %. With artifacts they fell from 80 % to 54 %. False commands barely changed, so it was removed.

## Machine learning

Not used. There are no recordings of people, so a model could only learn our own simulator. A useful study would need consenting participants, several sessions per person with electrodes placed anew, labelled intended and natural movements, tests on people who were not in the training data, and the present method as the baseline to beat. The main measure should be false commands per hour, since most of the time a person is not giving commands.

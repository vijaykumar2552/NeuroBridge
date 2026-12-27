# Algorithm benchmarks

**All numbers come from generated signals. No person and no device was involved. They show how the software compares with itself and with one other method, not how well it would work for a user.**

Run `npm run bench`. It repeats the same seeds (7001 to 7005, not used while tuning), takes a few seconds, and writes [benchmark-results.json](benchmark-results.json). Each row contains 120 intended movements. Last run: 2026-12-26, after fixes to calibration and double-blink checks.

- **Correct:** the right command.
- **Wrong:** another command than intended.
- **Missed:** no command.
- **False:** a command when none was intended.

## NeuroBridge and an adaptive limit

The second method is our own version of the idea in Chords-Python, extended to four commands. It is not a test of that project.

| Signal | Method | Correct | Wrong | Missed | False | Typical / slow delay after the movement |
|---|---|---|---|---|---|---|
| Stable | NeuroBridge | 120 (100 %) | 0 | 0 | 0 | 88 / 456 ms |
| Stable | Adaptive | 101 (84.2 %) | 11 | 8 | 28 | reacts during the movement |
| Strong drift | NeuroBridge | 92 (76.7 %) | 7 | 21 | 0 | 200 / 522 ms |
| Strong drift | Adaptive | 102 (85.0 %) | 7 | 11 | 24 | reacts during the movement |
| Artifacts | NeuroBridge | 96 (80.0 %) | 0 | 24 | 0 | 407 / 1328 ms |
| Artifacts | Adaptive | 100 (83.3 %) | 8 | 12 | 74 | reacts during the movement |

The adaptive method finds more movements in difficult signals and is faster. It also gives many commands nobody intended, and those are the costlier mistake when a command can speak for someone. "Slow" is the 95th percentile.

100 % in the stable row means the simulator's clean signal is easy, nothing more.

## Unintended movements mixed in

| Signal | Added | Correct | Wrong | False commands | Minutes |
|---|---|---|---|---|---|
| Stable | natural blinks | 120 | 0 | 2 | 10.3 |
| Stable | looks up and down | 120 | 0 | 0 | 11.1 |
| Stable | head movement | 118 | 0 | 1 | 12.2 |
| Stable | muscle noise | 120 | 0 | 0 | 12.0 |
| Drift | natural blinks | 93 | 6 | 12 | 10.3 |
| Drift | looks up and down | 94 | 2 | 0 | 11.1 |
| Drift | head movement | 93 | 3 | 5 | 12.2 |
| Drift | muscle noise | 94 | 8 | 0 | 12.0 |
| Artifacts | natural blinks | 82 | 1 | 9 | 10.3 |
| Artifacts | looks up and down | 93 | 0 | 0 | 11.1 |
| Artifacts | head movement | 93 | 0 | 2 | 12.2 |
| Artifacts | muscle noise | 97 | 0 | 0 | 12.0 |

Natural blinks remain the weak point: about one false command per minute with strong drift. This is why WRITE and HELP ask for confirmation before speaking or clearing.

## Movements of a different size than calibrated

| Size | Correct | Missed | Wrong or false |
|---|---|---|---|
| 60 % | 22 | 98 | 0 |
| 80 % | 120 | 0 | 0 |
| 120 % | 120 | 0 | 0 |
| 150 % | 120 | 0 | 0 |

If the signal shrinks to 60 %, most movements are missed and none is misread. Calibrating again is the remedy.

## Cost and scanning

- 13.7 µs per sample on the test computer (Node 24), about 0.3 % of one core at 250 samples per second. This depends on how busy the computer is: an earlier run gave 6.6 µs. Code from before and after the seven fixes, measured in turn, took the same time.
- Average scanning steps per letter: QWERTY 4.90, A to Z 4.96, Fast scan 2.70.

## Regression guard

A unit test runs a smaller set and fails if results leave agreed limits. It protects against changes for the worse; it proves nothing about people.

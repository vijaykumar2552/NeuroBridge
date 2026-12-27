# Research evidence register

Evidence levels: **1** manufacturer documentation, **2** official source code, **3** peer-reviewed research, **4** reproducible technical result, **5** community example, **A** assumption.

| Claim used in NeuroBridge | Source | Level | Verified by us | Limits |
|---|---|---|---|---|
| NPG Lite uses an ESP32-C6, 3 or 6 channels | Upside Down Labs documentation and firmware | 1, 2 | read | not on a device |
| USB 230400 baud, `WHORU`, `START`, `STOP`, frame `C7 7C … 01` | Chords-Arduino-Firmware `8562ae8`, Chords-Python `c2b8b03` | 2 | parser tests with artificial bytes | not on a device |
| Bluetooth identifiers and 10 samples per message | same firmware | 2 | artificial device in a browser test | not on a device |
| 500 samples per second | firmware constant | 2 | app displays the measured rate | real clock error unknown |
| Amplifier gain | not found | none | no | values stay in counts, never µV |
| Electrodes off during USB programming or charging, battery for use on a body | Chords-Web `BAND-PROTOCOL.md`, repository of the manufacturer | 1 | read | |
| Sideways looks and blinks are visible in EOG, and events can be modelled statistically | Toivanen, Pettersson, Lukander 2015, *Journal of Eye Movement Research* 8(2):1; EOGERT source | 3 | read the code | not reproduced |
| Useful EOG content lies below about 20 Hz | filter variants in NeuroKit2 `eog_clean` | 2 | filter tests on tones | variants disagree with each other |
| Blink 30 to 500 ms, saccade 10 to 200 ms | limits in EOGERT source | 2 | no | our limits come from calibration |
| Recognition results | [ALGORITHM_BENCHMARKS](ALGORITHM_BENCHMARKS.md) | 4 | repeated runs | **synthetic only** |
| Simulator shapes, sizes, drift and noise | engineering choice | A | no | may differ from real signals |
| Quality limits, confidence weights, 0.7 minimum | engineering choice | A | synthetic only | need tuning with real data |
| Word suggestions | small built-in word list plus local learning | A | unit tests | English only |

## Open questions

1. How do real NPG Lite signals differ from the simulator in size, drift and noise?
2. How many false commands per hour occur during rest, conversation and reading aloud?
3. How long does a calibration stay valid, and how often must electrodes be placed again?
4. Which scanning speed suits people who would use this, and how tiring is it?
5. Is a double blink comfortable and reliable enough as the confirmation?

No claim of clinical benefit, medical use or diagnosis is made or supported.

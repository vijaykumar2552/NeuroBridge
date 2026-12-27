# Reuse decisions

**Result: no upstream source file was copied or adapted into NeuroBridge.** The only third-party files added are two font families. Everything else below is a fact, a published method, or an interaction principle, implemented from scratch.

| What | Learned from | How it is used here | File |
|---|---|---|---|
| NPG Lite stream format | Official firmware (GPL-3.0) and Chords-Python (MIT) | Facts only: baud rate, commands, frame bytes, identifiers. New parser with resynchronisation and loss counting | `src/device/npgLiteProtocol.ts` |
| Hardware safety wording | Chords-Web and NPG-Lite-Firmware documents | Paraphrased in the app, quoted with source in the hardware documents | `src/components/DeviceView.tsx` |
| Threshold from running mean and spread | Chords-Python `eog.py` | Written again only as a **comparison method** in the benchmark. Not used in the app because it made far more false commands | `scripts/bench.ts` |
| Blink width at half height | Blink-Data-Analysis; standard feature | Own interpolation; one of the guards against odd shapes | `src/engine/streamingRecognizer.ts` |
| Pass bands for EOG | NeuroKit2 `eog_clean` variants | Checked our 20 Hz limit against them | [ALGORITHM_COMPARISON](../research/ALGORITHM_COMPARISON.md) |
| Longer first step, limited repeats while scanning | AsTeRICS AAC options (AGPL-3.0) | Principle only; own scanner | `src/utils/communications.ts` |
| Suggestions and undo reachable by the same input | OptiKey, AsTeRICS AAC | Principle only | `src/components/WriteModeView.tsx` |
| Source, processing and output kept apart | AsTeRICS | Principle only | `src/engine/` |

## Not used, and why

- **NeuroKit2, EOGERT, Blink-Data-Analysis as dependencies:** Python or MATLAB, and made for complete recordings.
- **Oculy, Chords-Web code:** no licence in the revision read, so not cleared for reuse.
- **OptiKey, AsTeRICS AAC, both firmware projects:** GPL or AGPL. Copying would put those terms on NeuroBridge.
- **Iris dwell selection:** legally fine, technically wrong here. Dwell needs to know where someone looks. Two-channel EOG as used here tells which way the eyes jumped.
- **OpenBCI, AsTeRICS code:** other hardware, and a framework much larger than the need.

## Adding third-party code later

Before copying a file: read its licence, note repository, revision, original path and changes in
[OPEN_SOURCE_ATTRIBUTIONS](OPEN_SOURCE_ATTRIBUTIONS.md), keep its copyright header, add a test, and update
[THIRD_PARTY_LICENSE_REGISTER](THIRD_PARTY_LICENSE_REGISTER.md).

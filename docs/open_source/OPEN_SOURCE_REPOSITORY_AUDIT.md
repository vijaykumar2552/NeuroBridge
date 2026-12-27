# Open-source repository audit

Read on 2026-12-23. Every fact below applies to the exact revision named. "Depth" says how much was really read:
**code** = the relevant source files and licence, **overview** = licence, README and file tree only.

## Comparison matrix

| Project | Purpose | License | Relevant modules | Technical maturity | Compatibility | Potential reuse | Integration difficulty | Decision | Reason |
|---|---|---|---|---|---|---|---|---|---|
| Chords-Python | Acquisition and biosignal apps for Upside Down Labs boards | MIT | USB/BLE readers, `eog.py`, blink detectors | Active product, 1 test file | High (same hardware) | Protocol facts, detection idea | Low for facts, high for code (Python, Qt, LSL) | Facts used; idea re-tested, no code copied | Python desktop code cannot run in a browser |
| Chords-Web | Browser acquisition for the same boards | **None found** | Web Serial / Bluetooth, band protocol notes | Active, 23 test files | High | None | n/a | Facts and safety wording only | No licence means no permission to copy |
| Chords-Arduino-Firmware | Firmware that defines the stream format | GPL-3.0 | `NPG-LITE-Serial.ino`, `NPG-LITE-BLE.ino` | Active, no tests | Defines the protocol | Protocol facts | n/a | Facts only | GPL code must not enter this code base |
| NPG-Lite-Firmware | On-board demos including blink control | GPL-3.0 | Blink-control sketches | Active, no tests | Same board | Timing facts | n/a | Facts only | GPL; runs on the board, not in the browser |
| NeuroKit2 | Biosignal toolbox | MIT | `eog_clean`, `eog_findpeaks`, tests | Mature, CI, 29 test files | Low at run time (Python, offline) | Filter ranges, test approach | High | Not integrated; used as reference | Offline and blink-only; needs a whole recording |
| EOGERT | Probabilistic EOG event detection | MIT | 3 MATLAB files | Research code, last commit 2016, no tests | Low | Algorithm idea | Medium | Not integrated | Needs 60 s of training and per-person data we do not have |
| Blink-Data-Analysis | Offline blink features | MIT | Width and velocity features | Research notebooks | Medium | Width-at-half-height feature | Low | Idea used, own implementation | The feature is standard; the code is offline Python |
| Oculy | EOG acquisition and CNN classification | **None found** | Filters, thresholds, CNNs | Student research | Low | None | n/a | Rejected | No licence; thresholds tied to its own hardware |
| OptiKey | Eye-tracker keyboard for Windows | GPL-3.0 | Keyboard, prediction, dwell | Mature, 34 unit-test files | Low (C#, WPF) | Interaction principles | n/a | Principles only | GPL; expects a gaze position, EOG gives direction only |
| AsTeRICS AAC | Web AAC grids | AGPL-3.0 | Scanning options | Mature, active | Medium | Interaction principles | n/a | Principles only | AGPL would bind the whole application |
| AsTeRICS | Plugin framework for assistive devices | MIT, or GPL-3.0 with exception, per component | Sensor/processor/actuator split | Mature | Low (Java, native) | Architecture principle | High | Principle only | A plugin framework would be far larger than this app |
| Iris AAC | Webcam gaze AAC in the browser | MIT | Dwell hook, phrase bar | Young, no tests | High (React, TypeScript) | Dwell selection | Low | Not integrated | Dwell needs a gaze position; NeuroBridge has none |
| OpenBCI GUI | Biosignal acquisition and display | MIT | Signal quality display, playback | Mature | Low (Processing/Java) | Display ideas | High | Principle only | Its hardware protocol does not apply to NPG Lite |

## Details

| Project | URL | Revision, date | Files | Main languages | Main dependencies | Builds with | Supported systems | Hardware assumptions | Data format | Depth |
|---|---|---|---|---|---|---|---|---|---|---|
| Chords-Python | https://github.com/upsidedownlabs/Chords-Python | `c2b8b03729d21102a5d8fe37879aa0601b398f2f`, 2026-10-15 | 45 | Python | numpy, scipy, pylsl, pyserial, bleak, PyQt5, Flask, neurokit2 | Poetry | Python 3.10 to 3.13 desktop | Upside Down Labs boards | LSL stream, CSV | code |
| Chords-Web | https://github.com/upsidedownlabs/Chords-Web | `86462111e6f24c29d73d099697dab4c9ca54525a`, 2026-12-22 | 158 | TypeScript | see its `package.json` | npm | Chromium browsers | same | Serial / BLE frames | code (facts) |
| Chords-Arduino-Firmware | https://github.com/upsidedownlabs/Chords-Arduino-Firmware | `8562ae85fb8057c4d0f3e3bfc32778bd777f835f`, 2026-10-09 | 14 | Arduino C++ | Arduino cores | Arduino | on the board | one sketch per board | binary frames | code (facts) |
| NPG-Lite-Firmware | https://github.com/upsidedownlabs/NPG-Lite-Firmware | `3579d8adf7c363757c579db9eb2e15d9046fd70a`, 2026-10-29 | 126 | Arduino C++ | Arduino cores | Arduino | on the board | NPG Lite | varies per sketch | code (facts) |
| NeuroKit2 | https://github.com/neuropsychology/NeuroKit | `011fb060c1e3b386c3f15800392a7522f5210d4b`, 2026-11-29 | 635 | Python | numpy, pandas, scipy, matplotlib, h5py and others | setup.py | any with Python | none | arrays, data frames | code (EOG part) |
| EOGERT | https://github.com/bwrc/eogert | `df96e7491c6caabb8dfbd6f062ccc5b1b9bf6f7b`, 2016-03-31 | 6 | MATLAB | none stated | MATLAB | any with MATLAB | horizontal and vertical EOG | arrays | code |
| Blink-Data-Analysis | https://github.com/chetana348/Blink-Data-Analysis | `9d45b0445b5f986ea1ca7209994cf93c2c09ee7c`, 2025-07-06 | 889 | Python, notebooks | scipy | none found | any with Python | its own recordings | arrays | code (feature part) |
| Oculy | https://github.com/callaunchpad/Oculy | `396ca792db4a81e61d0dc45681f820590d13a74b`, 2025-12-10 | 171 | Python, notebooks | see its `requirements.txt` | pip | any with Python | fixed raw converter values | CSV | code |
| OptiKey | https://github.com/OptiKey/OptiKey | `b0800b241784dc94746636cb533f2ed26478d2f3`, 2026-09-03 | 1343 | C# | .NET, WPF | Visual Studio solution | Windows | eye trackers | gaze points | overview |
| AsTeRICS AAC | https://github.com/asterics/AsTeRICS-AAC | `9010be72cc49b515119527473f1a70f7d59cdac2`, 2026-12-15 | 687 | JavaScript, Vue | see its `package.json` | npm | browsers | switches, mouse, eye trackers via system | own JSON | code (scanning part) |
| AsTeRICS | https://github.com/asterics/AsTeRICS | `c846951a9f3ee5f084f1221b810b5a1329346f64`, 2025-11-24 | 7345 | Java, C#, C++ | many, per plugin | Ant / Visual Studio | Windows, Linux, macOS | many sensors | plugin ports | overview |
| Iris AAC | https://github.com/AventureStudio/iris | `d418d917f85c1072cea62ba3475135532015b59d`, 2026-06-23 | 81 | TypeScript, React | `@mediapipe/tasks-vision`, react | Vite | browsers | webcam | gaze points | code (interaction part) |
| OpenBCI GUI | https://github.com/OpenBCI/OpenBCI_GUI | `e23869e7b5cc621e733d8fa0d81f05d477264306`, 2025-03-31 | 2114 | Processing, Java | see repository | Processing | Windows, Linux, macOS | OpenBCI boards | BrainFlow / CSV | overview |

`github.com/OpenBCI` is an organisation; the GUI was the repository chosen from it.

**Security.** No downloaded code was run or installed, and none is part of the build. No separate vulnerability audit of these projects was made, because nothing from them is shipped.

## Found by search, not inspected

These came up while looking for further projects. They were not read in depth, and nothing was taken from them:
abbrash/Eye-Movement-Analysis-Algorithm-Using-EOG, Omar-Elhakim/EOG-Classification, AlexLamson/JINS-blink and
kindvoice-aac, ocula and bol-sakhi (listed as MIT); NeuroSync-AAC and Neuroblink (no licence shown);
intelsath/eyeboard_code (listed as GPL-3.0).

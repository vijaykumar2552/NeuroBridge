# Seven open-source projects, and what the new interface takes from them

| | |
|---|---|
| Date | 2027-01-01 |
| Method | The public repositories were cloned and their code was read. None of the programs was started, and none was tested with people |
| Code taken over | **None.** No pictures, texts or data either |
| Leads to | [Report on the new interface](../UI_NEXT_GENERATION_REPORT.md) |

Chords, the program of the board's maker, was read before. Its features are compared in [a document of its own](CHORDS_TECHNICAL_RESEARCH.md).

## 1. Versions and licences

| Project | Commit read | Licence | May code be copied into NeuroBridge? |
|---|---|---|---|
| [OpenBCI GUI](https://github.com/OpenBCI/OpenBCI_GUI) | `e23869e`, 2025-03-31 | MIT | Yes, with its notice. It is Processing and Java, so nothing fits |
| [BrainFlow](https://github.com/brainflow-dev/brainflow) | `b8f09a4`, 2026-12-30 | MIT | Yes, with its notice. Not needed |
| [OptiKey](https://github.com/OptiKey/OptiKey) | `b0800b2`, 2026-09-03 | GPL-3.0 | No, it would place its conditions on NeuroBridge |
| [Iris AAC](https://github.com/AventureStudio/iris) | `d418d91`, 2026-06-23 | MIT; its ARASAAC pictograms are CC BY-NC-SA | Code yes, pictograms no |
| [EyeLS](https://github.com/s0hamjain/EyeLS) | `61d0620`, 2026-05-11 | **No licence file** | No. All rights are reserved |
| [Oculy](https://github.com/callaunchpad/Oculy) | `396ca79`, 2025-12-10 | **No licence file** | No. It also holds recordings of people, which were not used |
| [py-openbci](https://github.com/neural-bit/py-openbci) | `dc3fc46`, 2026-06-18 | **No licence file** | No |

## 2. What each one does

| Project | Does well | Shows signals by | Helps people with little movement by | Limits |
|---|---|---|---|---|
| OpenBCI GUI | One window of parts that can be exchanged: waveforms, spectrum, markers, packet loss, playback | One lane per channel with its value and a note when it nears the converter limit (75 and 90 %) | Nothing special; made for researchers | Desktop program. Its own comment calls rescaling the axis a bottleneck |
| BrainFlow | Says exactly why data is bad: clipped, flat, not a number. Never joins data across rejected samples | Examples only, no interface of its own | – | A library, no product |
| OptiKey | Large keys chosen by looking at them. Many ways to trigger, separate times for each key, a look that was interrupted can go on | – | The widest choice of access methods of the seven | Windows only. Needs an eye tracker that knows where someone looks |
| Iris AAC | Groups, then large tiles; one tile is one whole sentence. A ring shows how long to look | – | Few steps to a sentence | Speaks at once, without asking. Its SOS tile only says a sentence aloud |
| EyeLS | Ring and bar show the progress of a choice | Camera picture | Keyboard by eye, with statistics | Four frameworks mixed in one project |
| Oculy | Uses EOG, as NeuroBridge does | Notebook pictures only | – | No live program; part of the data is made up |
| py-openbci | Small and readable: eight channels, a break where data is missing | A sweep with simple filters | – | A viewer only. Saves in one MATLAB format |

## 3. What NeuroBridge does with it

**Adopt**: right as it is. **Adapt**: the idea is right, the details differ. **Reject**: would be wrong here. All mean the idea, never the code.

| Idea | From | Class | In NeuroBridge |
|---|---|---|---|
| Groups, then sentences on large tiles | Iris | **Adapt** | The phrase board in Read. By eye it asks before it speaks |
| A tile for emergencies | Iris | **Reject** | NeuroBridge cannot call anybody, so nothing may look as if it did |
| Choosing by looking at a place | OptiKey, EyeLS, Iris | **Reject** | EOG at the board tells left, right and blinks, not where somebody looks. A highlight moves instead |
| Several ways to do the same | OptiKey | **Adapt** | Looking and blinking, one movement alone with the moving highlight, keyboard, mouse and touch |
| Time limits that fit the person | OptiKey | **Adopt** | Existed: speed, pauses, rounds and limits from the person's own calibration |
| Markers beside the signal | OpenBCI GUI | **Adapt** | "Mark this moment" stands in the picture and in the recording |
| Warning when packets are lost | OpenBCI GUI | **Adapt** | Missing samples are counted and shown in the picture at their place |
| A note before the converter limit | OpenBCI GUI | **Adapt** | Only when the limits are known. Otherwise it says "limits not known" |
| Named reasons for bad data | BrainFlow | **Adopt** | "What was found" in the quality report. There is no overall mark |
| No line and no calculation across a hole | BrainFlow, py-openbci | **Adopt** | Existed |
| Playback with a position bar | OpenBCI GUI | **Adopt** | Existed |
| Windows that can be arranged freely | OpenBCI GUI | **Reject** | More to operate, and nothing gained with two channels |
| A network that recognises movements | Oculy | **Reject** | Without labelled recordings nobody could say how good it is |
| Electrode resistance | OpenBCI GUI | **Reject** | This board does not measure it |

## 4. Where Chords ends

"CHORD" in the request is taken to be Chords by Upside Down Labs, the only program of that name in this project's documents. In the code that was read, Chords shows and records signals. It does not recognise eye movements. These are the points where NeuroBridge goes further:

| Chords | NeuroBridge |
|---|---|
| Waveforms | Waveforms, recognised movements, confidence and quality on **one** time axis |
| A jump of the counter is a line in the browser console | Counted, shown as a hole at its place, and part of the quality report |
| Recorded rows are the filtered ones unless raw is chosen | Received values always, with origin, rate, unit and filters |
| No statement about a movement | For each movement: the signal it was judged on, the limits, the parts of its confidence, and why it was used or not |
| No comparison of sessions | Two sessions side by side, second by second |

Chords is the better choice for ECG, EMG and EEG, and its maker has tested it with real boards and people. NeuroBridge has not been.

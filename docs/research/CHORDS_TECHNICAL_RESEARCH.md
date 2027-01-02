# How the Chords programs handle a signal, and what NeuroBridge takes from them

| | |
|---|---|
| Date | 2027-01-01 |
| Method | The public repositories were cloned and read. The CSV Plotter was also run with the same file as NeuroBridge |
| Code taken over | **None.** Only facts and ideas were used; everything in NeuroBridge was written anew |
| Leads to | [Design](../architecture/EOG_SIGNAL_PIPELINE_DESIGN.md), [decisions](../decisions/EOG_GRAPH_TECHNICAL_DECISIONS.md), [report](../validation/EOG_GRAPH_ACCURACY_REPORT.md) |

## 1. Versions and licences

| Project | Commit read | Licence | May code be copied into NeuroBridge? |
|---|---|---|---|
| [Chords-Web](https://github.com/upsidedownlabs/Chords-Web) 2.7.2a | `8646211`, 2026-12-22 | **No licence file, none named in `package.json`** | No. Without a licence all rights are reserved |
| [Chords-Python](https://github.com/upsidedownlabs/Chords-Python) | `e8999f6`, 2026-12-31 | MIT | Yes, with its notice. Not needed |
| [Chords-Arduino-Firmware](https://github.com/upsidedownlabs/Chords-Arduino-Firmware) | `8562ae8`, 2026-10-09 | GPL-3.0 | No, it would place its conditions on NeuroBridge |
| [Chords-CSV-Plotter](https://github.com/upsidedownlabs/Chords-CSV-Plotter) | `379727f`, 2026-09-22 | GPL-3.0 | No, same reason |
| [Chords-LSL-Visualizer](https://github.com/upsidedownlabs/Chords-LSL-Visualizer) | `852514f`, 2026-09-18 | GPL-3.0 | No, same reason |
| [Chords-LSL-Connector](https://github.com/upsidedownlabs/Chords-LSL-Connector) | `4be02f3`, 2026-09-18 | GPL-3.0 | No, same reason |
| [Chords-Protocol](https://github.com/upsidedownlabs/Chords-Protocol) | `3ea0328`, 2026-02-03 | GPL-3.0 | Contains one line of text and no protocol description |

The [manuals](https://docs.upsidedownlabs.tech/) for Chords and the NPG Lite describe how the programs are used. Statements below come from the source code, unless it says "measured".

## 2. What the board sends

From `NPG-LITE-Serial.ino`. NeuroBridge already used these facts.

- USB at 230400 baud. `WHORU` is answered with `NPG-LITE-3CH` or `NPG-LITE-6CH`; `START` and `STOP` control the stream.
- A packet is `C7 7C`, a counter of one byte, two bytes for each channel with the high byte first, and `01`. There is **no checksum**.
- 500 samples per second is a constant in the firmware. The board does not report it.
- One flag says "a sample is ready". If the board is late, it skips a sample **without moving its counter**. A counter without jumps is therefore no proof of complete data.
- Values can reach 5161 by USB because the chip's correction stretches the 12-bit range. By Bluetooth they end at 4095.
- There is no factor from counts to microvolts.

## 3. Feature by feature

**Adopt**: right as it is. **Adapt**: the idea is right, the details differ. **Reference**: useful to know. **Reject**: would make the picture less faithful. "Adopt" and "adapt" mean the idea, never the code.

| Feature | In Chords | Class | In NeuroBridge |
|---|---|---|---|
| Finding packets | Shifts by one byte until start and end bytes fit; keeps an unfinished packet | **Adopt** | Was already the same. Also refuses impossible values and counts unreadable parts |
| Jump of the counter | Web: a line in the browser console. Python: counted by Bluetooth; by USB a variable that is never set | **Adapt** | Missing samples, jumps, repeated, late and damaged packets counted apart and shown |
| Losses of whole counter turns | Not treated | **Adapt** | Only called "possible", because nobody can know |
| Gap in the picture | Web: a break in the line | **Adopt** | Break, coloured strip and a number when the number is known |
| Channel choice | Switch for each channel | **Adopt** | Each input, all or none; names and colours stay with the input |
| Sampling rate | Web: measures it and replaces the nominal rate | **Adapt** | Measured with its uncertainty. Replaces the nominal one only when it clearly contradicts it |
| Time axis | Web: a sweep by sample number. LSL: evenly spaced times made from the first time and the rate | **Adapt** | Time from the counter of the packet, so a hole keeps its width |
| Buffer | Web: fixed windows; a short queue smooths the drawing only, the recorder gets rows first | **Reference** | 60 seconds with every sample. The newest edge glides; no value is changed |
| Drawing | WebGL line | **Reference** | Canvas 2D. Dense parts keep first, lowest, highest and last value of every pixel column |
| Very dense files | CSV Plotter: lowest and highest of each part above 20,000 samples | **Adopt** | The same idea at every density, per pixel column |
| Time window, zoom | Web and Plotter | **Adopt** | 1 to 10 seconds, zoom, up to 60 seconds back |
| Pause | Web: picture stands, no pause while recording | **Adapt** | Pausing the picture never touches the recording |
| Looking back at windows | Web: earlier windows step by step | **Adopt** | Step back and forward, and "Save this window" |
| Vertical scale | Web: a zoom factor | **Adapt** | Automatic, fixed or own per lane, with numbers. What leaves the scale is marked |
| Filter choice | EOG 10, ECG 30, EEG 45 Hz low-pass, EMG 70 Hz high-pass, high-pass 0.1 Hz, notch 50 or 60 Hz | **Adapt** | Same choice for comparison, but the received signal is drawn together with the filtered one, and the delay is written beside them |
| Filter numbers | Web: rounded to 8 digits, fixed for 250, 500 and 1000. LSL: fixed tables | **Reject** | Calculated for the real rate at full precision |
| What is recorded | Web: the **filtered** rows, unless raw is chosen | **Reject** | Received values always; filtered ones beside them |
| Recording file | `Counter,Channel1,…` without rate or time | **Reject** as the format | Times, rate, unit, filter and origin are in the file. Such files can be **opened**, after asking for the rate |
| Table for other programs | The Plotter reads names in the first row | **Adopt** | "Table" and "Save this window" write one |
| Crash while recording | Web: marks unfinished recordings in the browser's storage | **Adopt** | Existed already |
| Frequency analysis | Web: one window size, band powers | **Reference** | Five window functions, choice of length, no analysis with holes or an unknown rate |
| Network stream (LSL) | Python and Visualizer | **Reject** for now | A browser cannot receive LSL. Nobody asked for it |
| Disconnect and reconnect | Web: stops, connects again on request | **Adopt** | A new connection starts a new signal |

## 4. Two traps when files are exchanged

Both were **measured** by running the CSV Plotter.

1. **An empty cell becomes the number 0** in the Plotter and is drawn as a real sample. The word `NaN` stays a gap. NeuroBridge writes `NaN`. Its own Processing Lab had the same fault; it is repaired.
2. **The Plotter knows no notes.** The normal NeuroBridge recording begins with lines such as `# unit=counts`, which the Plotter takes for a column name. The "Table" button writes a file without notes.

The Plotter also places rows by their number. A Chords file with 78 missing samples lasts 23.842 seconds there instead of 23.998. NeuroBridge uses the counter column and keeps the true length.

## 5. Filters for eye signals

The cutoffs of Chords were not taken as proof of anything. This is what the literature says:

| Statement | Source |
|---|---|
| There is no common filter. Six methods in one library use pass bands from 0.25–7.5 Hz to 1–20 Hz, some without a lower limit | [NeuroKit2, `eog_clean.py`](https://github.com/neuropsychology/NeuroKit/blob/master/neurokit2/eog/eog_clean.py), commit `56075c0` |
| The baseline drifts, and the method against it is "generally arbitrarily chosen". Of the methods that suit live use without disturbing the person, a high-pass is the most suitable | [Barbara and others, 2020](https://www.um.edu.mt/library/oar/handle/123456789/91639) (abstract) |
| A high-pass changes the shape of the signal and the size of saccades. Cutoffs are "often found to be less than 0.5 Hz" | [Eye Movement Feature-Guided Signal De-Drifting, 2025](https://arxiv.org/html/2509.07416v1) (preprint) |
| "Digital filtering distorts the saccade parameters" | [BioMedical Engineering OnLine 2013, 12:110](https://link.springer.com/article/10.1186/1475-925X-12-110) |
| Low-pass filters at 20 to 35 Hz are usual, but a low limit loses information | [Harmonic enhancement to optimize EOG, 2024](https://pmc.ncbi.nlm.nih.gov/articles/PMC11336459) |
| For the fast details of eye movements (video recordings, not EOG) about 100 Hz are needed | [Analysis of Heuristic and Digital Filters, 2022](https://arxiv.org/abs/2209.07657) (preprint) |

What follows:

- **No filter is "right".** The received signal is always there, and at the start it is drawn together with the filtered one.
- **A 10 Hz low-pass is for looking at slow shapes**, not for measuring the speed or height of fast movements. The program states its delay.
- **Recognition uses no high-pass**, because a held sideways look would slowly sink to zero. It follows the resting level instead.
- A filter that runs forwards and backwards has no delay, but needs the future. It cannot be used live, and is only in the Processing Lab.

None of this was tested with a person or with electrodes.

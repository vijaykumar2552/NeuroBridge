# NeuroBridge dataset suitability matrix

| | |
|---|---|
| Status | Research result, for approval by the project lead |
| Research date | 2026-12-31 and 2027-01-01 |
| Authority | Which public EOG data exist, what is in them, and what they may be used for |

**No dataset is cleared for use yet.** The lead clears each one (D-026). None was recorded with the NPG Lite, none holds converter counts, and none has intended double blinks with labels.

"Opened" means: the files were downloaded and inspected for this review. They are not in the repository.

## 1. Matrix

| Dataset | People | Sessions | Channels | Rate | Unit | Labels | Licence | Fit | Recommended use | Limits |
|---|---|---|---|---|---|---|---|---|---|---|
| **D01a** Malta 1, opened | 6 healthy | 3 per person, borders not marked | H, V | 256 Hz | not stated | Instruction: out, back, blink; target angle | **BLOCKED — PERMISSION REQUIRED** | high | Left, right, blink across people | Targets in all directions; no rest class |
| **D01b** Malta 2, opened | 10 | not stated | 4 single | 256 Hz | not stated | as D01a | **BLOCKED — PERMISSION REQUIRED** | medium | More people | H and V must be calculated |
| **D01c** Malta 3, opened | 8 healthy | not stated | 4 single, head position | 256 Hz | not stated | as D01a | **BLOCKED — PERMISSION REQUIRED** | medium | Head movement | as D01b |
| **D01d** Malta 4 | – | – | single electrodes | – | – | Equal jumps in all directions | **BLOCKED — PERMISSION REQUIRED** | – | – | No working download found |
| **D02** Hide My Gaze, EOG, opened | 15 stated; 16 codes in the files | not stated | H, V, left, right; motion | 120 Hz | 12-bit values | **Order** of gestures in the file name, no times | "free to use for research and teaching purposes" | low | Gestures with open and closed eyes after marking by hand | No blinks; glasses; passing on and commercial use not granted |
| **D03** Leiden EOG-LNT, opened | 27 healthy | 1 | **V, H** | 250 Hz | not stated | Saccade, fixation, blink, by algorithm | Repository CC BY 4.0, Figshare field empty: **to be clarified** | medium | Refusing natural blinks and free looking | No directions; labels no independent evidence |
| **D04** UCR EOGHorizontalSignal, opened | 6, not marked | not marked | H | 1000 Hz at the source, 1250 values per example | not stated | 12 strokes, 29 to 31 examples each | CC BY 4.0 | low | Trying the tools | **People cannot be separated** |
| **D05** UCR EOGVerticalSignal, opened | same as D04 | as D04 | V | as D04 | not stated | as D04 | CC BY 4.0 | low | as D04 | as D04 |
| **D06** Mendeley w7hm97cts5 | 4 | see source | V | 1000 Hz | see source | Resting line, fixation | CC BY 4.0 | low | Drift and noise | Few people; not opened |
| **D07** J!NS MEME raw EOG | 16 | 2 weeks | glasses | see source | see source | Tiredness; **no gestures** | CC BY 4.0 | none | None for recognition | About 21 GB; not opened |
| **D08** PLOS ONE S2, opened | 3 | – | H, V | 1000 Hz | not stated | Written strokes, continuous | CC BY 4.0 | low | Robustness | Other movements |
| **D09** EyewritingNumber, opened | 18 healthy | 3 recordings | BDF | 2048 Hz | in the file | 10 digits | **BLOCKED — PERMISSION REQUIRED** | low | None | Data of people with ALS not public |

Sources: D01 <https://www.um.edu.mt/cbc/ourprojects/eyecon/eogdataset/>, D02 <https://ambientintelligence.aalto.fi/projects/hide_my_gaze/>, D03 <https://github.com/mobina-zibandehpoor/EOG-LNT-Spatial-Navigation-Dataset> and <https://doi.org/10.6084/m9.figshare.27156459>, D04 <https://zenodo.org/records/11190930>, D05 <https://zenodo.org/records/11190951>, D06 <https://data.mendeley.com/datasets/w7hm97cts5/2>, D07 <https://zenodo.org/records/7839052>, D08 <https://zenodo.org/records/4281189>, D09 <https://github.com/EyeWriting/EyewritingNumber>.

**D04, D05 and D08 come from the same six people and the same study [R13].** They are one source, not three. Never put one in training and another in the test.

## 2. Gestures

| Class | Labelled directly | Needs marking by hand | Without labels | Training | Evaluation |
|---|---|---|---|---|---|
| `left` | none | D01: from the sign of the horizontal target angle, only for mostly horizontal jumps. D02: letter `l` in the password | – | D01 after permission | D01 after permission |
| `right` | none | as `left`, letter `r` | – | as `left` | as `left` |
| `blink` | D01: blink on instruction (1 per trial) | D03: blinks without known intention | D06, D07 | D01 after permission | D01 after permission |
| `double_blink` | **none** | **none** | – | **Not supported.** Simulator only | **Not supported.** Needs own approved recordings |
| `no_event` | D03: natural blinks and saccades in free looking, from an algorithm | D01: pauses and oblique jumps | D06, D07 | D03 after clearing | Only after a person has checked a sample |

So a public test can answer "left, right or blink?" and "is free looking refused?". It **cannot** answer whether double blinks work, nor how the NPG Lite behaves.

## 3. What was found inside

### D01a, Malta 1

- Row 1 horizontal = electrode 3 minus electrode 4, row 2 vertical = above minus below the right eye. **The sign of left and right is not written in words.** A3 finds it by comparing with the target angle and writes it into `transforms`.
- 300 trials of 4 s per person: 1 s jump from the centre, 1 s back, 2 s for a blink. 900 stretches per person, confirmed in all six files. The code 30 appears once per person and is not explained.
- Targets lie at random places. Many jumps are oblique, so "left" and "right" have to be **derived** and marked with `labelSource: prompted`. The limit for "mostly horizontal" is fixed before the evaluation.
- The label is the time of the instruction, not of the movement. Measure the reaction first; do not use the label as start.
- Each trial follows the other without rest. The recogniser needs 2 s of rest at the start; cut and write down.
- The publisher filtered 0 to 30 Hz and 50 Hz. Head on a rest. Consent and ethics approval are stated.

### D02, Hide My Gaze

- 38 files with closed and 43 with open eyes, 742 to 1687 lines, 6 to 14 s each. Columns `EOG_L`, `EOG_R`, `EOG_H`, `EOG_V`, acceleration and rotation.
- The password, for example `l3ul`, is the order of the gestures. Times are missing. Version 1.0.0 called them labelled gestures; that was too much.
- The page says 15 participants; the files hold 16 codes, 00 to 15 (closed eyes: 00 and 05 missing; open eyes: 09 missing). Ask before splitting by person.
- Closed eyes are not the situation of NeuroBridge.

### D03, Leiden

- Channel 1 vertical, channel 2 horizontal: the order has to be exchanged.
- The **data** and the **article** have different licences: the article is CC BY-NC-ND 4.0, the repository says CC BY 4.0. Keep them apart.

### D04 and D05

- 362 examples for training and 362 for testing in each set; the classes are balanced. Who made which example is not recorded, so a good result may only mean that the same person is on both sides.

## 4. Steps before any use

1. A3 writes a `dataset-entry` with address, date, checksum and the exact words of the licence.
2. Where the matrix says BLOCKED, the lead asks the authors in writing. Contact for D01 is on its page. Questions: use in a student research project, publication of results, passing on of a trained model, unit, sign of the channels, meaning of code 30.
3. The lead sets `useCleared`. Until then nobody trains or reports results with the data.
4. A3 writes a reader. The original stays unchanged, and every step is in `transforms`.
5. A person checks at least 50 random marks per class and records how many were wrong.
6. Split by person, then training.

## 5. Not EOG

EEGEyeNet (<https://arxiv.org/abs/2111.05100>) and Consumer-grade EEG-based Eye Tracking (<https://arxiv.org/abs/2503.14322>) are EEG with a camera eye tracker. They are not EOG datasets and are not used.

# NeuroBridge research evidence register

| | |
|---|---|
| Status | Research result, for approval by the project lead |
| Research date | 2026-12-31 and 2027-01-01 |
| Authority | What outside sources say, how far they were read, and what follows for NeuroBridge |
| Replaces | NEUROBRIDGE_RESEARCH_REFERENCES of version 1.0.0. Old and new numbers: [correction register](../quality/NEUROBRIDGE_TECHNICAL_CORRECTION_REGISTER.md), section 5 |

**How to cite:** [R..] papers, [S..] standards and documentation, both here; [D..] datasets in the [dataset matrix](NEUROBRIDGE_DATASET_SUITABILITY_MATRIX.md); [OS..] projects in the [project review](NEUROBRIDGE_OPEN_SOURCE_PROJECT_REVIEW.md).

**Three warnings**

1. Numbers in papers belong to other people, electrodes, tasks and devices. **None is a target for NeuroBridge.**
2. Most studies measured healthy people. That is no evidence for people with paralysis.
3. "Abstract" in the line *Read* means that only the abstract or metadata was open. Before a design depends on such a source, somebody has to read the whole paper.

## 1. Overview

| ID | Title, year | Type | People | Decision | Used in |
|---|---|---|---|---|---|
| R01 | Real-Time "Eye-Writing" Recognition Using Electrooculogram, 2017 | Primary research | 20 participants | **Evaluate (future)** | Integration 20 |
| R02 | EOG-based eye movement detection and gaze estimation for an asynchronous virtual keyboard, 2019 | Primary research | 9 people (highlights of the paper) | **Adapt** | Integration 5, 7, 20 |
| R03 | A comparison of EOG baseline drift mitigation techniques, 2020 | Primary research | 6 healthy people (dataset D01) | **Adopt** | Integration 4, 5, 9 |
| R04 | Real-time continuous EOG-based gaze angle estimation with baseline drift compensation under non-stationary head conditions, 2024 | Primary research | 8 healthy people (dataset D01, part 3) | **Evaluate** | Dataset matrix, Integration 10 |
| R05 | Eye Movement Analysis for Activity Recognition Using Electrooculography, 2011 | Primary research | 8 people in an office | **Adopt (method)** | Integration 6, 10 |
| R06 | EOG-Based Eye-Writing Systems: 2013–2025 Review, 2026 | Review | Studies of twelve years | **Adapt** | Integration 7 |
| R07 | A Multimodal Asynchronous Human-Machine Interaction Method Based on Electrooculography and Speech Recognition for Wheelchair Control, 2024 | Primary research | 10 healthy people, virtual wheelchair | **Adapt** | Integration 19 |
| R08 | A Single-Channel EOG-Based Speller, 2017 | Primary research | 8 healthy people | **Adopt (measure)** | Integration 19, 20 |
| R09 | An EOG-Based Human-Machine Interface for Wheelchair Control, 2018 | Primary research | Healthy people and patients with spinal cord injury | **Evaluate** | Integration 19, 20 |
| R10 | Development of an electrooculogram-based eye-computer interface for communication of individuals with amyotrophic lateral sclerosis, 2017 | Primary research | 18 healthy people, **3 with ALS** | **Adopt (reporting)** | Master 1, Integration 10 |
| R11 | Auditory Electrooculogram-based Communication System for ALS Patients in Transition from Locked-in to Complete Locked-in State, 2020 | Primary research | **4 people with ALS** who could not use eye trackers | **Adapt** | Master 1, Integration 8, 20 |
| R12 | Comparison of eye tracking, electrooculography and an auditory brain-computer interface for binary communication: a case study with a participant in the locked-in state, 2015 | Primary research, case study | **1 person** in the locked-in state | **Adopt** | Master 1, 14; Integration 20 |
| R13 | Electrooculography-based continuous eye-writing recognition system for efficient assistive communication systems, 2018 | Primary research | 6 people | **Adapt** | Integration 7, 8 |
| R14 | A Human-Machine Interface Based on an EOG and a Gyroscope for Humanoid Robot Control and Its Application to Home Services, 2022 | Primary research | 16 healthy people | **Adapt** | Integration 20 |
| R15 | A Robust Gaze Estimation Approach via Exploring Relevant Electrooculogram Features and Optimal Electrodes Placements, 2024 | Primary research | 18 people | **Adapt** | Integration 6 |
| R16 | Algorithm for automatic analysis of electro-oculographic data, 2013 | Primary research | Number not in the abstract; 4854 saccades, 213 blinks | **Adopt (method)** | Integration 10 |
| R17 | Effectiveness and usability of Scanning Wizard software: a tool for enhancing switch scanning, 2017 online | Primary research | 10 people who scan with a switch, 10 practitioners; 5 finished all weeks | **Adapt** | Master 14 |
| R18 | Blink Rate Measured In Situ Decreases While Reading From Printed Text or Digital Devices, Regardless of Task Duration, Difficulty, or Viewing Distance, 2023 | Primary research | 24 students | **Adopt** | Integration 19, 20; D-034 |
| R19 | A Wearable Multimodal Assistive Interface for Virtual Cursor Control in Stroke Survivors with Upper-Limb Impairment, 2026 | Primary research | **30 people after a stroke** | **Adapt** | Integration 8, 19 |
| R20 | Electrooculograms for Human-Computer Interaction: A Review, 2019 | Review | – | **Adapt** | Integration 10 |
| R21 | EOG-Based Human–Computer Interface: 2000–2020 Review, 2022 | Review | – | **Adapt** | Integration 10 |
| R22 | Harmonic enhancement to optimize EOG based ocular activity decoding: A hybrid approach with harmonic source separation and EEMD, 2024 | Primary research | Not in the part read | **Adopt (method)** | Integration 10 |
| R23 | VergeIO: Depth-Aware Eye Interaction on Glasses, 2025 | Primary research, **preprint** | 20 people, 1520 examples | **Evaluate** | Integration 7 |
| R24 | Real-time continuous EOG-based gaze angle estimation with baseline drift compensation under stationary head conditions, 2023 | Primary research | 10 people (dataset D01, part 2) | **Evaluate (future)** | Integration 5 |

## 2. What this changes in NeuroBridge

The full table from finding to task is in the [master specification](../NEUROBRIDGE_MASTER_TECHNICAL_SPECIFICATION.md), section 13. The four most important results:

1. **Drift:** a resting level that is renewed often was better than filters, wavelets and polynomials [R03]. The present recogniser already works that way.
2. **False commands while idle** can and must be measured. Two blink spellers report 0.03 per minute and none [R08], [R09]. Both accept a blink only in time with a flashing button. NeuroBridge has no such timing, and people blink about ten times a minute while reading [R18]. This is the largest open question of the design (D-034).
3. **People differ:** in one study two people with ALS reached about 95 % and one 67 % [R10]. Results are reported for each person.
4. **Use is tiring and eye movements can become weaker** [R11], [R12]. Comfortable movements, pauses and quick new calibration matter more than a few percent of accuracy.

## 3. Papers

### R01. Real-Time "Eye-Writing" Recognition Using Electrooculogram

| | |
|---|---|
| Authors, year | Lee K.-R., Chang W.-D., Kim S., Im C.-H., 2017 |
| Published in | IEEE Trans. Neural Systems and Rehabilitation Engineering 25(1), 37–48 |
| DOI | [10.1109/TNSRE.2016.2542524](https://doi.org/10.1109/TNSRE.2016.2542524) |
| Read at | <https://pubmed.ncbi.nlm.nih.gov/28113859/> |
| Type | Primary research |
| People | 20 participants |
| Device, channels, rate | Not in the abstract |
| Movements | 29 written patterns: 26 letters, space, backspace, enter |
| Method | Traces are rebuilt from the signal in real time and matched with trained traces |
| Result | Mean F1 score 87.38 % |
| Limits | Abstract only read. Other task than four commands; people trained the patterns |
| Read | Abstract |
| Use in NeuroBridge | Symbols by eye-writing are a possible later input for WRITE. The label list stays closed until contract version 2 |
| Sections | Integration 20 |
| Decision | **Evaluate (future)** |

### R02. EOG-based eye movement detection and gaze estimation for an asynchronous virtual keyboard

| | |
|---|---|
| Authors, year | Barbara N., Camilleri T. A., Camilleri K. P., 2019 |
| Published in | Biomedical Signal Processing and Control 47, 159–167 |
| DOI | [10.1016/j.bspc.2018.07.005](https://doi.org/10.1016/j.bspc.2018.07.005) |
| Read at | <https://www.um.edu.mt/library/oar/handle/123456789/91734> |
| Type | Primary research |
| People | 9 people (highlights of the paper) |
| Device, channels, rate | Two-channel EOG |
| Movements | Saccades and blinks, free choice of any key |
| Method | Threshold finds movements, a cascade separates saccade and blink, a regression with both channels estimates the angle |
| Result | 11.89 ± 4.42 characters per minute; error 1.32° horizontally, 1.67° vertically |
| Limits | Abstract only read. Healthy people assumed from the abstract: not stated there |
| Read | Abstract |
| Use in NeuroBridge | Supports limits plus a separate step for saccade or blink. Direct choice of a key needs an angle, which NeuroBridge does not estimate: scanning stays |
| Sections | Integration 5, 7, 20 |
| Decision | **Adapt** |

### R03. A comparison of EOG baseline drift mitigation techniques

| | |
|---|---|
| Authors, year | Barbara N., Camilleri T. A., Camilleri K. P., 2020 |
| Published in | Biomedical Signal Processing and Control 57, 101738 |
| DOI | [10.1016/j.bspc.2019.101738](https://doi.org/10.1016/j.bspc.2019.101738) |
| Read at | <https://www.um.edu.mt/library/oar/handle/123456789/91639> |
| Type | Primary research |
| People | 6 healthy people (dataset D01) |
| Device, channels, rate | g.tec g.USBamp, H and V, 256 Hz |
| Movements | Jumps to targets, return, blink |
| Method | Resetting, differencing, high-pass, wavelets and polynomial fitting on equal data |
| Result | Frequent resetting and differencing were significantly better. Polynomial fitting was never the best. Resetting interrupts the user; differencing changes the shape of the signal |
| Limits | Abstract and dataset description read. Head was held still |
| Read | Abstract, dataset |
| Use in NeuroBridge | The resting level before each movement is a form of resetting. Keep it. No high-pass and no polynomial in the recognition chain. A2 and B1 test drift with it |
| Sections | Integration 4, 5, 9 |
| Decision | **Adopt** |

### R04. Real-time continuous EOG-based gaze angle estimation with baseline drift compensation under non-stationary head conditions

| | |
|---|---|
| Authors, year | Barbara N., Camilleri T. A., Camilleri K. P., 2024 |
| Published in | Biomedical Signal Processing and Control 90, 105868 |
| DOI | [10.1016/j.bspc.2023.105868](https://doi.org/10.1016/j.bspc.2023.105868) |
| Read at | <https://doi.org/10.1016/j.bspc.2023.105868> |
| Type | Primary research |
| People | 8 healthy people (dataset D01, part 3) |
| Device, channels, rate | 4 single electrodes, 256 Hz, head position sensor |
| Movements | Jumps and blink with free head |
| Method | Angle and drift are estimated together |
| Result | Shows that head movement has to be tested separately |
| Limits | No abstract was open; only title, metadata and dataset description read |
| Read | Metadata, dataset |
| Use in NeuroBridge | Head movement becomes its own test condition |
| Sections | Dataset matrix, Integration 10 |
| Decision | **Evaluate** |

### R05. Eye Movement Analysis for Activity Recognition Using Electrooculography

| | |
|---|---|
| Authors, year | Bulling A., Ward J. A., Gellersen H., Tröster G., 2011 |
| Published in | IEEE Trans. Pattern Analysis and Machine Intelligence 33(4), 741–753 |
| DOI | [10.1109/TPAMI.2010.86](https://doi.org/10.1109/TPAMI.2010.86) |
| Read at | <https://perceptualui.org/publications/bulling11_pami/> |
| Type | Primary research |
| People | 8 people in an office |
| Device, channels, rate | Wearable EOG |
| Movements | Five activities and a class "none" |
| Method | 90 features of saccades, fixations and blinks; selection; support vector machine; one person left out |
| Result | Mean precision 76.1 %, recall 70.5 % |
| Limits | Abstract read. Recognises activities, not commands |
| Read | Abstract |
| Use in NeuroBridge | Test on people not seen in training, a class for "nothing", and precision with recall: all three are in the protocol |
| Sections | Integration 6, 10 |
| Decision | **Adopt (method)** |

### R06. EOG-Based Eye-Writing Systems: 2013–2025 Review

| | |
|---|---|
| Authors, year | Demir M. C., Tepe C., 2026 |
| Published in | Gazi University Journal of Science 39(3), 1719–1745; published 1 September 2026 |
| DOI | [10.35378/gujs.1915454](https://doi.org/10.35378/gujs.1915454) |
| Read at | <https://dergipark.org.tr/en/pub/gujs/article/1915454> |
| Type | Review |
| People | Studies of twelve years |
| Device, channels, rate | Several |
| Movements | Virtual keyboards; written patterns |
| Method | Compares hardware, processing, classification, screens |
| Result | Two families: keyboards with limits need no learning; written patterns use learned classifiers |
| Limits | Abstract and metadata read, full text not |
| Read | Abstract |
| Use in NeuroBridge | Confirms that limits are a normal choice for a keyboard; learning is for patterns |
| Sections | Integration 7 |
| Decision | **Adapt** |

### R07. A Multimodal Asynchronous Human-Machine Interaction Method Based on Electrooculography and Speech Recognition for Wheelchair Control

| | |
|---|---|
| Authors, year | Li K., Chen D., Rao Z., Guan Z., Jiang Y., Li Y., 2024 |
| Published in | IEEE Sensors Journal 24(23), 39195–39205 |
| DOI | [10.1109/JSEN.2024.3432076](https://doi.org/10.1109/JSEN.2024.3432076) |
| Read at | <https://doi.org/10.1109/JSEN.2024.3432076> |
| Type | Primary research |
| People | 10 healthy people, virtual wheelchair |
| Device, channels, rate | Not in the abstract |
| Movements | Blink **and** spoken command after a button lights up |
| Method | Both signals decide together |
| Result | Accuracy 99.1 ± 1.3 %, answer after 1.45 ± 0.18 s |
| Limits | Two inputs and healthy people. **Not comparable with NeuroBridge**. Speech is no option for many intended users |
| Read | Abstract |
| Use in NeuroBridge | Idea: a second, independent sign before an action. In NeuroBridge that is the question before speaking |
| Sections | Integration 19 |
| Decision | **Adapt** |

### R08. A Single-Channel EOG-Based Speller

| | |
|---|---|
| Authors, year | He S., Li Y., 2017 |
| Published in | IEEE Trans. Neural Systems and Rehabilitation Engineering 25(11), 1978–1987 |
| DOI | [10.1109/TNSRE.2017.2716109](https://doi.org/10.1109/TNSRE.2017.2716109) |
| Read at | <https://pubmed.ncbi.nlm.nih.gov/28641264/> |
| Type | Primary research |
| People | 8 healthy people |
| Device, channels, rate | One EOG channel |
| Movements | Blink in time with a flashing button, 40 buttons |
| Method | Classifier and shape of the signal decide together |
| Result | 93.43 % accuracy and **0.03 false selections per minute** while idle; 4.14 s per choice in the timed mode |
| Limits | Blinks count only in time with a flash. Healthy people |
| Read | Abstract |
| Use in NeuroBridge | Proof that false commands per minute while idle can be reported. We report the same number |
| Sections | Integration 19, 20 |
| Decision | **Adopt (measure)** |

### R09. An EOG-Based Human-Machine Interface for Wheelchair Control

| | |
|---|---|
| Authors, year | Huang Q., He S., Wang Q., Gu Z. and others, 2018 |
| Published in | IEEE Trans. Biomedical Engineering |
| DOI | [10.1109/TBME.2017.2732479](https://doi.org/10.1109/TBME.2017.2732479) |
| Read at | <https://pubmed.ncbi.nlm.nih.gov/28767359/> |
| Type | Primary research |
| People | Healthy people and patients with spinal cord injury |
| Device, channels, rate | One vertical channel |
| Movements | Blink in time with one of 13 flashing buttons |
| Method | Agreement in time between blink and flash |
| Result | 96.7 % healthy, 91.7 % patients; 3.53 s and 3.67 s; no false selections reported |
| Limits | Numbers of people are not in the abstract. Results differ between the groups |
| Read | Abstract |
| Use in NeuroBridge | Results of healthy people do not carry over. Timing with the screen reduces false choices: B2 may test it |
| Sections | Integration 19, 20 |
| Decision | **Evaluate** |

### R10. Development of an electrooculogram-based eye-computer interface for communication of individuals with amyotrophic lateral sclerosis

| | |
|---|---|
| Authors, year | Chang W.-D., Cha H.-S., Kim D. Y., Kim S. H., Im C.-H., 2017 |
| Published in | Journal of NeuroEngineering and Rehabilitation 14 |
| DOI | [10.1186/s12984-017-0303-5](https://doi.org/10.1186/s12984-017-0303-5) |
| Read at | <https://pmc.ncbi.nlm.nih.gov/articles/PMC5591574/> |
| Type | Primary research |
| People | 18 healthy people, **3 with ALS** |
| Device, channels, rate | BioSemi ActiveTwo, 2048 Hz, 4 electrodes |
| Movements | Ten written digits |
| Method | Reduced to 64 Hz, blinks removed, crosstalk removed |
| Result | 95.93 % healthy; 95.00 %, 66.67 % and 93.33 % with ALS |
| Limits | Three patients. Data of the patients are not public |
| Read | Full text, parts |
| Use in NeuroBridge | Single people differ strongly: always report each person, never only the mean. Crosstalk stays a feature |
| Sections | Master 1, Integration 10 |
| Decision | **Adopt (reporting)** |

### R11. Auditory Electrooculogram-based Communication System for ALS Patients in Transition from Locked-in to Complete Locked-in State

| | |
|---|---|
| Authors, year | Tonin A., Jaramillo-Gonzalez A., Rana A., Khalili-Ardali M. and others, 2020 |
| Published in | Scientific Reports 10 |
| DOI | [10.1038/s41598-020-65333-1](https://doi.org/10.1038/s41598-020-65333-1) |
| Read at | <https://pmc.ncbi.nlm.nih.gov/articles/PMC7242332/> |
| Type | Primary research |
| People | **4 people with ALS** who could not use eye trackers |
| Device, channels, rate | 4 EOG electrodes, 16-channel amplifier |
| Movements | Yes and no by eye movement, questions by ear |
| Method | Personal classifier, speller by sound |
| Result | Sentences were written. Movements shrank from about ±200 µV to ±40 µV in one year for one person |
| Limits | Four people with expert support, clinical amplifier |
| Read | Full text, parts |
| Use in NeuroBridge | Movements can become weaker: new calibration must be easy, and limits must not be fixed. NeuroBridge needs a screen and is **not** suited for people who cannot see or fix it |
| Sections | Master 1, Integration 8, 20 |
| Decision | **Adapt** |

### R12. Comparison of eye tracking, electrooculography and an auditory brain-computer interface for binary communication: a case study with a participant in the locked-in state

| | |
|---|---|
| Authors, year | Käthner I., Kübler A., Halder S., 2015 |
| Published in | Journal of NeuroEngineering and Rehabilitation 12 |
| DOI | [10.1186/s12984-015-0071-z](https://doi.org/10.1186/s12984-015-0071-z) |
| Read at | <https://pmc.ncbi.nlm.nih.gov/articles/PMC4560087/> |
| Type | Primary research, case study |
| People | **1 person** in the locked-in state |
| Device, channels, rate | g.USBamp, 256 Hz, 1–30 Hz |
| Movements | Two to five choices |
| Method | Three systems compared on four days |
| Result | All three worked. The person preferred the letter board without technology, found strong eye movements an obstacle, and expected to use EOG for about 2 hours |
| Limits | One person |
| Read | Full text, parts |
| Use in NeuroBridge | Strong movements tire: calibrate to comfortable ones, allow pauses, never replace the present way of communicating |
| Sections | Master 1, 14; Integration 20 |
| Decision | **Adopt** |

### R13. Electrooculography-based continuous eye-writing recognition system for efficient assistive communication systems

| | |
|---|---|
| Authors, year | Fang F., Shinozaki T., 2018 |
| Published in | PLOS ONE 13(2), e0192684 |
| DOI | [10.1371/journal.pone.0192684](https://doi.org/10.1371/journal.pone.0192684) |
| Read at | <https://doi.org/10.1371/journal.pone.0192684> |
| Type | Primary research |
| People | 6 people |
| Device, channels, rate | BlueGain, H and V, 1000 Hz |
| Movements | 12 strokes of Katakana |
| Method | Continuous recognition of strokes |
| Result | Names large differences between people as difficulty |
| Limits | Other movements |
| Read | Full text, parts |
| Use in NeuroBridge | Personal calibration stays. Source of datasets D04, D05 and D08 |
| Sections | Integration 7, 8 |
| Decision | **Adapt** |

### R14. A Human-Machine Interface Based on an EOG and a Gyroscope for Humanoid Robot Control and Its Application to Home Services

| | |
|---|---|
| Authors, year | Wang F., Li X., Pan J., 2022 |
| Published in | Journal of Healthcare Engineering |
| DOI | [10.1155/2022/1650387](https://doi.org/10.1155/2022/1650387) |
| Read at | <https://pmc.ncbi.nlm.nih.gov/articles/PMC8957419/> |
| Type | Primary research |
| People | 16 healthy people |
| Device, channels, rate | One channel at the forehead, 125 Hz, with gyroscope |
| Movements | **Double blink** as click; head turns a pointer |
| Method | Comparison with a stored double blink, then energy and duration |
| Result | 99.2 % and 2.34 s with 20 choices |
| Limits | Healthy people; needs head movement |
| Read | Full text, parts |
| Use in NeuroBridge | Double blink is a sound deliberate sign. Shape and duration belong to its check, as in our recogniser |
| Sections | Integration 20 |
| Decision | **Adapt** |

### R15. A Robust Gaze Estimation Approach via Exploring Relevant Electrooculogram Features and Optimal Electrodes Placements

| | |
|---|---|
| Authors, year | Zeng Z., Tao L., Zhu H., Zhu Y. and others, 2024 |
| Published in | IEEE Journal of Translational Engineering in Health and Medicine |
| DOI | [10.1109/JTEHM.2023.3320713](https://doi.org/10.1109/JTEHM.2023.3320713) |
| Read at | <https://pmc.ncbi.nlm.nih.gov/articles/PMC10712680/> |
| Type | Primary research |
| People | 18 people |
| Device, channels, rate | 7 channel pairs around the eye |
| Movements | Gaze from −50° to +50° |
| Method | Stepwise choice of channels and features |
| Result | Two channels and ten features gave the best error, 2.80° |
| Limits | Estimates angles. **No instruction for electrodes with our board** |
| Read | Abstract |
| Use in NeuroBridge | Supports two channels and a small set of features |
| Sections | Integration 6 |
| Decision | **Adapt** |

### R16. Algorithm for automatic analysis of electro-oculographic data

| | |
|---|---|
| Authors, year | Pettersson K., Jagadeesan S., Lukander K., Henelius A. and others, 2013 |
| Published in | BioMedical Engineering OnLine 12, 110 |
| DOI | [10.1186/1475-925X-12-110](https://doi.org/10.1186/1475-925X-12-110) |
| Read at | <https://pmc.ncbi.nlm.nih.gov/articles/PMC3830504/> |
| Type | Primary research |
| People | Number not in the abstract; 4854 saccades, 213 blinks |
| Device, channels, rate | EOG compared with video |
| Movements | Saccades and blinks |
| Method | Automatic limits; checked against video and people |
| Result | Blinks: 93 % found, 4 % false. Saccades: 97 % found, 6 % false when looking freely |
| Limits | For analysis afterwards |
| Read | Abstract |
| Use in NeuroBridge | Free viewing has to be tested, not only commands on request. Good pattern for checking annotations |
| Sections | Integration 10 |
| Decision | **Adopt (method)** |

### R17. Effectiveness and usability of Scanning Wizard software: a tool for enhancing switch scanning

| | |
|---|---|
| Authors, year | Koester H. H., Simpson R. C., 2017 online |
| Published in | Disability and Rehabilitation: Assistive Technology |
| DOI | [10.1080/17483107.2017.1406998](https://doi.org/10.1080/17483107.2017.1406998) |
| Read at | <https://pmc.ncbi.nlm.nih.gov/articles/PMC5967995/> |
| Type | Primary research |
| People | 10 people who scan with a switch, 10 practitioners; 5 finished all weeks |
| Device, channels, rate | Switch |
| Movements | One switch, scanning |
| Method | Settings recommended from a measurement |
| Result | Text entry became 71 % faster on average (29 to 172 %) |
| Limits | Five people; switch, not EOG |
| Read | Abstract |
| Use in NeuroBridge | Scanning speed is a personal setting. Measure it during set-up instead of guessing |
| Sections | Master 14 |
| Decision | **Adapt** |

### R18. Blink Rate Measured In Situ Decreases While Reading From Printed Text or Digital Devices, Regardless of Task Duration, Difficulty, or Viewing Distance

| | |
|---|---|
| Authors, year | Chidi-Egboka N. C., Jalbert I., Chen J., Briggs N. E. and others, 2023 |
| Published in | Investigative Ophthalmology & Visual Science 64(2), 14 |
| DOI | [10.1167/iovs.64.2.14](https://doi.org/10.1167/iovs.64.2.14) |
| Read at | <https://pmc.ncbi.nlm.nih.gov/articles/PMC9927758/> |
| Type | Primary research |
| People | 24 students |
| Device, channels, rate | Wearable eye tracker, **not EOG** |
| Movements | Natural blinks |
| Method | Several everyday tasks |
| Result | 10.7 ± 9.7 blinks per minute while reading, 32.4 ± 12.4 in conversation |
| Limits | Young healthy people |
| Read | Abstract |
| Use in NeuroBridge | Natural blinks come about ten times a minute while reading. A single blink as "choose" must therefore be tested while nobody wants anything |
| Sections | Integration 19, 20; D-034 |
| Decision | **Adopt** |

### R19. A Wearable Multimodal Assistive Interface for Virtual Cursor Control in Stroke Survivors with Upper-Limb Impairment

| | |
|---|---|
| Authors, year | Liang, Zhang, Jiang, Zhu and others, 2026 |
| Published in | Sensors 26, 5436 |
| DOI | [10.3390/s26175436](https://doi.org/10.3390/s26175436) |
| Read at | <https://pmc.ncbi.nlm.nih.gov/articles/PMC13568087/> |
| Type | Primary research |
| People | **30 people after a stroke** |
| Device, channels, rate | Headband with EOG, EEG and motion sensor |
| Movements | Deliberate blink as click |
| Method | Quick personal calibration of blink limits |
| Result | 87.53 ± 4.92 % accuracy; NASA-TLX 32.1 ± 5.4 |
| Limits | Pointer needs head movement; several sensors |
| Read | Abstract |
| Use in NeuroBridge | Short personal calibration works with intended users. NASA-TLX as later measure of effort |
| Sections | Integration 8, 19 |
| Decision | **Adapt** |

### R20. Electrooculograms for Human-Computer Interaction: A Review

| | |
|---|---|
| Authors, year | Chang W.-D., 2019 |
| Published in | Sensors 19(12), 2690 |
| DOI | [10.3390/s19122690](https://doi.org/10.3390/s19122690) |
| Read at | <https://doi.org/10.3390/s19122690> |
| Type | Review |
| People | – |
| Device, channels, rate | Several |
| Movements | Several |
| Method | Overview of procedures |
| Result | Shows typical experiments and processing |
| Limits | Small studies with different set-ups |
| Read | Abstract |
| Use in NeuroBridge | Results of different papers are not compared with each other |
| Sections | Integration 10 |
| Decision | **Adapt** |

### R21. EOG-Based Human–Computer Interface: 2000–2020 Review

| | |
|---|---|
| Authors, year | Belkhiria C., Boudir A., Hurter C., Peysakhovich V., 2022 |
| Published in | Sensors 22(13), 4914 |
| DOI | [10.3390/s22134914](https://doi.org/10.3390/s22134914) |
| Read at | <https://pmc.ncbi.nlm.nih.gov/articles/PMC9269776/> |
| Type | Review |
| People | – |
| Device, channels, rate | Several |
| Movements | Several |
| Method | Overview |
| Result | Structure of EOG interfaces |
| Limits | As R20 |
| Read | Abstract |
| Use in NeuroBridge | As R20 |
| Sections | Integration 10 |
| Decision | **Adapt** |

### R22. Harmonic enhancement to optimize EOG based ocular activity decoding: A hybrid approach with harmonic source separation and EEMD

| | |
|---|---|
| Authors, year | Demirel, Reguş, Köse, 2024 |
| Published in | Heliyon, e35242 |
| DOI | [10.1016/j.heliyon.2024.e35242](https://doi.org/10.1016/j.heliyon.2024.e35242) |
| Read at | <https://pmc.ncbi.nlm.nih.gov/articles/PMC11336459/> |
| Type | Primary research |
| People | Not in the part read |
| Device, channels, rate | – |
| Movements | Held eye positions |
| Method | Whole sessions left out for testing |
| Result | 3.8 % better with its method when tested on unseen sessions |
| Limits | Method is heavy; not real time here |
| Read | Abstract |
| Use in NeuroBridge | Leave out whole sessions where a dataset has several |
| Sections | Integration 10 |
| Decision | **Adopt (method)** |

### R23. VergeIO: Depth-Aware Eye Interaction on Glasses

| | |
|---|---|
| Authors, year | Zhang X., Vu D., Shen C., Wang Y., Shi Y., Chan J., 2025 |
| Published in | Preprint, arXiv 2507.02187 |
| DOI | – |
| Read at | <https://arxiv.org/abs/2507.02187> |
| Type | Primary research, **preprint** |
| People | 20 people, 1520 examples |
| Device, channels, rate | Glasses |
| Movements | 4 depth gestures |
| Method | Tested on people not seen in training |
| Result | 97 % for these gestures |
| Limits | Not peer reviewed; other gestures and electrodes |
| Read | Abstract |
| Use in NeuroBridge | Learning across people is possible in principle. No target for us |
| Sections | Integration 7 |
| Decision | **Evaluate** |

### R24. Real-time continuous EOG-based gaze angle estimation with baseline drift compensation under stationary head conditions

| | |
|---|---|
| Authors, year | Barbara N., Camilleri T. A., Camilleri K. P., 2023 |
| Published in | Biomedical Signal Processing and Control 86, 105282 |
| DOI | [10.1016/j.bspc.2023.105282](https://doi.org/10.1016/j.bspc.2023.105282) |
| Read at | <https://doi.org/10.1016/j.bspc.2023.105282> |
| Type | Primary research |
| People | 10 people (dataset D01, part 2) |
| Device, channels, rate | 4 single electrodes, 256 Hz |
| Movements | Jumps and blink |
| Method | Two linked Kalman filters |
| Result | Angle and drift can be estimated together in real time |
| Limits | Abstract only. Needs a model of each person |
| Read | Abstract |
| Use in NeuroBridge | Option if drift stays a problem with real signals. Not now |
| Sections | Integration 5 |
| Decision | **Evaluate (future)** |

Licence of all papers: cited only. No text, figure or code was taken.

## 4. Standards and official documentation

| ID | Source | Type | Used for | Section |
|---|---|---|---|---|
| S01 | [JSON Schema, draft 2020-12](https://json-schema.org/specification) | Standard | Current version | Schema standard |
| S02 | [WCAG 2.2, W3C Recommendation](https://www.w3.org/TR/WCAG22/) | Standard | Contrast, keyboard, target size, focus | Team B3, release checklist |
| S03 | [WCAG technique C39, reduced motion](https://www.w3.org/WAI/WCAG22/Techniques/css/C39) | Guideline | `prefers-reduced-motion` | Team B3 |
| S04 | [ARIA Authoring Practices Guide](https://www.w3.org/WAI/ARIA/apg/) | Guideline | Keyboard patterns | Team B2, B3 |
| S05 | [Node.js releases](https://nodejs.org/en/about/previous-releases) | Official documentation | Node 24 has long-term support | Master 5 |
| S06 | [Status of Python versions](https://devguide.python.org/versions/) | Official documentation | 3.12: security updates until October 2028 | Master 5, D-016 |
| S07 | [scikit-learn: model persistence](https://scikit-learn.org/stable/model_persistence.html) | Official documentation | ONNX is the safest form; pickle can run foreign code | Integration 7 |
| S08 | [scikit-learn: probability calibration](https://scikit-learn.org/stable/modules/calibration.html) | Official documentation | Sigmoid for few data, isotonic for many | Integration 10 |
| S09 | [ONNX Runtime: compatibility](https://onnxruntime.ai/docs/reference/compatibility.html) | Official documentation | Opset and IR by version | Integration 7 |
| S10 | [OSV vulnerability database](https://osv.dev/) | Official documentation | Known vulnerabilities | Master 8 |
| S11 | [Python Package Index; npm registry](https://pypi.org/) | Official documentation | Versions, licences, requirements | Master 5 |
| S12 | [NeuroKit2 source code for EOG](https://github.com/neuropsychology/NeuroKit/tree/master/neurokit2/eog) | Open-source implementation | Six pass bands between 0.25 and 20 Hz: there is no single right filter | Integration 4 |
| S13 | [scikit-learn: cross-validation with groups](https://scikit-learn.org/stable/modules/cross_validation.html) | Official documentation | `GroupKFold`, `LeaveOneGroupOut` | Integration 10 |
| S14 | [SciPy: signal processing](https://docs.scipy.org/doc/scipy/reference/signal.html) | Official documentation | `lfilter` with state, `resample_poly` | Integration 4 |
| S15 | [BrainFlow: supported boards](https://brainflow.readthedocs.io/en/stable/SupportedBoards.html) | Official documentation | NPG Lite is not in the list | Project review |

## 5. Bibliography

- **[R01]** Lee K.-R., Chang W.-D., Kim S., Im C.-H. (2017). Real-Time "Eye-Writing" Recognition Using Electrooculogram. *IEEE Trans. Neural Systems and Rehabilitation Engineering 25(1), 37–48*. <https://doi.org/10.1109/TNSRE.2016.2542524>
- **[R02]** Barbara N., Camilleri T. A., Camilleri K. P. (2019). EOG-based eye movement detection and gaze estimation for an asynchronous virtual keyboard. *Biomedical Signal Processing and Control 47, 159–167*. <https://doi.org/10.1016/j.bspc.2018.07.005>
- **[R03]** Barbara N., Camilleri T. A., Camilleri K. P. (2020). A comparison of EOG baseline drift mitigation techniques. *Biomedical Signal Processing and Control 57, 101738*. <https://doi.org/10.1016/j.bspc.2019.101738>
- **[R04]** Barbara N., Camilleri T. A., Camilleri K. P. (2024). Real-time continuous EOG-based gaze angle estimation with baseline drift compensation under non-stationary head conditions. *Biomedical Signal Processing and Control 90, 105868*. <https://doi.org/10.1016/j.bspc.2023.105868>
- **[R05]** Bulling A., Ward J. A., Gellersen H., Tröster G. (2011). Eye Movement Analysis for Activity Recognition Using Electrooculography. *IEEE Trans. Pattern Analysis and Machine Intelligence 33(4), 741–753*. <https://doi.org/10.1109/TPAMI.2010.86>
- **[R06]** Demir M. C., Tepe C. (2026). EOG-Based Eye-Writing Systems: 2013–2025 Review. *Gazi University Journal of Science 39(3), 1719–1745; published 1 September 2026*. <https://doi.org/10.35378/gujs.1915454>
- **[R07]** Li K., Chen D., Rao Z., Guan Z., Jiang Y., Li Y. (2024). A Multimodal Asynchronous Human-Machine Interaction Method Based on Electrooculography and Speech Recognition for Wheelchair Control. *IEEE Sensors Journal 24(23), 39195–39205*. <https://doi.org/10.1109/JSEN.2024.3432076>
- **[R08]** He S., Li Y. (2017). A Single-Channel EOG-Based Speller. *IEEE Trans. Neural Systems and Rehabilitation Engineering 25(11), 1978–1987*. <https://doi.org/10.1109/TNSRE.2017.2716109>
- **[R09]** Huang Q., He S., Wang Q., Gu Z. and others (2018). An EOG-Based Human-Machine Interface for Wheelchair Control. *IEEE Trans. Biomedical Engineering*. <https://doi.org/10.1109/TBME.2017.2732479>
- **[R10]** Chang W.-D., Cha H.-S., Kim D. Y., Kim S. H., Im C.-H. (2017). Development of an electrooculogram-based eye-computer interface for communication of individuals with amyotrophic lateral sclerosis. *Journal of NeuroEngineering and Rehabilitation 14*. <https://doi.org/10.1186/s12984-017-0303-5>
- **[R11]** Tonin A., Jaramillo-Gonzalez A., Rana A., Khalili-Ardali M. and others (2020). Auditory Electrooculogram-based Communication System for ALS Patients in Transition from Locked-in to Complete Locked-in State. *Scientific Reports 10*. <https://doi.org/10.1038/s41598-020-65333-1>
- **[R12]** Käthner I., Kübler A., Halder S. (2015). Comparison of eye tracking, electrooculography and an auditory brain-computer interface for binary communication: a case study with a participant in the locked-in state. *Journal of NeuroEngineering and Rehabilitation 12*. <https://doi.org/10.1186/s12984-015-0071-z>
- **[R13]** Fang F., Shinozaki T. (2018). Electrooculography-based continuous eye-writing recognition system for efficient assistive communication systems. *PLOS ONE 13(2), e0192684*. <https://doi.org/10.1371/journal.pone.0192684>
- **[R14]** Wang F., Li X., Pan J. (2022). A Human-Machine Interface Based on an EOG and a Gyroscope for Humanoid Robot Control and Its Application to Home Services. *Journal of Healthcare Engineering*. <https://doi.org/10.1155/2022/1650387>
- **[R15]** Zeng Z., Tao L., Zhu H., Zhu Y. and others (2024). A Robust Gaze Estimation Approach via Exploring Relevant Electrooculogram Features and Optimal Electrodes Placements. *IEEE Journal of Translational Engineering in Health and Medicine*. <https://doi.org/10.1109/JTEHM.2023.3320713>
- **[R16]** Pettersson K., Jagadeesan S., Lukander K., Henelius A. and others (2013). Algorithm for automatic analysis of electro-oculographic data. *BioMedical Engineering OnLine 12, 110*. <https://doi.org/10.1186/1475-925X-12-110>
- **[R17]** Koester H. H., Simpson R. C. (2017). Effectiveness and usability of Scanning Wizard software: a tool for enhancing switch scanning. *Disability and Rehabilitation: Assistive Technology*. <https://doi.org/10.1080/17483107.2017.1406998>
- **[R18]** Chidi-Egboka N. C., Jalbert I., Chen J., Briggs N. E. and others (2023). Blink Rate Measured In Situ Decreases While Reading From Printed Text or Digital Devices, Regardless of Task Duration, Difficulty, or Viewing Distance. *Investigative Ophthalmology & Visual Science 64(2), 14*. <https://doi.org/10.1167/iovs.64.2.14>
- **[R19]** Liang, Zhang, Jiang, Zhu and others (2026). A Wearable Multimodal Assistive Interface for Virtual Cursor Control in Stroke Survivors with Upper-Limb Impairment. *Sensors 26, 5436*. <https://doi.org/10.3390/s26175436>
- **[R20]** Chang W.-D. (2019). Electrooculograms for Human-Computer Interaction: A Review. *Sensors 19(12), 2690*. <https://doi.org/10.3390/s19122690>
- **[R21]** Belkhiria C., Boudir A., Hurter C., Peysakhovich V. (2022). EOG-Based Human–Computer Interface: 2000–2020 Review. *Sensors 22(13), 4914*. <https://doi.org/10.3390/s22134914>
- **[R22]** Demirel, Reguş, Köse (2024). Harmonic enhancement to optimize EOG based ocular activity decoding: A hybrid approach with harmonic source separation and EEMD. *Heliyon, e35242*. <https://doi.org/10.1016/j.heliyon.2024.e35242>
- **[R23]** Zhang X., Vu D., Shen C., Wang Y., Shi Y., Chan J. (2025). VergeIO: Depth-Aware Eye Interaction on Glasses. *Preprint, arXiv 2507.02187*. <https://arxiv.org/abs/2507.02187>
- **[R24]** Barbara N., Camilleri T. A., Camilleri K. P. (2023). Real-time continuous EOG-based gaze angle estimation with baseline drift compensation under stationary head conditions. *Biomedical Signal Processing and Control 86, 105282*. <https://doi.org/10.1016/j.bspc.2023.105282>

## 6. Not found or not read

- Full texts of R01 to R09 (publisher access). R04 had not even an open abstract.
- A study of natural and intended blinks measured with two-channel EOG in people with paralysis: none found.
- A published value for the amplification of the NPG Lite: none found.
- Searches: PubMed by topic, Crossref for metadata, web search, reference lists of the reviews. This is a broad search, not a systematic review.

Earlier sources of the project: [evidence register of the application](RESEARCH_EVIDENCE_REGISTER.md).

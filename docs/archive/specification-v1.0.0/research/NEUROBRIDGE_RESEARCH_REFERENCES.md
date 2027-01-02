# NeuroBridge research references

Read on 2026-12-31 and 2027-01-01. Repository and documentation addresses of each tool are in its card in the [open-source research](NEUROBRIDGE_OPEN_SOURCE_RESEARCH.md), section 3.

**Kind:** O official page or documentation, C source code or repository, P publication, D dataset, R package registry.

## Hardware and acquisition

| No. | Source | Kind | Used for |
|---|---|---|---|
| R01 | [NPG Lite documentation](https://docs.upsidedownlabs.tech/hardware/bioamp/neuro-play-ground-lite/index.html) | O | Inputs, power, missing statement on isolation |
| R02 | [Chords software documentation](https://docs.upsidedownlabs.tech/software/) | O | Overview of programs |
| R03 | [Chords-Web](https://github.com/upsidedownlabs/Chords-Web) | C | CSV form, filter, missing licence |
| R04 | [Chords-Python](https://github.com/upsidedownlabs/Chords-Python) | C | Protocol, versions of packages |
| R05 | [Chords-Arduino-Firmware](https://github.com/upsidedownlabs/Chords-Arduino-Firmware) | C | 500 samples per second, commands, GPL-3.0 |
| R06 | [NPG-Lite-Arduino-Firmware](https://github.com/upsidedownlabs/NPG-Lite-Arduino-Firmware) | C | Bluetooth firmware, GPL-3.0 |
| R07 | [BrainFlow, supported boards](https://brainflow.readthedocs.io/en/stable/SupportedBoards.html) | O | NPG Lite is not in the list |
| R08 | [Lab Streaming Layer](https://labstreaminglayer.readthedocs.io/) | O | Optional recording with several devices |

## Standards and tools

| No. | Source | Kind | Used for |
|---|---|---|---|
| R09 | [JSON Schema specification](https://json-schema.org/specification) | O | Draft 2020-12 is current |
| R10 | [WCAG 2.2](https://www.w3.org/TR/WCAG22/) | O | Accessibility |
| R11 | [Technique C39, reduced motion](https://www.w3.org/WAI/WCAG22/Techniques/css/C39) | O | `prefers-reduced-motion` |
| R12 | [ARIA Authoring Practices](https://www.w3.org/WAI/ARIA/apg/) | O | Keyboard patterns |
| R13 | [Node.js releases](https://nodejs.org/en/about/previous-releases) | O | Node 24 is a version with long-term support |
| R14 | [Status of Python versions](https://devguide.python.org/versions/) | O | Python 3.12 gets security updates until October 2028 |
| R15 | [scikit-learn, storing models](https://scikit-learn.org/stable/model_persistence.html) | O | ONNX; danger of pickle |
| R16 | [scikit-learn, calibration of probabilities](https://scikit-learn.org/stable/modules/calibration.html) | O | Sigmoid and isotonic |
| R17 | [ONNX Runtime, compatibility](https://onnxruntime.ai/docs/reference/compatibility.html) | O | Opset and IR versions |
| R18 | [PyPI](https://pypi.org/) and [npm](https://www.npmjs.com/) | R | Versions, licences, requirements |
| R19 | [OSV](https://osv.dev/) | O | Known vulnerabilities |

## Datasets

| No. | Source | Kind | Used for |
|---|---|---|---|
| R20 | [University of Malta, EOG datasets](https://www.um.edu.mt/cbc/ourprojects/eyecon/eogdataset/) | D | Datasets 1 to 4 |
| R21 | Papers named there: [10.1016/j.bspc.2019.101738](https://doi.org/10.1016/j.bspc.2019.101738), [10.1016/j.bspc.2023.105282](https://doi.org/10.1016/j.bspc.2023.105282), [10.1016/j.bspc.2023.105868](https://doi.org/10.1016/j.bspc.2023.105868) | P | Citation only, **not read in full** |
| R22 | [EOG-LNT on Figshare](https://doi.org/10.6084/m9.figshare.27156459) | D | Data, version 3 |
| R23 | [EOG-LNT on GitHub](https://github.com/mobina-zibandehpoor/EOG-LNT-Spatial-Navigation-Dataset) | C | Channels, labels, CC BY 4.0 |
| R24 | [Fang and Shinozaki 2018, PLOS ONE](https://doi.org/10.1371/journal.pone.0192684) | P | Eye-writing |
| R25 | [Its data S2 on Zenodo](https://zenodo.org/records/4281189) | D | Continuous recordings |
| R26 | [EOGHorizontalSignal on Zenodo](https://zenodo.org/records/11190930) | D | UCR form |
| R27 | [EyewritingNumber](https://github.com/EyeWriting/EyewritingNumber) | D | Numerals, no licence |
| R28 | [Its paper, JNER 2017](https://doi.org/10.1186/s12984-017-0303-5) | P | Method, people with ALS |
| R29 | [Hide My Gaze, Aalto University](https://ambientintelligence.aalto.fi/projects/hide_my_gaze) | D | EOG passwords, terms of use |
| R30 | [Mendeley w7hm97cts5](https://data.mendeley.com/datasets/w7hm97cts5/2) | D | Vertical EOG |
| R31 | [J!NS MEME raw EOG on Zenodo](https://zenodo.org/records/7839052) | D | Tiredness |
| R32 | [EEGEyeNet](https://arxiv.org/abs/2111.05100) | P | **Not EOG** |
| R33 | [Consumer-grade EEG-based Eye Tracking](https://arxiv.org/abs/2503.14322) | P | **Not EOG** |

## Research

| No. | Source | Kind | Used for |
|---|---|---|---|
| R34 | [VergeIO](https://arxiv.org/abs/2507.02187) | P, preprint | People not seen in training |
| R35 | [Heliyon 2024, e35242](https://pmc.ncbi.nlm.nih.gov/articles/PMC11336459/) | P | Leaving out sessions |
| R36 | [Review of EOG interfaces 2000–2020](https://pmc.ncbi.nlm.nih.gov/articles/PMC9269776/) | P | Overview |
| R37 | [Review in Sensors 2019](https://doi.org/10.3390/s19122690) | P | Overview |
| R38 | [NeuroKit2, source code for EOG](https://github.com/neuropsychology/NeuroKit/tree/master/neurokit2/eog) | C | Pass bands, blink search |
| R39 | [EOGERT](https://github.com/bwrc/eogert) | C | Method for saccades and blinks |

Earlier sources of the project are in the [evidence register](RESEARCH_EVIDENCE_REGISTER.md).

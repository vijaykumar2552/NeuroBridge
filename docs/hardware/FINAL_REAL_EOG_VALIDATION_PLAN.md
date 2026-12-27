# Plan for the first real EOG validation

**Status: BLOCKED. Nothing in this plan has been done.** No electrodes go on a person until the manufacturer has confirmed electrical safety in writing and everything in part 1 is ticked.

So far a real NPG Lite has only sent raw data by USB, without electrodes. That shows that the connection works. It shows nothing about eye signals.

Numbers of trials and durations marked **(P)** are proposals of this project, not manufacturer figures or scientific limits. The supervisor may change them **before** the first session. This plan gives no electrode positions and no signal limits on purpose.

## 1. Hardware safety: all must be true

| # | Condition | Evidence | Done |
|---|---|---|---|
| 1.1 | The manufacturer confirms in writing that EOG on a person is allowed and electrically safe, and names the exact setup | Letter or e-mail, kept by the supervisor | ☐ |
| 1.2 | The approved power source is written down: battery type, no charging | From 1.1 | ☐ |
| 1.3 | The manufacturer's rule for USB is written down. Project rule in any case: **no USB cable and no charger while electrodes are on a person** | From 1.1 | ☐ |
| 1.4 | The manufacturer has confirmed Bluetooth on battery as the setup. Bluetooth alone is **not** proof of safety | From 1.1 | ☐ |
| 1.5 | Board, playmate and firmware are the ones named in 1.1, with versions noted | Photo of the print, firmware file name | ☐ |
| 1.6 | Electrode type, cables, inputs, reference and skin preparation come from the manufacturer | Document and date | ☐ |
| 1.7 | A person with experience in biosignal recording supervises and has reviewed 1.1 to 1.6 | Name kept outside the project files | ☐ |
| 1.8 | The volunteer is an informed adult who agreed, can stop at any time, and does not depend on the system. Ethical approval is obtained where the institution requires it | Signed form, kept outside the project files | ☐ |
| 1.9 | Stages A to D of the [connection plan](NPG_LITE_PHYSICAL_VALIDATION_PLAN.md) and stage 1 of the [measurement plan](NPG_LITE_PHYSICAL_TEST_PLAN.md) passed, with nobody connected | Filled-in tables | ☐ |

If the answer in 1.1 is general, incomplete or missing, the plan stays blocked. Silence is not permission.

### What the manufacturer publishes

Read between 2026-12-24 and 2026-12-26. Check again before use.

| Topic | Published | Missing |
|---|---|---|
| Use | The [NPG Lite page](https://docs.upsidedownlabs.tech/hardware/bioamp/neuro-play-ground-lite/index.html) names EOG | A safety standard or test for it |
| Medical status | "BioAmp Hardware is not a medical device and cannot serve as a diagnostic tool, as it lacks the necessary medical certifications." ([FAQ](https://upsidedownlabs.tech/faqs/)) | – |
| Protection | "On-board patient & USB ESD protection" (NPG Lite page) | Isolation. Protection against static discharge is not isolation |
| Power | "USB-C or LiPo battery" and "There is no polarity protection" (NPG Lite page) | Approved batteries |
| On-body use | "Keep electrode leads disconnected while the board is connected to a laptop on charge or being programmed over USB. Use battery power for on-body recordings." ([Chords-Web](https://github.com/upsidedownlabs/Chords-Web)) | A statement that battery use is electrically safe |
| Electrodes | [Kit guide](https://docs.upsidedownlabs.tech/kits/npg-lite-kits/npg-lite-beast/index.html), [skin preparation](https://docs.upsidedownlabs.tech/guides/usage-guides/skin-preparation/index.html) | Signal direction |
| Signal | 500 samples per second ([firmware](https://github.com/upsidedownlabs/Chords-Arduino-Firmware)) | Gain, input range, frequency limits, resting value |

**Warning:** the kit guide places the electrodes before the USB step. Do not follow that order.

### Setting up

1. Unplug USB and charger from the board, and keep them out of reach.
2. Check battery, plug and cables. Stop at damage, heat or swelling.
3. Switch the board on, connect by Bluetooth, and check without a person that data arrives and none is lost.
4. Switch the board off.
5. The supervisor places the electrodes as the manufacturer describes, and connects them only to the inputs the manufacturer names.
6. Switch the board on and connect by Bluetooth. Leave eye control off.

### Shutting down

1. Stop and **download** the recording.
2. Switch the board off.
3. Remove the electrodes from the person, then the cables from the board, and look at the skin.
4. Only then connect a charger or USB.

**Stop at once** at pain, tingling, heat, smell, irritated skin, a damaged battery, or when the volunteer wishes. Switch off the board first.

## 2. Session 1: record only

Eye control stays off and nothing is calibrated. The aim is to see whether there is an eye signal at all.

| # | Record | Write down |
|---|---|---|
| 2.1 | Resting baseline, looking at one point, 2 minutes (P) | Resting value and range of each channel, in counts |
| 2.2 | The same with closed eyes, 1 minute (P) | Difference from 2.1 |
| 2.3 | Signal quality in the app | Its rating, and what the supervisor sees |
| 2.4 | Noise and disturbances: talking, chewing, moving the head, touching a cable, each 30 s (P) | What each looks like |
| 2.5 | Mains hum, with "Remove mains hum" at 50 Hz, then off, in separate recordings | Setting and difference |
| 2.6 | Look left, right, blink on spoken request, 10 each (P) | Which channel reacts, in which direction, and whether it repeats |
| 2.7 | Drift: rest for 10 minutes (P) | Change of the resting value |
| 2.8 | Repeat 2.6 | Channel consistency over the session |

For each recording also note: duration, samples received, lost and malformed, measured rate. Export each as CSV at once, open the file, and compare its length with the duration.

**Go on only if** the supervisor sees clear, repeatable changes in 2.6 that are absent in 2.1. Otherwise find the reason first. The app's "Good signal" is not enough.

## 3. Session 2: single movements

First decide with the recordings of session 1 whether the calibration limits fit; they were never checked with real signals. Unwanted commands are known from simulated signals (see [known issues](../FINAL_KNOWN_ISSUES.md)). If limits change, test on **new** recordings.

A second person gives each request and writes down what the volunteer really did. Requests come in random order prepared beforehand.

| # | Test | Trials |
|---|---|---|
| 3.1 | Single intentional blink | 20 (P) |
| 3.2 | Double intentional blink | 20 (P) |
| 3.3 | Look left, and back | 20 (P) |
| 3.4 | Look right, and back | 20 (P) |
| 3.5 | "Do nothing", mixed in between | 20 (P) |
| 3.6 | Natural blinking at rest | 10 minutes (P) |
| 3.7 | Reading text aloud and silently, narrow and wide lines | 10 minutes (P) |
| 3.8 | Talking and small head movements | 5 minutes (P) |
| 3.9 | Long looks to one side | 10 per side (P) |

In 3.6 to 3.9 every command is a false trigger.

## 4. Session 3: the application

Only if the supervisor accepts the results of part 3. Write down the largest acceptable number of false triggers **before** this session. Keep mouse and another way to call for help within reach.

| # | Task | Success |
|---|---|---|
| 4.1 | READ: open a text, start, stop | Done without mouse or keyboard |
| 4.2 | WRITE: write a given short word and speak it | Right word; time and corrections noted |
| 4.3 | HELP: choose a request and confirm | Spoken only after the confirmation |
| 4.4 | HELP: choose, then **do not** confirm | Nothing is spoken |
| 4.5 | Confirmation: blink once when asked | Nothing is confirmed |
| 4.6 | Rest on each screen for 5 minutes (P) | Every command is noted; nothing is spoken |
| 4.7 | Poor signal: switch the board off, then on, and reconnect | "No signal" or "No data"; no command; eye control stays off until switched on |

Do not loosen electrodes on purpose to make the signal poor.

## 5. Evaluation

For each movement type, one request is one trial:

| Name | Meaning |
|---|---|
| True positive (TP) | The requested movement was made and recognised as that movement |
| False negative (FN), "missed" | It was made, but nothing or another movement was recognised |
| False positive (FP) | This movement was recognised although it was not made |
| True negative (TN) | It was not made and not recognised. Count only trials, never empty time |

A wrong movement counts as FN for the movement made and as FP for the one recognised.

| Result | How |
|---|---|
| Found | TP / (TP + FN) |
| Correct among the recognised | TP / (TP + FP) |
| False triggers | Number per minute, for parts 3.6 to 3.9 |
| Latency | From the end of the movement in the recording to the command: middle value and longest |
| Repeatability | The same test twice in one session |
| Between sessions | The same test on another day, with new electrodes and a new calibration |

Always give the counts beside a percentage ("17 of 20"). One volunteer shows that something is possible, not how well it works for others. Report every session, also failed ones, and trials left out with the reason.

### Trial sheet

| Session | Trial | Requested | Really made | Recognised | Latency (ms) | Remark |
|---|---|---|---|---|---|---|
| | | | | | | |

### Session sheet

Date, code of the volunteer (no name), board, playmate, firmware, app version, battery, electrode type, settings, calibration profile, file names.

## 6. Data and claims

- Recordings of a person are health-related data. Keep them encrypted, outside the project folder, under a code. Never put them in the repository.
- The volunteer can ask for deletion.
- Passing this plan is a first technical result with one person. It is no proof of medical benefit, safety, or success for people who depend on such a system.

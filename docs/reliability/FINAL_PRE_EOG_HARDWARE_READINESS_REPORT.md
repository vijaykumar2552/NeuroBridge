# Final readiness report before the first EOG recording

| | |
|---|---|
| Date | 2026-12-26 |
| **Decision** | **BLOCKED — HARDWARE SAFETY OR SOFTWARE REQUIREMENTS NOT MET.** |
| Electrodes on a person | **BLOCKED** |
| Tests of the board without a person | Possible now, see [section 10](#10-exact-next-steps-for-physical-testing) |
| Changed by this audit | Nothing. This report is the only new file |

> **Update, 2026-12-26.** With your approval, defects 1 to 7 have been fixed in the software: [fix report](SEVEN_DEFECT_FIX_REPORT.md). **The decision has not changed.** Electrodes on a person stay **BLOCKED**, because electrical safety is still not confirmed. Apart from notes marked "Update", this report describes the state before the fixes.

**How to read the evidence.** "Real board" means your NPG Lite over USB on 2026-12-25, with nobody connected. "Artificial" means a program that imitates a board or a person. Artificial results show how the software behaves. They say nothing about real eyes. So far, no eye signal has been recorded with NeuroBridge.

## 1. Executive summary

The real board delivers its raw data to NeuroBridge reliably over USB. NeuroBridge is still not ready for electrodes on a person, for two separate reasons.

**Safety is not established.** No document of the manufacturer confirms that the board is electrically safe with electrodes on a person. Our rules allow only battery with Bluetooth. That arrangement has never run with your board, and it needs different firmware from the one installed now.

**Calibration has defects that would appear with real eyes:**

1. It fails when the resting level of the signal is not close to the middle of the converter range.
2. It does not notice reversed directions. "Look left" then acts as "right", and the result is still rated "Clear".
3. It can be started over USB, although electrodes and USB must never be used together.
4. A result rated "Too noisy" can be saved and used.

**What is confirmed:**

- The three earlier reliability fixes work.
- Without a calibration made with the connected device, no eye movement becomes a command.
- Live, recorded and simulated signals were never mixed up.
- All 146 unit tests pass. All 73 Chrome tests passed in the second complete run. In the first run one failed because of its timing (section 6).

A pure recording, with eye control off, needs no calibration, so defects 1 to 4 would not affect it. Safety blocks it all the same.

## 2. Complete subsystem inspection

| Subsystem | Result | Main point |
|---|---|---|
| Connection and NPG Lite protocol | Works with the real board over USB | The parser matches the manufacturer's firmware source. Bluetooth: artificial device only |
| Acquisition and channels | Works | 120 choices of inputs and directions, 36,000 exported samples: all values and times exact |
| Filtering | Works as designed | Mains filter 50 or 60 Hz, 20 Hz low-pass. Never checked on real EOG |
| Calibration | **Defects 1 to 4, 13** | See section 7 |
| Calibration validity | Works | Any relevant change blocks commands (section 3) |
| Gesture recognition | Works with artificial eyes, **defects 6, 8, 9** | See section 5 |
| Command gate | Works | Refuses without calibration, with poor quality, from recordings, and while calibrating |
| READ | Works, **defect 9** | Reading wide lines may itself cause commands |
| WRITE | Works | "Speak" and "Clear" ask first. This question can be switched off in the settings |
| HELP | Works | Always needs a second movement. Waiting never triggers speech |
| Recording and playback | Works, **limits in 11** | A replay never controls the app |
| Storage | Works | Failures are tracked for each record |
| Diagnostics | Works, **defects 5, 10** | Silence is shown on the Device screen only |
| Control Center | Works | Two texts are out of date (17) |
| Accessibility | Automated checks pass | Not tested: screen reader, real phone, people who would use it |
| Error handling | Works with artificial devices | A lost connection never falls back to the simulator |

## 3. Three-defect fix verification

I repeated these checks with my own programs and random input, not with the project's test cases. All three fixes hold.

| Fix | Own check | Result |
|---|---|---|
| Calibration becomes invalid after a relevant change | 5 changes of input or direction and 2 of the mains filter, 12 eye movements each | 0 commands, with a reason shown. After changing back: 12 of 12 again |
| | 5 unsuitable profiles: no channels, no conditions, made on the simulator, other rate, other unit | All refused |
| Lost samples are counted from the board's counter | 200 random USB streams with 340,676 samples left out | Count and position exact in all 200 |
| | 60 random Bluetooth streams with missing packets | Exact in all 60 |
| | Page frozen for 0.3, 0.9 and 2.5 s, data delivered late | 0 lost, all 4,350 samples received |
| Storage warning names what is not stored | 5,000 random saves into a store that was often full | The warning was right every time |

**Limit of the counter.** It runs from 0 to 255. A hole of up to 254 samples (0.5 s) is counted. A longer one cannot be counted, but is reported as "may be missing". In an extreme test, holes were hidden inside a single delivery, as when the page hangs. The count was then wrong in 33 of 200 streams.

The later locks also hold. While recording, direction and mains filter cannot be changed.

## 4. NPG Lite integration findings

### 4.1 What the USB test of 2026-12-25 shows

I checked the exported file, not only its summary.

| Point | Finding |
|---|---|
| Reply of the board | `NPG-LITE-6CH`, USB chip 303A:1001 |
| Samples | 37,232 in 74.5 s, which is 499.6 per second |
| Completeness | The first and last time stamps allow exactly 37,232 samples. None is missing |
| Interruptions, unreadable data | 0 and 0 |
| Attempts | Three failed before the right firmware was installed, the fourth worked |

It does **not** show:

- **an eye signal.** The inputs were open. Such values are noise;
- which input belongs to which eye signal, or how large an eye signal is;
- **how a pulled cable is handled.** The file was saved while the board was still sending;
- the present program version. It was changed three times after this test.

By the project's own [verification matrix](../hardware/HARDWARE_VERIFICATION_MATRIX.md), Windows detection and board communication are therefore **PARTIALLY VERIFIED**. A list of ports before and after plugging in is missing, and so is a second report after pulling the cable.

### 4.2 Required behaviour

| Situation | Result | Tested with |
|---|---|---|
| Six channels | Correct | Real board and artificial |
| Damaged or incomplete data | 592 places with missing bytes in 300,000 frames: no invented value was accepted | Artificial |
| Connection lost | "No source", no commands, eye control off after reconnecting | Artificial. **Real board: NOT TESTED** |
| Board connected but silent | **Defect 5** | Artificial |
| Wrong sample rate | **Defect 10** | Artificial |
| Late data | **Defect 7** | Artificial |
| Choice of channels | Correct. The direction must be measured, see 4.3 | Artificial |
| Labels live, recorded, simulated | Correct everywhere, also after export and re-import | Artificial |
| Bluetooth | Streams are read correctly | Artificial. **Real board: NOT TESTED** |

### 4.3 Directions are probably reversed by default

The manufacturer's [EOG guide](https://docs.upsidedownlabs.tech/kits/npg-lite-kits/npg-lite-beast/index.html) says where + and − belong. The front of the eye is electrically positive. Together this suggests that looking right and blinking move the lines **down**. NeuroBridge expects both to move **up**.

This is a conclusion, not a measurement, because the behaviour of the amplifier is not published. In the artificial test with both pairs this way round:

- left and right were exchanged in 20 of 20 looks;
- no blink was recognised.

"Reverse direction" on the Device screen corrects this. It must be checked on the chart before any calibration.

## 5. EOG processing readiness

**Nothing in this section has been tested with real eyes.**

The artificial person looks 200 counts to each side for 0.45 s, blinks with 330 counts for 0.15 s, and rests exactly in the middle of the converter range. These numbers are assumptions. Real ones are unknown.

### 5.1 Required abilities

| Requirement | Artificial result |
|---|---|
| Tell movements from noise | 0 commands in 22 minutes of rest with a good calibration |
| Intentional movements | Left, right, blink, double blink: 10 of 10 each |
| Ignore natural blinks | Ignored if clearly smaller **or** shorter than intentional ones. At 70 % of the size and 80 % of the duration, 20 of 20 became commands |
| Baseline drift | Even drift up to 50 counts per second: 39 of 40 movements recognised. From 100: almost none, but no wrong command. With waves of ±100 counts every 3 s: 29 of 40, and **1 wrong command** |
| Poor signal | Blocked at "Poor". At "Fair" more certainty is required |
| Reject unclear movements | Diagonal looks, looking down, blinking while looking aside: 0 commands in 100 tries. A quick look up as large as a blink counts as a blink |
| No unintended commands | **Not reached**: defects 6 to 9, and the drift result above |
| Calibration required first | Yes, without exception |

### 5.2 Assumptions and fixed values nobody has validated

| Value | Place |
|---|---|
| Threshold at 56 % of a look and 60 % of a blink, at least 3 or 3.5 times the noise | [gestureCalibration.ts:345](../../src/utils/gestureCalibration.ts#L345) |
| Smallest thresholds 20 and 30, smallest blink peak 40, noise limit 22 | [gestureCalibration.ts:532](../../src/utils/gestureCalibration.ts#L532), [:271](../../src/utils/gestureCalibration.ts#L271) |
| Certainty: weights 0.45, 0.30, 0.25, minimum 0.58 | [gestureCalibration.ts:663](../../src/utils/gestureCalibration.ts#L663) |
| Blink duration 0.75 to 2.5 times the calibrated one | [gestureCalibration.ts:413](../../src/utils/gestureCalibration.ts#L413) |
| Segment limits: opens at 50 %, closes at 35 %, longest 2.4 s | [streamingRecognizer.ts:35](../../src/engine/streamingRecognizer.ts#L35) |
| All limits for "Good", "Fair" and "Poor" | [quality.ts:21](../../src/engine/quality.ts#L21) |

The fixed limits were chosen for microvolts, but the board delivers converter counts. Looks of 40 counts or more were recognised, looks of 20 were not.

## 6. Test results

| Check | Result |
|---|---|
| Type check | Passed, 0 errors |
| Unit tests | **146 of 146** passed, 0 skipped |
| Chrome tests, first complete run | **72 of 73** passed, 1 failed |
| Chrome tests, second complete run | **73 of 73** passed |
| Console during the second run | No errors and no warnings |
| Production build | Passed, identical to the existing `dist` folder |
| Synthetic benchmark | All 22 rows as stored |

The first run used the project's test program unchanged. It reports console errors but not warnings. For the second run I used a copy outside the project that also reports warnings.

**The failed test** is "touch: smallest phone with the largest text and controls". Repeated six times at once, it passed five times. The cause is known:

- After opening, Read scrolls smoothly to the current sentence for about 0.4 s.
- The test pressed the menu button during that time. The page moved 30 pixels between press and release, so the click missed.
- Signal and command code are not involved. The test should wait until the page is still. I did not change it.

**Not executed:** anything with electrodes or a person, the present version with the real board, real Bluetooth, screen readers, real phones, and browsers other than Chrome.

## 7. Remaining defects and limitations

None of these was fixed, because this mission allows no changes. All were found with artificial signals or by reading the code.

### 7.1 Must be fixed before eye control with a person

**Update: fixed on 2026-12-26**, tested with artificial data only. The findings are kept as they were.

**1. Calibration measures from zero instead of from the resting level.** It takes the largest distance from the middle of the converter range as the size of a movement. If the signal rests further from the middle than about half a look, one threshold collapses to about 3 counts.

- Resting level 40 counts from the middle, or 100 below it: works. 100 above it, or 300 and more on either side: 0 of 40 movements recognised, while the header says "Good signal".
- The open inputs of your board were about 790 counts below the middle at the start and about 760 above it at the end. Where they rest with electrodes is unknown.
- Place: [gestureCalibration.ts:263](../../src/utils/gestureCalibration.ts#L263).
- Proposal: measure each movement from the resting level of the same step. The manufacturer's own [EOG example](https://docs.upsidedownlabs.tech/software/chords/chords-python/index.html) also uses a running baseline.

**2. Calibration does not check the direction.** With the left/right pair exchanged, the result was "Clear" without a warning. Afterwards left acted as right in 10 of 10 looks, and the other way round.

- Place: [gestureCalibration.ts:340](../../src/utils/gestureCalibration.ts#L340). Only the size is used, not the sign.
- Proposal: require left, right and blink to point the expected way, and otherwise offer "Reverse direction".

**3. Calibration over USB is possible.** The Device screen blocks its button and says calibration is offered only for Bluetooth on battery. The Calibration screen in the menu does not block it and does not mention USB. An [earlier report](../hardware/PHYSICAL_USB_VALIDATION_REPORT.md) calls this "now blocked", which is true for that one button only.

- Place: [CalibrationView.tsx:72](../../src/components/CalibrationView.tsx#L72).
- Proposal: one shared rule that blocks calibration and eye control over USB.

**4. Unusable calibrations are accepted.** With an artificial board and no eye movements the result was "Too noisy" with four warnings. "Save and use" still worked, and eye control could be switched on.

- With such calibrations, 140 minutes of artificial noise produced 6 false commands. The quality check held back the rest.
- Proposal: do not allow "Too noisy" results, or steps without a movement, for a real device.

**5. "Good signal" stays when the board falls silent.** Four seconds after the data stopped, the header still said "Good signal", on the Device screen and in Write. Only the lower part of the Device screen reported the silence. No false command follows, but the person cannot see that eye control has stopped working.

- Place: [pipeline.ts:106](../../src/engine/pipeline.ts#L106). Quality is only updated when data arrives.
- Proposal: show "No data" and pause eye control after a short silence.

**6. Two short natural blinks count as a deliberate double blink.** A single blink that is too short is ignored. For two in quick succession the duration is not checked. At 70 % of the size and half the duration of an intentional blink, 10 of 10 pairs became a "double blink". That command leaves the screen, or confirms an open question in Help and Write.

- Place: [streamingRecognizer.ts:330](../../src/engine/streamingRecognizer.ts#L330).
- Proposal: check the duration of both blinks.

**7. Old movements act as if they were new.** After a delay in the data, a blink that began 4.6 s earlier was still carried out and reported as 0.9 s old. With a moving highlight this can choose the wrong item. Questions in Help, and for "Speak" and "Clear" in Write, limit the harm.

- Place: [engine.ts:505](../../src/engine/engine.ts#L505).
- Proposal: measure the real delay and drop commands that are too old.

### 7.2 Must be measured on real EOG, may need a fix

**8. A long look may give a second, opposite command.** Many amplifiers let a steady signal sink back to zero. The way back then looks like an opposite movement.

| Lower frequency limit of the amplifier | Look held 0.45 s | Look held 1 s or longer |
|---|---|---|
| none or 0.05 Hz | Correct | Correct. Without any limit, a 3 s look is refused |
| 0.5 Hz | 7 of 12 recognised | **Two opposite commands, 24 of 24** |
| 1.6 Hz | Correct | **Two opposite commands, 24 of 24** |

The NPG Lite's limit is not published.

**9. Reading may cause commands.** The eyes move along each line and jump back. If a line is at least 80 % as wide as a calibrated look, 24 lines produced 12 to 20 "left" or "right" commands. In Read, these change the sentence. Up to 60 % there were none.

### 7.3 Should be fixed

| # | Defect or limit | Effect |
|---|---|---|
| 10 | A wrong sample rate is shown but not judged | At a true rate of 250 or 1,000 per second, times are wrong by a factor of 2 and some blinks are missed. No warning. Your board is fine with 499.6 |
| 11 | A recording keeps 2 of the 6 inputs, and neither lost samples nor the connection type. Five recordings are kept, in memory only | Closing the page deletes them without a question. **Export at once** |
| 12 | Fixed limits in microvolts are applied to counts | Very small signals are never recognised. One explanation text would say "μV" for counts |
| 13 | Calibration uses one try per movement, never measures natural blinks, and has no check at the end | One bad try sets the limits for everything after it |

### 7.4 Minor

| # | Point |
|---|---|
| 14 | One Chrome test depends on timing (section 6) |
| 15 | Holes of 255 samples or more are reported, not counted (section 3). A code comment gives the limit as 255 instead of 254 |
| 16 | Live samples carry the internal mark "SIMULATED" inside the calculation. It is never shown or stored |
| 17 | Texts from before the USB test: the [Device screen](../../src/components/DeviceView.tsx#L43) and [Advanced Settings](../../src/components/advanced/ConnectionSection.tsx#L50) say no real board was tested. Seven documents still say "NOT TESTED" or "BLOCKED" for USB: verification matrix, USB validation report, USB test sheet, final hardware readiness, project status, known issues, demo guide |
| 18 | The [physical test plan](../hardware/NPG_LITE_PHYSICAL_TEST_PLAN.md) does not require the manufacturer's safety confirmation before stage 2. Its step 2.1 accepts resting levels from 1500 to 2600, where today's calibration would often fail |

## 8. Open-source comparison

Read on 2026-12-26. No code was copied and nothing was installed.

| Topic | BrainFlow | OpenBCI GUI | NeuroKit2 | NeuroBridge |
|---|---|---|---|---|
| Purpose | Reads many boards | Records and displays | Analyses finished recordings | Live control |
| NPG Lite | Not in its list | No | Not applicable | Yes |
| Recording | All channels, packet number, computer time, markers | All channels, raw | Not applicable | 2 inputs, time from the counter, markers |
| Lost data | Packet number is stored | Percentage over time, with a notification | Not applicable | Exact up to 254 in a row, message for more |
| Signal check | Left to the program that uses it | Warns at 75 % and 90 % of the range, contact check on supported boards | None live | Seven checks, no contact check |
| EOG | None | None | Vertical channel only: filter 0.25 to 7.5 Hz, blinks must point up | Left, right, blink, double blink |

**Worth adopting later, as ideas only:** store all channels with packet number and computer time (BrainFlow), show the loss over the last seconds (OpenBCI), and compare the shape of a blink with a sample (NeuroKit2).

**Licences.** BrainFlow, OpenBCI GUI and NeuroKit2 use the MIT licence. Reuse would be possible with their copyright notice.

**The manufacturer's own communication app** [M2W](https://github.com/upsidedownlabs/M2W) works with the NPG Lite by Bluetooth. It uses only double and triple blinks, never a single one. That avoids much of the natural-blink problem and is worth considering. Its licence is GPL-3.0, so its code must not be copied into NeuroBridge without accepting that licence.

## 9. Hardware safety assessment

### 9.1 What the manufacturer states

| Statement | Source |
|---|---|
| "Keep electrode leads disconnected while the board is connected to a laptop on charge or being programmed over USB. Use battery power for on-body recordings." | [Chords-Web](https://github.com/upsidedownlabs/Chords-Web) |
| "On-board patient & USB ESD protection" | [NPG Lite page](https://docs.upsidedownlabs.tech/hardware/bioamp/neuro-play-ground-lite/index.html) |
| "There is no polarity protection." (battery connector) | same page |

Protection against static discharge (ESD) is **not** electrical isolation.

### 9.2 What is missing

I found no statement about isolation between USB and electrodes, about the current that could flow through electrodes, about a safety standard, or about gain, frequency range and resting level.

**One instruction is dangerous if followed literally.** The [kit guide](https://docs.upsidedownlabs.tech/kits/npg-lite-kits/npg-lite-beast/index.html) places the electrodes in step 3 and connects the laptop by USB in step 4. That contradicts the manufacturer's own warning above. Firmware must be installed first, with no electrodes connected.

### 9.3 Is a safe, isolated arrangement supported?

| Part | State |
|---|---|
| Software for Bluetooth | Present, tested with an artificial device only |
| Board on battery with Bluetooth | Offered by the manufacturer, but needs the Bluetooth firmware. Your board has the USB firmware |
| Confirmed electrically safe on a person | **No document found** |

Battery and Bluetooth remove the cable to the computer. That alone does not prove safety. A charger can be plugged in by mistake, and nobody has stated what happens in a fault.

**Result: safety cannot be established. Electrodes on a person are BLOCKED.**

### 9.4 Rules that stay in force

- Never connect electrodes to a person while USB or a charger is connected.
- Never connect electrodes directly to a pin of the ESP32.
- Do not change the battery wiring. Check its polarity before plugging in.
- Electrode positions come only from the manufacturer or the supervising expert, not from this project.
- Nobody may depend on NeuroBridge to call for help.

## 10. Exact next steps for physical testing

### Step A: repeat the USB test, nobody connected (you, about 20 minutes)

Take **all electrode cables out of the board**. Then, in PowerShell:

```powershell
Set-Location "$HOME\Downloads\neurobridge-*system"
npm.cmd run dev
```

Open `http://localhost:3000` in Chrome.

| # | Do | Pass when |
|---|---|---|
| A1 | **Device**: tick the safety line, then **Connect by USB** | "Live device" appears, and after a few seconds 495 to 505 samples per second |
| A2 | **Advanced Settings > Connection Diagnostics > Start diagnostics**, wait 60 s | About 30,000 samples, 0 missing |
| A3 | Leave it running for 10 minutes | About 300,000 samples, less than 0.1 % missing |
| A4 | Press **Record signal**, wait 30 s, stop, then download the CSV on the Device screen | The file opens and holds about 15,000 lines |
| A5 | Press **Save connection report** on the Device screen | File saved |
| A6 | Pull the USB cable | "Connection interrupted", source "No source", eye control off, no simulated signal |
| A7 | Press **Save connection report** again | Second file saved |

Send both reports and the CSV. The numbers are noise of open inputs, not EOG. **Do not start a calibration.**

### Step B: ask the manufacturer (you)

Draft, not sent to anyone:

> We would like to record EOG with an NPG Lite and a 6-channel VibZ+ playmate.
> 1. Is the board intended for electrodes on a person, and which safety test or standard covers this?
> 2. Are the electrode inputs electrically isolated from USB? If not, which arrangement do you approve?
> 3. How much current can flow through the electrodes on battery, normally and in a fault?
> 4. What are the gain, the input range, and the lower and upper frequency limits?
> 5. Which raw value should an input show at rest?
> 6. Does a positive voltage at "+" raise or lower that value?
> 7. How can we test the inputs without a person, and with which largest voltage?
> 8. Your kit guide places electrodes before the USB step, while Chords-Web says to keep them disconnected during USB. Which applies?

### Step C: software fixes, after your approval

**Update: done on 2026-12-26.** Repeat step A with the new version.

Defects 1 to 7, each with its own test. Defects 1, 2, 4 and 6 change calibration or recognition. Earlier missions excluded that, so they need your explicit approval.

### Step D: Bluetooth without a person (you, after A)

1. Install the manufacturer's Bluetooth firmware. This replaces the USB firmware and is your decision. Follow the [firmware recommendation](../hardware/NPG_LITE_FIRMWARE_RECOMMENDATION.md).
2. Unplug USB, check the battery polarity, and switch the board on by battery.
3. Follow stage D of the [validation plan](../hardware/NPG_LITE_PHYSICAL_VALIDATION_PLAN.md).

### Step E: first recording of a person, only when everything is true

- [ ] Steps A and D passed.
- [ ] The manufacturer or a qualified person has confirmed electrical safety **in writing** for exactly this arrangement.
- [ ] A person experienced in biosignal recording supervises.
- [ ] The volunteer is an informed adult who agreed, and does not depend on the system.
- [ ] Battery only. No USB, no charger.

**The first session should only record:** eye control off, no calibration. It should answer what this audit could not: resting level, size and direction of each movement, drift, what happens during a 3 s look, and how natural blinks differ from intentional ones. Eye control comes later, after the fixes and after these values have been used to check them.

## 11. Final readiness decision

**BLOCKED — HARDWARE SAFETY OR SOFTWARE REQUIREMENTS NOT MET.**

| What is missing | Who |
|---|---|
| Confirmation of electrical safety with electrodes on a person | Manufacturer or a qualified person |
| Battery and Bluetooth proven with the real board, without a person | You |
| USB test of the present version, including a pulled cable | You |
| Fixes for defects 1 to 7, before any calibration or eye control | Development, after your approval. **Update: done**, not yet tried with the board |
| Supervision and consent | You |

This is not a judgement that the board is unsafe or that NeuroBridge does not work. It means that the evidence for a safe first recording does not exist yet.

**Confirmed for this audit:** no electrodes, no human test, no change to firmware, source code, settings or packages, no Git operation, no backup touched. Every other project file has the same SHA-256 checksum as before.

## Sources

- Manufacturer: [NPG Lite](https://docs.upsidedownlabs.tech/hardware/bioamp/neuro-play-ground-lite/index.html), [6-channel kit](https://docs.upsidedownlabs.tech/kits/npg-lite-kits/npg-lite-beast/index.html), [firmware source](https://github.com/upsidedownlabs/Chords-Arduino-Firmware) (commit `8562ae8`), [Chords-Web](https://github.com/upsidedownlabs/Chords-Web), [Chords-Python](https://docs.upsidedownlabs.tech/software/chords/chords-python/index.html), [M2W](https://github.com/upsidedownlabs/M2W)
- [BrainFlow](https://github.com/brainflow-dev/brainflow) and its [data format](https://brainflow.readthedocs.io/en/stable/DataFormatDesc.html)
- [OpenBCI GUI](https://github.com/OpenBCI/OpenBCI_GUI) and its [packet loss counter](https://github.com/OpenBCI/OpenBCI_GUI/blob/master/OpenBCI_GUI/PacketLossTracker.pde)
- [NeuroKit2](https://github.com/neuropsychology/NeuroKit) and its [EOG functions](https://neuropsychology.github.io/NeuroKit/functions/eog.html)

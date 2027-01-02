# Hardware readiness for real EOG

2026-12-28. **Hardware: PARTIALLY READY. Electrodes on a person: SAFETY BLOCKED.**

USB data from the real board works. Bluetooth, which the first recording needs, has never run on it. The manufacturer has not confirmed electrical safety.

## 1. Evidence stage reached

| Stage | State | Evidence |
|---|---|---|
| HARDWARE DETECTED | **Reached**, USB | 2026-12-27: USB number `303A:1001`, reply `NPG-LITE-6CH` |
| RAW DATA ACQUIRED | **Reached**, USB | 41,220 samples in 83 s, 0 lost, 0 malformed. 2026-12-25: 68,018 in 136 s, after three failed attempts |
| SIGNAL QUALITY VERIFIED | NOT ATTEMPTED | No known input signal was ever applied |
| EOG MOVEMENT IDENTIFIED | SAFETY BLOCKED | – |
| ACTION VALIDATED | SAFETY BLOCKED | – |

No electrodes were attached. Changing numbers from open inputs are not eye signals. Windows shows two more connections, the last on 2026-12-29 until 23:29, but NeuroBridge has no log of them. On 2026-12-30 the board was not connected: [USB diagnosis](hardware/USB_DETECTION_DIAGNOSIS.md).

## 2. Parts at hand

| Part | Needed for the first recording? |
|---|---|
| NPG Lite | Yes |
| Playmate with the electrode connector (VibZ+ for 6 channels) | Yes. **Not on the owner's parts list: check which one is there** |
| LiPo battery approved by the manufacturer | Yes. **Not on the owner's parts list** |
| Medico oval gel electrodes MSGLT-05 | Perhaps. Suitability for skin near the eye: **UNKNOWN**, ask the manufacturer |
| Snap lead wires | Perhaps. Fit to the board's connector: **UNKNOWN** if they are not BioAmp snap cables |
| Alcohol swab | Named in the manufacturer's skin guide. **Never near the open eye** |
| Strap, right-angle header | Not needed |
| Adafruit ESP32-S3 Feather | **Do not use.** It is another computer board, not an amplifier. Never connect electrodes to it |
| Unpopulated biopotential circuit board | **Do not use.** Without parts it does nothing, and nobody has checked it |

## 3. Path of the data, checked in the code

| Step | State | Where |
|---|---|---|
| Find the device | The person chooses the port or Bluetooth device in Chrome. The USB number is shared by many ESP32 boards, so it is reported but never trusted alone | `npgLiteConnection.ts` |
| Identify | `WHORU`; only `NPG-LITE`, `-3CH` and `-6CH` are accepted, everything else is refused by name | `channelsFromIdentity` |
| Read samples | USB and Bluetooth have **different** formats and separate readers | `SerialFrameParser`, `parseBleNotification` |
| Continuity | The board's one-byte counter. It shows up to 255 lost samples exactly; losses of whole turns are only suspected and said so. Samples that the firmware itself skips leave no trace in it | `CounterUnwrapper` |
| Time | From the counter at the nominal 500 per second. **The board sends no time and no rate** | `routeSample` |
| Channels | Two inputs chosen by the person, each can be reversed | `routeSample` |
| Raw data | Stored exactly as received, beside the filtered values | `recording.ts` |
| Pulled cable, silence, reconnecting | Reported; no command; eye control stays off afterwards | tests "hardware: …" |
| Simulated or real | Every source and recording is labelled. By USB, calibration and eye control are refused | `commandGate.ts` |

**Firmware on the board:** it answers like Chords NPG-LITE-Serial with six channels. Its version is **UNVERIFIED**, because the board does not report it. It speaks USB only; Bluetooth needs Chords NPG-LITE-BLE, which would have to be flashed. That is a decision of the owner.

**Rate:** 499.3 per second was measured by the app with the computer's clock. Nobody measured it independently.

## 4. Signal processing

Measured on 2026-12-28 with calculated input, at 500 samples per second:

| Property | Value |
|---|---|
| Filters | 50 or 60 Hz notch, can be switched off; 20 Hz low-pass |
| Delay of the filters | A step is half through after 14 ms and within 5 % after 24 ms |
| Overshoot of a step | 4 % |
| Size kept at 1, 5 and 10 Hz | 100 %, 100 %, 97 % |
| 50 Hz hum left | None with the notch, 14 % without |
| Slow drift | Followed by a resting level, not by a high-pass filter, so long looks are not distorted by one |

The delay from filters is small. Most of the time until a command comes from waiting for the movement to end: typically 88 ms, slowest 5 % 456 ms or more, in the clean simulation ([benchmarks](research/ALGORITHM_BENCHMARKS.md)).

**Not known until there are real recordings:** whether the limits for calibration and quality fit converter counts, and how often natural blinks cause commands. They were not changed, because tuning them on artificial signals could make them worse.

## 5. Tests for each situation

All use **artificial** signals or an artificial board.

| Situation | Automated test |
|---|---|
| Rest and noise | "a measurement without movements is refused, and no noise becomes a command" |
| Left, right, blinks | "simulated gestures reach the app only by being recognised in the signal" |
| Up and down, artifacts | "vertical looks, artifacts and left-right sweeps do not become commands" |
| Natural blinks, drift, head movement, muscle noise | Benchmark, false commands counted per minute, guarded by a unit test |
| Flat channel, clipping | "quality is measured from the signal: flat, clipped and missing data are all reported" |
| Interruption, silence | "a data gap resets recognition …", "a board that falls silent shows “No data” …" |
| Reconnecting | "advanced: interruption and reconnection" |
| Poor quality | "“Too noisy” cannot be used …" |
| Wrong calibration | "calibration compatibility names every mismatch", "exchanged directions are named …" |
| HELP needs two steps | "help by eye only, with confirmation and cancel" |
| WRITE speaks only after a question | "write and speak a message with blinks only" |

Known weak points, found with these tests: natural blinks during drift cause about one false command per minute, and reading wide lines or a long look can cause commands. See the [known issues](FINAL_KNOWN_ISSUES.md).

## 6. What the manufacturer publishes

Read again on 2026-12-28 in the source of their documentation (`b961563`, unchanged since 2026-12-24).

| Topic | Published | Source |
|---|---|---|
| EOG | "3-6 Channel BioAmp (ECG, EMG, EOG, EEG)" | [NPG Lite](https://docs.upsidedownlabs.tech/hardware/bioamp/neuro-play-ground-lite/index.html), Features & Specifications |
| Converter | 12 bit | Same |
| Protection | "On-board patient & USB ESD protection" | Same |
| Power | "USB-C or LiPo battery"; "There is no polarity protection" | Same, Components no. 8 |
| Horizontal EOG | "-ve cable of Channel 0 on the right side of your right eye, +ve cable on the left side of the left eye, and REF cable on the bony part at the back side of your earlobe" | [Beast kit](https://docs.upsidedownlabs.tech/kits/npg-lite-kits/npg-lite-beast/index.html), Step 3 |
| Vertical EOG | "-ve cable of Channel 0 above either of your eyes, the +ve electrode below same eye, and the REF cable on the bony area behind your earlobe" | Same |
| Both together | The same positions with channels 0 and 1, and "just 1 REF cable" | Same |
| Body recordings | "Use battery power for on-body recordings." | [Chords-Web](https://github.com/upsidedownlabs/Chords-Web), Requirements |
| Not a medical device | "cannot serve as a diagnostic tool, as it lacks the necessary medical certifications" | [FAQ](https://upsidedownlabs.tech/faqs/), read 2026-12-26 |
| Rate | 500 per second, a constant in the firmware | [Firmware](https://github.com/upsidedownlabs/Chords-Arduino-Firmware) |
| Galvanic isolation, safety standard, gain, input range, resting value, frequency limits | **UNKNOWN.** Not found in their documentation | – |

These quotations describe what is published. **They are not a permission to begin.** The kit guide places electrodes in step 3 and connects USB in step 4. Do not follow that order.

### Directions may be reversed

The app expects "right" and "blink" to move the signal **up**. With the manufacturer's positions the "+" electrode is on the left and below. From the general model of the eye, both signals would then move **down**. This is an expectation, not a measurement. Calibration detects it and names the switch **Reverse direction**. Decide it from the first recording, never by moving electrodes.

## 7. Blockers

| Blocker | What removes it |
|---|---|
| Electrical safety not confirmed | A written answer to the [inquiry](hardware/MANUFACTURER_ELECTRICAL_SAFETY_INQUIRY.md) that names the exact setup |
| Bluetooth never tested with the board | The manufacturer's recommended firmware, the owner's approval for flashing, then stage D of the [connection plan](hardware/NPG_LITE_PHYSICAL_VALIDATION_PLAN.md), nobody connected |
| Playmate and battery not identified | Read the print on both |
| No supervisor named | A person with experience in recording biosignals |

Next: [test protocol](REAL_EOG_TEST_PROTOCOL.md) · [validation report](REAL_EOG_VALIDATION_REPORT.md)

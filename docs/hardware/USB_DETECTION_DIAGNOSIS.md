# NPG Lite by USB: why there is no COM port

2026-12-30, 08:07 to 08:30. For the owner of NeuroBridge, and for anyone who meets the same problem again.

**Cause: no USB socket of this computer has the board on it.** All free sockets on the outside report "nothing connected". The board was last there on 2026-12-29 from 23:10:38 to 23:29:29 and worked. Windows then noted that it was "missing on the bus" while the computer was awake. Nothing has been connected since.

**It is not** the driver, the port number, the browser, Chords, NeuroBridge or another program. None of them can make a connected board disappear from its socket.

**What the computer cannot tell:** whether the board is unplugged, its cable is broken or has no data wires, or it has no power. These look the same from the computer's side. [Section 3](#3-what-to-check-by-hand) finds out in a few minutes.

Because the board is absent, the real signal could not be validated. Everything about it below comes from stored logs of your board.

| Mark | Meaning |
|---|---|
| **VERIFIED** | Shown by the real board, or by Windows itself |
| **SIMULATOR VERIFIED** | Tested only with artificial data |
| **UNVERIFIED** | Not enough evidence |
| **BLOCKED** | Cannot go on, or not safely |

## 1. What Windows shows

| Question | Finding | Status |
|---|---|---|
| Serial ports now | None | VERIFIED |
| Is the board under another category in Device Manager? | No. Connected are only the laptop's own Bluetooth adapter and camera | VERIFIED |
| Is there a device that could not be identified? | No, in no socket | VERIFIED |
| Devices with a fault or a missing driver | None | VERIFIED |
| Rules that block USB devices | None | VERIFIED |
| Does another program hold the port? | There is no port to hold. A port in use would still be listed | VERIFIED |
| USB number of the board | `303A:1001`, "USB JTAG/serial debug unit". This is the USB part inside the ESP32 chip; many boards share it | VERIFIED |
| Drivers | All from Microsoft and part of Windows: `usbser.inf` for the port, `winusb.inf`, `usb.inf`. **No driver has to be installed** | VERIFIED |
| Port number | COM5 on every day so far | VERIFIED |
| Socket used last | A rectangular one (USB-A), not one of the two USB-C sockets | VERIFIED |

This chip shows its COM port by itself, whatever firmware is on it, unless the firmware switches USB off or sleeps deeply. The Chords firmware for USB does neither, according to its source.

**When the board left, from the Windows log:**

| Time | What Windows wrote |
|---|---|
| 12-25, 09:00:15 | First connection, drivers installed |
| 12-25, 09:18:11 | Missing on the bus |
| 12-25, 09:46:25, 10:06:00, 10:19:00 | Fault, followed at once by a restart of the device |
| 12-25, 11:38:52 | Missing on the bus |
| 12-27, 15:40:46 | Missing on the bus, two minutes after your last log of that day |
| 12-28, 09:53:43 | Missing on the bus |
| 12-29, 23:29:29 | Missing on the bus. Not connected since |

- "Missing on the bus" is what an unplugged cable gives. A lost contact or lost power gives the same.
- The three faults on 12-25 are real, but their cause is **UNVERIFIED**. They have not come back.

**Correction:** my report of earlier today said that the board was not connected again after 2026-12-27. That was wrong. Windows shows it until 12-28, 09:53, and on 12-29 for 19 minutes.

## 2. The diagnosis tool

It needs Node and this project, no other installation. In the project folder:

| Command | What it does |
|---|---|
| `npm.cmd run usb` | Shows sockets, ports, devices and history, and judges them. About 6 seconds, longer if the computer is busy |
| `npm.cmd run usb -- --watch` | The same, then waits and shows every change. Ends when a port appears |
| `npm.cmd run usb -- --connect` | Finds the board, asks who it is, receives for 30 seconds and measures |

`--out=usb-result` saves the log, all numbers and the received bytes. `--seconds=60` receives longer. The serial number of the chip is shortened in the saved numbers.

It gives one of these answers, each with what is confirmed, suspected and unknown, and what to do next:

| Answer | Meaning |
|---|---|
| Board not detected | Nothing on any socket |
| Something is connected, but Windows cannot identify it | Usually cable, contact or power |
| USB device detected, but no COM port | With the reason Windows gives |
| COM port detected, but the connection failed | In use, gone, or another fault |
| Port opened, but no NPG Lite answered | Shows what was received instead |
| Connection established, but no valid packets | Shows how many bytes came |
| Valid packets received | Channels, rate, losses, limits of the converter |

It never calls a port "NPG Lite" because of its USB number; only the board's own answer decides. It counts the channels from the bytes instead of assuming six. It sends only what Chords sends: `STOP`, `WHORU`, `START`.

Status: the first answer is VERIFIED on this computer. The others are SIMULATOR VERIFIED, with 18 new tests. A port that Windows does not list is never tried.

## 3. What to check by hand

**No electrodes on anyone and none in the board. Do not flash anything. Do not touch the battery connection.** Unplug at once in case of heat, smell or a swollen battery.

Start `npm.cmd run usb -- --watch` and leave it visible. Do one step, wait ten seconds, and look whether a line appears.

| # | Do this | If a line appears |
|---|---|---|
| 1 | Plug the board into the rectangular socket it was in yesterday. Push both ends in fully | Done: it was unplugged |
| 2 | Is there an ON/OFF switch on the add-on board? Switch it on | It had no power |
| 3 | Take another cable, one that has copied files from a phone or a disk | The first cable is faulty |
| 4 | Try another socket, directly on the laptop, without a hub | The socket is faulty |
| 5 | Press **RESET** on the board once | The chip was stuck |
| 6 | Hold **BOOT**, press and release **RESET**, release **BOOT**. This writes nothing; RESET ends it | The firmware switches USB off or sleeps |

Also note whether any light on the board is on. If nothing appears after step 6 with a cable that is proven to carry data, the board or its power supply is probably faulty. Then ask the manufacturer.

If "connected, but it could not be identified" appears, go on with steps 3 and 4.

**As soon as a COM port appears**, run these one after the other. Close Chords and other NeuroBridge windows first. Use the port number shown:

```
npm.cmd run usb -- --connect --seconds=60 --out=usb-result
npx.cmd tsx scripts/usb-validation/compare.ts --port=COM5 --out=usb-result
```

The second one gives NeuroBridge and Chords the same bytes and lists every difference.

## 4. What the real board has shown so far

From your logs of 2026-12-25 and 2026-12-27, evaluated again.

| Question | Finding | Status |
|---|---|---|
| Firmware | Answers `NPG-LITE-6CH`. Behaves like the Chords firmware for USB: the first sample came 0.40 s after connecting on both days, and its source has a pause of exactly 0.4 s | VERIFIED as a type; the version is UNVERIFIED |
| Frame | `C7 7C`, counter, two bytes per channel, `01`. **There is no checksum.** A damaged value inside a good frame cannot be noticed | VERIFIED for the first 8 frames |
| Six channels | In the answer and in the length of the frames | VERIFIED for both days |
| Values | 12 bits. 9 of the 48 stored readings cannot occur if the firmware stretches them, as it does on an early chip version. So yours are sent as the converter gives them | VERIFIED |
| Lost by the counter, damaged | 0 and 0, in 68,018 and 41,220 samples | VERIFIED |
| Sample rate | 499.5 and 499.3 per second | VERIFIED as an average; see below |
| Time stamps | The board sends none | VERIFIED |
| Which socket is which channel | The firmware reads the converter's inputs 0 to 5 in this order | UNVERIFIED on the board |

**Six channels are not a fixed property of the board.** According to the source, the firmware looks at start which add-on is attached. It reports six only for a VibZ+, otherwise three. With another add-on, your board may answer differently.

**The counter does not prove that no sample is missing.** It counts what is sent. If the firmware is busy for a moment, it skips samples without counting them. So "0 lost" in the earlier reports says less than it seems.

There is a trace of this. On both days the total is short by nearly the same amount: 66 samples in 136 s and 60 in 83 s. A slow board would be short in proportion to the time. The same amount twice points to a single pause of about 0.12 s. Its cause is **UNVERIFIED**. The new tool finds such pauses by the clock. The explanation in my earlier report, a late first packet, was wrong: it would make the rate look higher, not lower.

## 5. NeuroBridge and Chords

| | Status |
|---|---|
| With the real board | **BLOCKED**: no board |
| With an artificial board, repeated today | SIMULATOR VERIFIED: 13 of 13 checks without a difference, 43,758 samples |

Values, channels, filters, drawing and spectrum of both programs are compared in the [validation report](REAL_NPG_LITE_USB_VALIDATION.md#4-neurobridge-and-chords-artificial-board).

## 6. Accuracy of the calculations

NeuroBridge's own code was compared with SciPy, a widely used scientific library, at 250 and 500 samples per second. This checks the calculation, not the board.

| Part | How it works | Largest relative difference |
|---|---|---|
| Counts | Used as received. No conversion to microvolts, because the amplification is unknown | – |
| High-pass 0.1, 0.5 and 1 Hz, which removes the resting level | Butterworth, second order | 2 · 10⁻¹¹ |
| Low-pass 10, 30 and 45 Hz, high-pass 70 Hz | Butterworth, second order | 2 · 10⁻¹⁴ |
| Notch 50 and 60 Hz | 4 Hz wide | 3 · 10⁻¹⁵ |
| Filters of the eye recognition | 50 Hz notch, 20 Hz low-pass | 6 · 10⁻¹⁰ |
| Spectrum, 256 to 4096 samples | Hann window, straight line removed, half overlapping | 2 · 10⁻¹⁵ |
| Amplitude of a line | Corrected for the window | 3 · 10⁻¹⁵ |
| Power of the five ranges | Lines on a limit are divided | below 10⁻¹⁴ |

- **Between packets:** filters keep their state. A test gives the same samples in bundles of different sizes and demands the same result.
- **Highest frequency:** half the sample rate. A filter that does not fit below it is left out and named.
- **Raw samples stay untouched:** tests confirm that the picture's filters change neither the received values nor the recordings nor the eye recognition.

No fault was found in these parts, so nothing was changed in them.

## 7. Changes

| File | Change |
|---|---|
| `scripts/usb-validation/windows.ps1` | New: reads sockets, devices and logs of Windows. It changes nothing |
| `scripts/usb-validation/diagnosis.ts`, `diagnose.ts` | New: judgement and the `usb` command |
| `scripts/usb-validation/diagnosis.test.ts` | New: 18 tests |
| `scripts/usb-validation/dsp-dump.ts`, `dsp-check.py` | New: comparison with SciPy |
| `scripts/usb-validation/compare.ts` | Also checks the channels in the bytes and looks for skipped samples |
| `package.json` | New command `usb`; `npm test` also runs the new tests |

The app itself was not changed: no fault was confirmed in it. Firmware, protocol, recording format, the two recorded eye channels, release folder and backups are unchanged too.

## 8. Tests

| Check | Result |
|---|---|
| Types and production build | Passed |
| Unit tests | 255 of 255, 18 of them new |
| Browser tests, Chrome | 125 of 125, twice in a row, with an artificial board |
| USB diagnosis on this computer | Ran; result "Board not detected" |
| Any test with the real board | **Not run**: no board |

## 9. Still open

1. Why the board is not on the bus: section 3.
2. Everything in the comparison with the real board.
3. The pause of 0.12 s, and the three faults of 12-25.
4. The amplification, and with it microvolts.
5. **BLOCKED:** electrodes on a person, until the manufacturer confirms the safety of this exact setup in writing.

[Output of the diagnosis](usb-validation/usb-diagnosis-2026-12-30.txt)

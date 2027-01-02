# Hardware Intelligence Centre

2026-12-30. A new screen shows what is known about the board, from the USB socket to the signal. The Signal Visualizer and the FFT Visualizer gained measuring functions.

![Overview with an artificial board](ui/hardware-centre-overview.jpg)

*Artificial test board with made-up signals, not a measurement. The warning is right: the made-up signal of the fifth input jumps.*

**Read this first**

- **The real board was not connected during this work.** Physical validation is **BLOCKED**. Everything below was tested with the simulator, an artificial board that speaks the same protocol, and an artificial Windows.
- One part did run on real hardware: the look at the USB sockets of this computer. It correctly said "Device not detected".
- The board's protocol, the recording format and the recognition of eye movements are unchanged.
- No values are in microvolts, because the board does not report its amplification.
- No electrodes were used on a person. That stays blocked until the manufacturer confirms in writing that it is safe.

## 1. What was there before

| Finding | Consequence |
|---|---|
| The Device screen could connect and count samples, but could not say why no board appears | New: eight checks from the socket to a steady stream |
| Only the command `npm run usb` could see the USB sockets | The page now gets the same facts from the local server, with the same read-only script |
| Bytes and unreadable parts were counted, but not shown over time | Counters were added beside the existing code. What it does with samples is the same |
| The page header called the noise of a board without electrodes "Good signal" | A fault. It now says "Bench signal" |
| Waveforms, filters, FFT and band power existed and had been checked against SciPy and Chords | Kept and extended, not rebuilt |

## 2. The screen

It has four areas. Above them, the state of the hardware and a chain of five facts are always in sight.

### State of the hardware

![The seven states](ui/hardware-centre-states.jpg)

| State | Means |
|---|---|
| Device not detected | Windows reports no socket with the board's USB number |
| Device detected | A chip with that number is there. Many boards share it, so it is not yet an NPG Lite |
| Connecting | The browser shows its list, or the board is being asked |
| Connected, no data | The connection is open, but nothing arrives |
| Receiving data | Samples arrive and can be read. This does not say that they measure something |
| Data quality warning | Samples arrive, and a check found something |
| Communication error | The attempt failed, or nothing that arrives can be read |

An eighth state, "Not checked", is shown when neither Windows nor the browser can tell. The page then claims nothing.

### Overview

Twelve facts about the board. Beside each one stands its origin: Windows, the browser, the board, measured, by definition of the protocol, or not known. The expected rate of 500 Hz and the measured rate are separate lines, and the measured one has its uncertainty. Values of the simulator never appear here.

### USB diagnostics

![USB diagnostics](ui/hardware-centre-usb.jpg)

- The sockets and serial ports of the computer, updated when something is plugged in
- Bytes per second during the last minute, and counters for valid, repeated and unreadable parts
- Every attempt to connect, with its duration and end
- A log with time, severity, component and message. It can be filtered, searched, copied and saved

The log contains real events only. The simulator writes nothing into it, and serial numbers are left out.

### Connection check

![Connection check](ui/hardware-centre-check.jpg)

| Step | Passed when |
|---|---|
| 1 Physical USB connection | Windows reports a device in a socket, or the port is open |
| 2 Device enumeration | It has told its USB number |
| 3 USB interface and driver | Windows has a working driver for it |
| 4 Serial port | A COM port exists |
| 5 Access to the port | The browser could open it |
| 6 NPG Lite protocol | The board answered the question who it is |
| 7 Incoming packets | Packets arrive and can be read |
| 8 Continuous acquisition | 10 seconds without a missing sample |

A step is pending, running, passed, failed or blocked. What nobody could look at is blocked, never passed. A failed step says in plain words what was seen and gives one thing to do. Nothing is flashed, reset or changed.

### Signal quality

![Signal quality with two faulty inputs](ui/hardware-centre-quality.jpg)

*Made-up faults: the second input is clipped, the third stands still.*

The last five seconds are judged twice a second. The limits are engineering choices, not clinical ones.

| Check | Warning | Fault |
|---|---|---|
| Packet integrity | Any unreadable or repeated part | 5 % unreadable |
| Sample continuity | Any missing sample | 5 % missing |
| Effective sample rate | 1 % off 500 Hz | 5 % off |
| Interruptions | A pause of more than 40 ms, or a lost connection | Nothing for more than a second |
| Channel variation | Two inputs with a correlation above 0.98 | – |
| Flatline | 250 ms without a change | Never changes |
| Clipping | Any sample at the end of the converter | 2 % of them |
| Signal range | Less than 8 steps | – |
| DC offset | Half of the way to the end | 85 % of the way |
| Mains hum | More than half of the power | – |
| Fast noise | More than half of the deviation | – |
| Sudden jump | 60 % of the range in one step, and 12 times the noise | – |

One fault is enough for "Not usable as it is", and one warning for "Something needs attention". The best result is "No fault found by these checks". There is no "good", because no check can tell whether electrodes are attached.

## 3. Architecture

```
Windows ──> local helper ──> 1 discovery ──────────────┐
                                                       ├──> Hardware Centre
board ──> 2 serial link ──> 3 parser ──> 4 samples ────┤
                                          │            │
                                          ├──> 5 processing (copies) ──> 6 pictures
                                          └──> 7 recording (raw values)
```

| Part | Where | Rule |
|---|---|---|
| 1 USB discovery | [usbDiscovery.ts](../src/hardware/usbDiscovery.ts), [usbHelper.ts](../scripts/usb-validation/usbHelper.ts) | Looks only. Opens no port |
| 2 Serial connection | [npgLiteConnection.ts](../src/device/npgLiteConnection.ts) | The only place that opens a port |
| 3 Protocol | [npgLiteProtocol.ts](../src/device/npgLiteProtocol.ts) | Unchanged |
| 4 Samples | [signalHistory.ts](../src/dsp/signalHistory.ts) | Ring of 60 seconds. Raw values are never changed; gaps stay open |
| 5 Processing | [src/dsp/](../src/dsp/), [signalQuality.ts](../src/hardware/signalQuality.ts) | Works on copies |
| 6 Pictures | [visualizer/](../src/components/visualizer/), [hardware/](../src/components/hardware/) | Read at their own pace. Samples never wait for them |
| 7 Recording | existing code | Unchanged |

**The helper** is a part of `npm run dev` and `npm run preview`. It runs the read-only script [windows.ps1](../scripts/usb-validation/windows.ps1) while the page is open. It answers only this computer and only pages of its own address, and leaves out serial numbers. A published page does not have it; steps 1 to 4 then say that nobody could look.

**All lists are limited:** 60 seconds of samples, 200 events for each source, 400 trace entries, one minute of data flow.

## 4. Signal workstation

![Signal Visualizer with markers](ui/visualizer-measure.jpg)

*Artificial test board with made-up signals.*

New beside the existing functions of the [Signal Visualizer](SIGNAL_VISUALIZER_REPORT.md):

- **Last minute at a glance.** A strip shows all inputs over 60 seconds. Drag it, or use the arrow keys, to choose the part on show
- **Pan** by dragging the paused waveform
- **Measure.** Two markers give the time between them, 1/time in Hz, and for every input the values at both, their difference, minimum, maximum, mean, deviation and peak to peak
- **Longest flat stretch** and highlighted alarms for clipped and flat inputs in the statistics

## 5. Spectrum analyser

![FFT Visualizer](ui/fft-instrument.jpg)

*Artificial test board: tones of 6 and 20 Hz, and one of 34 Hz that is switched on and off every five seconds.*

- **Five windows.** The choice changes how sharp and how exact a line is:

| Window | Good for | Tone between two lines reads low by at most |
|---|---|---|
| Hann (standard) | Most signals | 15.1 % |
| Hamming | A weak tone close to a strong one | 18.3 % |
| Blackman | A weak tone far from a strong one | 11.9 % |
| Flat top | Exact amplitudes | 0.1 % |
| Rectangular | Two tones close together; strong ones leak into all others | 36.3 % |

- **Lower and upper limit** of the frequencies
- **Peaks above the noise.** The floor is the median of the range on show; the threshold is 6 to 30 dB above it, 10 dB as standard. Up to five peaks are listed with frequency, uncertainty, amplitude and height above the floor
- **Frequencies over time.** One column every quarter of a second. Missing samples stay empty
- **Formulas and present values.** 14 quantities, each with its formula and the numbers that went into it at that moment

The bands keep their EEG names as ranges of frequency only. The screen says that they mean nothing about the brain, concentration, relaxation or mood.

## 6. Appearance, motion and access

- Fixed-width digits, thin borders and one accent colour. Colour never stands alone: every state also has a word and a symbol
- The 3D board is an illustration, drawn from simple shapes. It appears when a board is detected, and its light runs only while samples arrive. Without 3D graphics a still drawing takes its place
- With reduced motion nothing moves by itself
- Dark, light and high contrast, and widths from 320 to 1920 pixels, pass the automatic accessibility checks: [themes](ui/hardware-centre-themes.jpg), [phone](ui/hardware-centre-phone.jpg)

## 7. Tests

| Check | Result |
|---|---|
| Unit tests | **302 of 302**, 47 more than before |
| Browser tests in Chrome | 140, 15 more than before. All passed in the [final run](UI_MOTION_UPGRADE_REPORT.md#4-tests) of the next upgrade, together with its own |
| Types, production build | no errors |
| Filters and all five windows against SciPy | largest relative difference 6 · 10⁻¹⁰ |

What happened on the way:

- **The computer fell asleep** during two runs, because it was on battery and nobody touched it. The connection to Chrome broke, and the first of these runs hung for ever. The test program now ends with a clear message.
- **The first complete run had three failures.** One was a fault of the app: on the smallest phone with the largest text the overview was 9 pixels too wide. The other two came from the artificial board, which slowed down to 407 samples per second when the computer was busy. It now keeps its own clock, as a real board does. All were repaired, and the complete run was repeated.
- **A later run on the busy computer had three failures again.** One showed a second fault of the app: for a moment after pausing, the text "Stopped: … to …" still gave the time from up to half a second before. The same gap existed in the spectrum after a change of input. Both now change together with the picture, and a new check fails with the old code. The other two tests looked too rarely or in the wrong place on a slow computer; they now wait inside the page and calculate where to look.
- **The run after that had one failure.** A press on the strip of the last minute used the time of its last drawing, which could be old right after scrolling. With a stopped picture it now uses the exact time.
- **A later run had two failures without a clear reason:** two clicks had no effect. They could not be brought back in 244 repetitions. So the test program now checks that every click reaches its button and names what was hit instead. The next run had one such failure and showed its cause, a third fault of the app: after a reload the browser put back the place on the page of the *previous* screen, late and gliding. That happened in 8 of 19 reloads, and also with Back, so the page could move under a finger. NeuroBridge now does this itself, at once: 0 of 19. Back and Forward still return to the same place. Whether this also explains the first two missed clicks is not proven; they have not come back since.
- **Checking this repair** showed a fourth fault: “Skip to main content”, meant for keyboard users, left the screen and opened the Dashboard. It now stays. Both repairs have a new test that fails with the old code. In the next complete run one of these new tests failed, because it scrolled before the screen had loaded. It now waits for that.
- **Another run found** that the strip of the last minute had no name for screen readers. It has one now.
- **A stricter check of every click** also requires that the click arrives, not only that the button lies free. It showed a fifth fault of the app: opening a question near the end of a page moved everything by 24 pixels. Questions now stand outside the page and move nothing.
- **Three older tests were changed.** One expected the words "Good signal" for a USB board and now expects "Bench signal"; it also checks that the old words never appear. One compared two pictures at once and now waits for the next one. One waits for a scanned row inside the page. No test was removed.

The browser tests cover every state, all eight steps and each kind of failure, a pulled cable, the log with its filters, faults on single inputs, the 3D picture, and both visualizers. Tests with an artificial board have "artificial device" in their name.

## 8. Performance

Measured on this laptop, **on battery**, in Chrome, with six inputs at 500 samples per second:

| Screen | Pictures per second | Load of the main thread | Longest block |
|---|---|---|---|
| Overview with 3D | 60 | 26 % | under 50 ms |
| USB diagnostics | 60 | 21 % | under 50 ms |
| Signal quality | 60 | 19 % | under 50 ms |
| Signal Visualizer, 10 s, raw and filtered | 59 | 29 % | under 50 ms |
| FFT Visualizer with frequencies over time | 60 | 26 % | under 50 ms |

With the processor slowed to a quarter, the overview, the Signal Visualizer and the FFT Visualizer still reach 55 to 58 pictures per second, at 68 to 89 % load.

Memory was followed for more than two minutes on four screens. It grows for about a minute, while the 60-second buffer fills, and then stays at 10 to 12 MB. No leak was found.

The Hardware Centre loads only when it is opened: 20 kB compressed, and 3 kB for the board. The 3D library is shared with the Dashboard and loads only when a 3D picture is shown.

## 9. Hardware status

| Subject | Status |
|---|---|
| Look at the USB sockets of this computer | **VERIFIED** on the real computer: [no board detected](ui/hardware-centre-real.jpg) |
| Recognition of the real board by the Hardware Centre | **BLOCKED**, the board was not connected |
| Real channel count, rate and packet integrity on the new screen | **BLOCKED**, for the same reason |
| All states, steps, checks and counters | **SIMULATOR VERIFIED**, with an artificial board and an artificial Windows |
| Windows, filters, FFT and quality calculations | **SIMULATOR VERIFIED**, with calculated signals |
| Eye signals of a person | **BLOCKED**, electrical safety is not confirmed in writing |

Earlier sessions with the real board (`NPG-LITE-6CH`, about 499.3 samples per second) are history. The new screen does not use them as facts; it reports only what it finds itself.

## 10. Limits

- Windows only for steps 1 to 4, and only with the local server of this project.
- The packets have no checksum. A damaged number inside a packet cannot be noticed.
- The board's counter counts what it sends. Samples that its firmware skips are not reported as lost; only the measured rate can show them.
- The board does not report the version of its firmware.
- The limits of the checks were set without real eye signals and may need changes.
- The app's scientific functions are for looking. They are not a medical measurement.

## 11. Files and dependencies

**No new dependency.** Motion, three and Lucide were there before; the [licence register](open_source/THIRD_PARTY_LICENSE_REGISTER.md) is unchanged. No 3D model, template or picture from others is used.

| | Files |
|---|---|
| New | [src/hardware/](../src/hardware/), [src/components/hardware/](../src/components/hardware/), [BoardScene.ts](../src/three/BoardScene.ts), [windows.ts](../src/dsp/windows.ts), [spectrumHistory.ts](../src/dsp/spectrumHistory.ts), [overview.ts](../src/dsp/overview.ts), four parts in [visualizer/](../src/components/visualizer/), [usbHelper.ts](../scripts/usb-validation/usbHelper.ts) and [windows.ts](../scripts/usb-validation/windows.ts) |
| Counters added | [npgLiteConnection.ts](../src/device/npgLiteConnection.ts), [useNpgLite.ts](../src/device/useNpgLite.ts), [diagnostics.ts](../src/utils/diagnostics.ts) |
| Extended | [spectrum.ts](../src/dsp/spectrum.ts), [signalView.ts](../src/dsp/signalView.ts), the two visualizer screens, [index.css](../src/index.css), [vite.config.ts](../vite.config.ts) |
| Place on the page after Back and reload, “Skip to main content”, menu | [App.tsx](../src/App.tsx) |
| One button, one menu entry or one word | [Sidebar.tsx](../src/components/Sidebar.tsx), [DeviceView.tsx](../src/components/DeviceView.tsx), [ui.tsx](../src/components/ui.tsx), [SignalBar.tsx](../src/components/SignalBar.tsx), [SignalMonitorView.tsx](../src/components/SignalMonitorView.tsx), [NpgLitePanel.tsx](../src/components/NpgLitePanel.tsx) |
| Tests | [hardware.test.ts](../src/hardware/hardware.test.ts), [usbHelper.test.ts](../scripts/usb-validation/usbHelper.test.ts), [dsp.test.ts](../src/dsp/dsp.test.ts), [signalView.test.ts](../src/dsp/signalView.test.ts), [e2e.ts](../scripts/e2e.ts), [browser.ts](../scripts/browser.ts) |

## 12. The next step with the real board

1. Run `npm run dev`, open **Hardware Centre** and plug the board in by USB, without electrodes.
2. The state should change to "Device detected" within a few seconds. If not, the connection check says which step failed.
3. Choose **Connection check**, confirm that no electrodes are attached, and connect.
4. When all eight steps have passed, save the log.
5. For the comparison with Chords follow the [USB validation](hardware/REAL_NPG_LITE_USB_VALIDATION.md#9-doing-the-real-test).

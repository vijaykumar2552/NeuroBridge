# NPG Lite: what the manufacturer publishes

Read on 2026-12-24 from the manufacturer's repositories. Facts only; no code was copied (the firmware is GPL-3.0). **UNKNOWN** means that no official source was found. Later, on 2026-12-27, one board confirmed the USB name and data form; nothing else here was checked on a board.

## Sources

| Short name | Source | Version | Part used |
|---|---|---|---|
| Docs | https://docs.upsidedownlabs.tech/hardware/bioamp/neuro-play-ground-lite/index.html (source: https://github.com/upsidedownlabs/docs.upsidedownlabs.tech) | `b961563` | "Features & Specifications", "Components", "Playmates", "Project Tutorials", "Neuro-PlayGround Lite C3 (Obsolete)" |
| Kits | same site, `kits/npg-lite-kits/npg-lite-explorer`, `-ninja`, `-beast` | `b961563` | "Step 4: Upload Firmware", "Battery Connection Guide" |
| Firmware | https://github.com/upsidedownlabs/Chords-Arduino-Firmware | `8562ae8`; release v1.0.0 | `NPG-LITE-Serial.ino`, `NPG-LITE-BLE.ino`, `NPG-LITE-WiFi.ino`, README "Supported boards" and "Prebuilt firmware", `build.yml` |
| Python app | https://github.com/upsidedownlabs/Chords-Python | `c2b8b03` | `chords_serial.py`, `chords_ble.py` |
| Web app | https://github.com/upsidedownlabs/Chords-Web | `8646211` | `boards.ts`, `Connection.tsx`, README "Requirements", `BAND-PROTOCOL.md` |
| Other sketches | https://github.com/upsidedownlabs/NPG-Lite-Arduino-Firmware | `3579d8a` | README, names and identifiers of every sketch |
| Flasher | https://github.com/upsidedownlabs/NPG-Lite-Flasher-Web | `1773562` | README "Requirements", "How to flash" |

## Board

| Item | Finding | Source |
|---|---|---|
| Current model | ESP32-C6, 4 MB flash, 12-bit converter, USB-C, LiPo connector | Docs, Specifications |
| Older model | NPG Lite C3 (ESP32-C3), marked obsolete. The published Bluetooth build is for the C6 only, because it uses battery pin A6 | Docs; `build.yml` |
| Channels | 3 with Proto or VibZ playmate, 6 with VibZ+ | Docs, "Comparison of Playmates" |
| Battery connector | "There is no polarity protection" | Docs, Components, no. 8 |
| Protection | "On-board patient & USB ESD protection" | Docs, Specifications |
| Galvanic isolation between USB and electrodes | **UNKNOWN.** Not stated anywhere. ESD protection is not isolation | – |
| Amplifier gain, rest level, microvolts per count | **UNKNOWN** | – |
| Firmware on a new board | **UNKNOWN.** The kit guides include uploading firmware as step 4. A sketch called `NPG-Default` ("visual, auditory, and haptic feedback") exists; it sends no signals | Kits; Other sketches |

## Firmware kinds

One board runs **one** of these at a time.

| Firmware | Sends signals by | NeuroBridge |
|---|---|---|
| Chords NPG-LITE-Serial | USB | Supported |
| Chords NPG-LITE-BLE | Bluetooth LE | Supported |
| Chords NPG-LITE-WiFi | WebSocket, port 81, on the board's own network | Not supported |
| NPG Lite EMG Band | Bluetooth; older format, and a newer one started with `START2` | Older format fits on paper; not a goal, not tested |
| Other project sketches (about 40) | Their own ways | Not supported |

Several project sketches reuse the same Bluetooth service number for quite different data, and some names also start with "NPG". A matching name or service therefore proves nothing; the data must fit too.

## USB protocol (NPG-LITE-Serial)

| Item | Value |
|---|---|
| Speed | 230400 baud |
| USB chip | Product number 4097 = `1001` (Web app, `boards.ts`), shared with other ESP32 boards. The expected maker number `303A` (Espressif) is general knowledge, not stated in these sources |
| Commands, ended by a line feed | `WHORU`, `START`, `STOP`, `STATUS` |
| Reply to `WHORU` | `NPG-LITE-3CH` or `NPG-LITE-6CH`; `NPG-LITE` on older firmware, which has 3 channels |
| Frame | `C7 7C`, counter, two bytes per channel (high first), `01`: 10 or 16 bytes |
| Check sum | None |
| `STOP` | Keeps the firmware busy for about one second |
| Any command during streaming | Stops the stream |
| Opening the port | Can restart the board on Windows; its start messages then come first (Web app, comment in `Connection.tsx`) |
| Values | 0 to 4095. On chip revision 0.1 the firmware stretches 0–3249 to 0–4095 **without a limit**, so a saturated input can arrive as up to 5161 |

## Bluetooth LE protocol (NPG-LITE-BLE)

| Item | Value |
|---|---|
| Name | `NPG-Lite-3CH:XX:XX` or `NPG-Lite-6CH:XX:XX` |
| Service | `4fafc201-1fb5-459e-8fcc-c5c9c331914b` |
| Data, notify | `beb5483e-36e1-4688-b7f5-ea07361b26a8` |
| Control, read, write, notify | `0000ff01-0000-1000-8000-00805f9b34fb` |
| Battery, read, notify | `f633d0ec-46b4-43c1-a39f-1ca06d0602e1`, one byte, percent; first value after more than 10 seconds of streaming |
| Packet | 10 samples of counter plus channels: 70 or 130 bytes |
| Values | Limited to 0–4095 on every chip revision |
| `START` | Counter begins at 0 |
| `WHORU` | Answers `NPG-LITE` without a channel count; the count is only in the name |
| Low battery | Sleeps when below 10 % at power-on or below 5 % while streaming |
| After a disconnection | Stops streaming and advertises again |

## Common to both

| Item | Finding |
|---|---|
| Sampling rate | 500 per second and channel is a constant in the firmware. **The board does not report it** |
| Time stamps | None. Only the one-byte counter, which wraps after 256 samples (0.51 s) |
| Units | Raw converter counts |
| Channel meaning | Channel 1–6 are analog inputs 0–5. Which one is horizontal or vertical depends on the wiring |
| Firmware version | Not reported |

## Browsers

The Web app names Chrome, Edge and Opera on a computer and says that Firefox, Safari and mobile browsers are not supported. The page must come from `localhost` or HTTPS.

## Safety statements of the manufacturer

> "Keep electrode leads disconnected while the board is connected to a laptop on charge or being programmed over USB. Use battery power for on-body recordings." (Web app, README)

> "Keep electrode leads disconnected during USB programming or charging and use battery power for on-body work. Never bypass battery protection." (Web app, BAND-PROTOCOL.md)

NeuroBridge is stricter: **no USB cable at all while electrodes are on a person**, because isolation is not documented.

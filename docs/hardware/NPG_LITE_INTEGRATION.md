# NPG Lite integration

**Status: written from the official firmware source and tested with artificial data.** On 2026-12-27 one real NPG Lite sent raw data over USB: six channels, 41,220 samples in 83 seconds, none lost or malformed. No electrodes were attached. It had also sent data for 136 seconds on 2026-12-25, after three failed attempts. Bluetooth has not been tested with a real board.

## What is implemented

| Part | File |
|---|---|
| Stream format, loss counting | `src/device/npgLiteProtocol.ts` |
| Bluetooth and USB connection | `src/device/npgLiteConnection.ts` |
| Connection state for the app | `src/device/useNpgLite.ts` |
| Connect panel, on the Device screen and in the Advanced Settings | `src/components/NpgLitePanel.tsx` |

Chrome or Edge is required; Firefox and Safari do not offer the needed browser functions. The page must be opened from `localhost` or over HTTPS.

## Protocol facts

From Chords-Arduino-Firmware `8562ae8` and Chords-Python `c2b8b03`. The firmware is GPL-3.0; only facts were taken.

**USB serial:** 230400 baud. `WHORU` is answered with `NPG-LITE-3CH` or `NPG-LITE-6CH`. `START` and `STOP` control the stream. Frame: `C7 7C`, counter, two bytes per channel (high first), `01`.

**Bluetooth LE:** name `NPG-Lite-3CH:XX:XX` or `6CH`

| Purpose | Identifier |
|---|---|
| Service | `4fafc201-1fb5-459e-8fcc-c5c9c331914b` |
| Data | `beb5483e-36e1-4688-b7f5-ea07361b26a8` |
| Control | `0000ff01-0000-1000-8000-00805f9b34fb` |
| Battery, one byte in percent | `f633d0ec-46b4-43c1-a39f-1ca06d0602e1` |

Each message holds 10 samples of counter plus channels. The firmware stops at low battery: 10 % at start, 5 % while streaming.

Samples are 12-bit values (0 to 4095; by USB up to 5161 on chip revision 0.1, see the [research](NPG_LITE_OFFICIAL_PROTOCOL_RESEARCH.md)) at a nominal 500 per second. Impossible values are refused. The counter has one byte. The app extends it, counts missing samples, and uses arrival time to notice gaps longer than one full turn.

## Safeguards in the app

- Values are shown as **counts**, because the gain is not known.
- Eye control is off after connecting and needs a calibration made with a live signal. By USB, neither is possible.
- A connected board that sends nothing for 1.5 s is shown as **No data**. A movement that arrives more than 1 s late is not used.
- The source is called live only after readable samples have arrived.
- A lost connection stops the source. The app does not switch to simulated data on its own. **Reconnect** uses the same device again; by Bluetooth, eye control then stays off until it is switched on.
- Diagnostics show measured rate, received, lost and unreadable data, battery, and every channel.
- Which input is horizontal or vertical, and its direction, is set by the user. The app does not suggest electrode positions.

## Unverified assumptions

1. The board in use runs the firmware read here. Partly answered on 2026-12-27: one board gave the expected name and data form by USB. It does not report its firmware version.
2. The rest level lies near 2048 counts.
3. The Bluetooth name tells the channel count correctly.
4. The browser delivers 50 messages per second without loss.
5. The 20 Hz filter and the calibration steps suit the real signal.

[NPG_LITE_PHYSICAL_TEST_PLAN](NPG_LITE_PHYSICAL_TEST_PLAN.md) checks them.

More: [setup guide](NEUROBRIDGE_NPG_LITE_SETUP_GUIDE.md), [firmware recommendation](NPG_LITE_FIRMWARE_RECOMMENDATION.md), [validation plan](NPG_LITE_PHYSICAL_VALIDATION_PLAN.md), [EOG validation plan](FINAL_REAL_EOG_VALIDATION_PLAN.md).

## Sources

- https://docs.upsidedownlabs.tech/hardware/bioamp/neuro-play-ground-lite/index.html
- https://docs.upsidedownlabs.tech/software/chords/chords-python/index.html
- https://github.com/upsidedownlabs/Chords-Python and `/Chords-Web`, `/Chords-Arduino-Firmware`, `/NPG-Lite-Firmware`

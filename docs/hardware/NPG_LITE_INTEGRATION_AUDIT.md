# NPG Lite integration audit

State before and after the changes of 2026-12-24, by reading the code and comparing it with the manufacturer's firmware. **No real board was available.** Sources and figures: [protocol research](NPG_LITE_OFFICIAL_PROTOCOL_RESEARCH.md).

## 1. Existing implementation

| Part | File | Finding |
|---|---|---|
| Frame and packet parser | `src/device/npgLiteProtocol.ts` | Layout, byte order and identifiers correct; values not checked |
| USB and Bluetooth | `src/device/npgLiteConnection.ts` | Works against stand-ins; several failure paths missing |
| Connection state | `src/device/useNpgLite.ts` | Called the source live before any data |
| Panel, status, diagnostics | `NpgLitePanel.tsx`, `advanced/ConnectionSection.tsx`, `advanced/DiagnosticsSection.tsx` | Honest, with some states missing |
| Validation, filters, recognition, calibration | `src/engine/` | Not changed |

## 2. Supported transports

USB (Web Serial) for bench tests, and Bluetooth LE. Not Wi-Fi. Neither is confirmed as electrically safe with electrodes on a person.

## 3. Expected firmware

Chords NPG-LITE-Serial for USB, Chords NPG-LITE-BLE for Bluetooth. They are **two different firmwares**; a board has one at a time. See [firmware recommendation](NPG_LITE_FIRMWARE_RECOMMENDATION.md).

## 4. Expected packet format

- USB: `C7 7C`, counter, 3 or 6 × (high, low), `01`
- Bluetooth: one or more × [counter, 3 or 6 × (high, low)]; the firmware sends 10

## 5. Expected signal format

Unsigned counts, 0–4095 (USB on chip revision 0.1: up to 5161), nominally 500 per second. No microvolts, because the gain is unknown. Time is counter × 2 ms.

## 6. Parser behaviour

| Case | Now |
|---|---|
| Cut or joined packets | Reassembled at any byte |
| Damaged frame, wrong length, wrong channel count | Refused and counted |
| Impossible value | Refused and counted; never limited to a valid-looking value |
| Missing samples | Left missing, counted by the counter; never filled in |
| Repeated sample | Refused; earlier it counted as 255 lost |
| Text before the first frame | Skipped, not counted as damage |
| Endless rubbish | At most one frame is kept in memory |

## 7. Defects found and corrected

| # | Defect | Effect on a real board |
|---|---|---|
| 1 | Source labelled "live" and saved as "last successful connection" once START was sent | A silent board looked like a success |
| 2 | Values not range-checked | Damaged data could have reached the filters |
| 3 | A reply such as `NPG-LITE-8CH` was read as 3 channels | Wrong channels without a warning |
| 4 | A port that accepts a command but never finishes it had no time limit | Endless "connecting" |
| 5 | A full browser buffer (255 bytes, 51 ms at 3 channels) was treated as unplugging | Connection lost whenever the computer was busy |
| 6 | Unplugging during the setup was noticed only after the time limit | Late, misleading message |
| 7 | Cancelling a USB attempt left the port in use for seconds | The next attempt failed |
| 8 | Refused permission, busy port, other firmware and unreadable data were not told apart | No hint what to do |
| 9 | Bluetooth listeners stayed after closing | Untidy; no wrong data |
| 10 | Four seconds for the reply | Tight if the board restarts; now six, as the manufacturer's app waits |

## 8. Hardware requirements

NPG Lite with ESP32-C6, a USB-C **data** cable, a battery with the right connector and polarity for Bluetooth work, a computer with Chrome or Edge.

## 9. Known limitations

- The firmware on your board, its gain and its rest level are unknown.
- The 500 per second is a firmware constant, not a report. The screen shows the measured rate beside it.
- USB frames have no check sum. A damaged value inside the valid range cannot be recognised.
- If the page is frozen for more than about 0.4 s, late data can look like a gap of whole counter turns. The loss is then counted too high and recognition restarts; no value changes.
- Whether the same USB port object can be used after replugging depends on the browser. If **Reconnect** fails, use **Connect by USB**.
- The battery level comes only by Bluetooth.

## 10. Physical test procedure

[Physical validation plan](NPG_LITE_PHYSICAL_VALIDATION_PLAN.md), stages A to E.

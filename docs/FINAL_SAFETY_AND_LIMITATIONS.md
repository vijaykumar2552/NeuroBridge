# Safety and limitations

2026-12-25, updated 2026-12-27

**NeuroBridge is not a medical device and not an alarm. Always keep another way to call for help.** A Help request is spoken by this computer. It calls and messages nobody.

## Rules for the hardware

1. No electrode cables in the board, and no electrodes on anyone, while a USB cable is connected. Isolation is not documented.
2. **No electrodes on a person at present.** We found no confirmation from the manufacturer that the board is electrically safe for this. Bluetooth on battery avoids the cable to the computer, but that alone does not prove safety. It would need a written confirmation, passed bench tests, and a check by someone competent. Never while charging.
3. Never connect electrodes directly to a pin of the ESP32. Only the board's own electrode inputs are made for this.
4. Do not change the battery wiring. The connector has no protection against wrong polarity.
5. Flash firmware only after a deliberate decision by the owner. It replaces what is on the board.

## Protection in the software

| Risk | Protection | Tested |
|---|---|---|
| A movement speaks by accident | Help always asks first; a blink alone cannot confirm. Write asks before speaking or clearing, **unless this is switched off in Settings** | yes |
| Nobody answers the question | It never speaks by itself. An optional time limit closes it silently | yes |
| Uncertain movement or poor signal | Nothing happens, and the reason is shown | yes |
| A recording controls the app | Not possible | yes |
| A board controls the app too early | Eye control starts switched off and needs a calibration made with that board | yes |
| Electrodes worn during a USB test | By USB nothing can be calibrated, and eye control cannot be switched on. The app cannot see whether someone wears electrodes, or a charger while Bluetooth is used | yes |
| A calibration measured nothing, exchanged directions, or mostly noise | It cannot be used, and the reason is shown | yes |
| The board is connected but sends nothing | "No data" after 1.5 seconds. Eye movements have no effect | yes |
| Data arrives late | A movement more than 1 second late is not used. A constant delay is not noticed | yes |
| Simulated data is taken for real | The source is always shown. "Live device" appears only after readable samples | yes |
| The cable is pulled | Shown as interrupted; no simulator takes over; a running recording is kept | yes |
| "Spoken" shown too early | Only after the browser reports the end. That does not mean anyone heard it | yes |

NeuroBridge cannot tell a real board from an imitation of it. The person who connects it must know.

## Data

- Messages, history, settings and calibration stay in this browser, **not encrypted**. Anyone who uses the same browser profile can read them.
- Up to five recordings stay in this browser, **not encrypted**, until you delete them. A running one is saved about once a second and comes back after a refresh or a closed tab. The browser can delete its data or pause a page in the background, so only a downloaded file is safe. Exported files are ordinary files; treat them as health-related data once they come from a person.
- There are no requests to other servers. A voice marked "online" is the exception: the browser sends its text to the provider.
- The browser asks before every first access to USB or Bluetooth.
- **Delete all my data** in Settings empties the storage, not files you have exported.

Details: [privacy and security audit](security/PRIVACY_SECURITY_AUDIT.md).

## Limits of the recognition

Measured with **generated** signals only:

| Signal | Correct commands |
|---|---|
| Clean | 100 % (the clean signal is easy, nothing more) |
| Strong drift | about 77 % |
| Disturbances | about 80 % |

Natural blinks remain the weak point: with strong drift, about one false command per minute. Nobody knows yet how well it works for a person. [Full benchmark](research/ALGORITHM_BENCHMARKS.md).

## What may not be claimed

Medical effectiveness, clinical validation, electrical safety with electrodes, recognised eye movements of a real person, or conformance with an accessibility standard.

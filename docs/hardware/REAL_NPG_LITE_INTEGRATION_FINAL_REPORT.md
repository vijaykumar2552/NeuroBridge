# Real NPG Lite integration: final report

> **Update 2026-12-27:** this describes an earlier state. On 2026-12-27 one real NPG Lite sent raw data over USB: six channels, 41,220 samples in 83 seconds, none lost or malformed. No electrodes were attached. Current state: [project status](../FINAL_PROJECT_STATUS.md).

2026-12-24. Later changes and test counts: [USB validation report](PHYSICAL_USB_VALIDATION_REPORT.md).

## 1. Mission status

| Part | Status |
|---|---|
| Software, tests, documents | IMPLEMENTED, AUTOMATED TESTED |
| Chain from bytes to the Signal Monitor | VERIFIED WITH ARTIFICIAL DATA |
| Anything with a real board | **NOT TESTED**; BLOCKED until a board is connected |

The mission's goal, real signals from the board, is **not reached yet**. No NPG Lite was connected to this computer; Windows showed no serial port and no Espressif USB device.

## 2. Audit

The identifiers, speed, framing and byte order were already right. Ten defects were found in checking values and handling failures. All are corrected; the list is in the [audit](NPG_LITE_INTEGRATION_AUDIT.md#7-defects-found-and-corrected).

## 3. Official findings

[Research](NPG_LITE_OFFICIAL_PROTOCOL_RESEARCH.md). The most important:

- USB and Bluetooth need **two different firmwares**. A board has one at a time.
- The board reports neither its sampling rate nor its firmware version. 500 per second is a constant in the firmware.
- UNKNOWN: gain, rest level, isolation, and which firmware a new board has.

## 4. Firmware compatibility

Published release v1.0.0: compatible on paper, compared line by line. NOT TESTED on a board. The firmware on your board is UNKNOWN. Nothing was flashed or erased. See the [recommendation](NPG_LITE_FIRMWARE_RECOMMENDATION.md).

## 5–9. Parts

| Part | Status | Changes |
|---|---|---|
| 5. USB | IMPLEMENTED, AUTOMATED TESTED, VERIFIED WITH ARTIFICIAL DATA | One time limit for the whole setup; survives a full buffer; immediate cancel; always frees the port; names the cause of a failure |
| 6. Bluetooth | IMPLEMENTED, AUTOMATED TESTED, VERIFIED WITH ARTIFICIAL DATA | Recognises other firmware; removes listeners; refuses impossible battery values |
| 7. Parser | IMPLEMENTED, AUTOMATED TESTED, VERIFIED WITH ARTIFICIAL DATA | Refuses impossible values and unknown channel counts; recognises repeated samples |
| 8. Signal pipeline | AUTOMATED TESTED, VERIFIED WITH ARTIFICIAL DATA | None in `src/engine`. A new test shows that values and times arrive unchanged and that a damaged sample stays missing |
| 9. Diagnostics | IMPLEMENTED, AUTOMATED TESTED | USB chip numbers, data reception, connection duration, reconnection attempts, interruptions; states "Permission denied", "Data cannot be read", "Browser not supported" |

"Live device" and "last successful connection" now need readable samples, not only a connection. Calibration with the device is blocked until then.

## 10. Files changed

- **App (6):** `src/device/npgLiteProtocol.ts`, `npgLiteConnection.ts`, `useNpgLite.ts`, `src/components/NpgLitePanel.tsx`, `src/components/advanced/ConnectionSection.tsx`, `DiagnosticsSection.tsx`
- **Tests (2):** new `src/device/npgLiteHardware.test.ts`; `scripts/e2e.ts` (4 tests added, none changed)
- **Documents:** 6 new in `docs/hardware`; updated `NPG_LITE_INTEGRATION.md`, `TEST_REPORT.md`, `RELEASE_READINESS.md`, `README.md`
- **Pictures (3):** `docs/ui/hardware-*.jpg`, marked as artificial

Unchanged: signal engine, recognition, calibration, gesture mapping, storage, recording format, packages and lockfile.

## 11–14. Checks

| Check | Before | After |
|---|---|---|
| Unit tests | 89 of 89 | 107 of 107 |
| Browser tests (Chrome) | 60 of 60 | 64 of 64 |
| Strict types | pass | pass |
| Production build | pass | pass |

## 15. Artificial-device results

VERIFIED WITH ARTIFICIAL DATA: cut, joined, damaged, empty and wrong-length packets; wrong channel count; random bytes; full buffer; unplugging during setup and streaming; reconnection; cancelling; busy port; refused permission; other firmware; silent board; clean-up of ports and listeners; truthful source label. The stand-ins follow the published source. They cannot show how a real board, driver or radio link behaves.

## 16. Physical-device results

None. **NOT TESTED.** No item is PHYSICALLY VERIFIED.

## 17. Remaining blockers

1. A real board connected to this computer.
2. Which firmware is on it.
3. Gain and rest level, to judge the size of real signals.
4. For eye signals: supervision, the manufacturer's electrode guide, and battery operation.

## 18. Run NeuroBridge

```powershell
cd "$env:USERPROFILE\Downloads\neurobridge-*"
npm.cmd run dev
```

Open http://localhost:3000 in Chrome or Edge.

## 19. Your next physical test

**Nobody connected. No electrode cables in the board.**

1. Plug the board in with a USB data cable.
2. In NeuroBridge open **Advanced Settings > Device Connection**.
3. Tick **No electrodes are attached to a person** and press **Connect by USB**.
4. Choose the port that appears only when the board is plugged in. Wait 6 seconds.
5. If it says **Receiving data**: wait 60 seconds and press **Save connection report**.
6. If it says **Device not identified**: save the connection report, unplug USB, use the battery, and press **Connect by Bluetooth**.
7. If neither works, stop. **Do not flash.** Note the exact messages and save the report.

Then continue with the [validation plan](NPG_LITE_PHYSICAL_VALIDATION_PLAN.md).

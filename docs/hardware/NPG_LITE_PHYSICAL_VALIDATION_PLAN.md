# NPG Lite physical validation plan

**The results below are not filled in.** On 2026-12-27 a real board was connected by USB, without electrodes, and sent raw data on six channels for 83 seconds. The other steps are NOT TESTED. Fill it in only after doing the step with the real board. A test with artificial data never counts here.

This plan orders the first connection step by step. The longer measurements are in the [physical test plan](NPG_LITE_PHYSICAL_TEST_PLAN.md).

## Rules

- Stages A to D: **nobody connected, no electrode cables in the board.**
- Never connect electrodes to a pin of the ESP32.
- Never use USB or a charger while electrodes are on a person. The manufacturer does not document isolation.
- Check the battery polarity. The connector has no protection.
- Stop at heat, smell, or a swollen battery.
- Do not flash anything during these stages.

Record date, board, playmate, cable, computer and browser version. Press **Save connection report** after each stage.

## Stage A: USB detection

| # | Do | Pass when | Result |
|---|---|---|---|
| A1 | In PowerShell, before plugging in: `Get-PnpDevice -PresentOnly -Class Ports -ErrorAction SilentlyContinue` | List noted | NOT TESTED |
| A2 | Plug in the board with a data cable; run it again | One new entry | NOT TESTED |
| A3 | Open NeuroBridge in Chrome or Edge, **Advanced Settings > System Information** | Web Serial: found | NOT TESTED |
| A4 | **Device Connection**, tick the safety line, **Connect by USB** | Chrome lists the port | NOT TESTED |
| A5 | Choose it | "Receiving data" within about 6 s | NOT TESTED |

If A5 says "Device not identified", the USB firmware is probably not installed. Skip to stage D.

## Stage B: data

| # | Do | Pass when | Result |
|---|---|---|---|
| B1 | Read **Device information** | Channel count fits the playmate (Proto, VibZ: 3; VibZ+: 6) | NOT TESTED |
| B2 | **Connection Diagnostics > Start**, wait 60 s | About 30,000 samples | NOT TESTED |
| B3 | Read the measured rate | Near 500 per second. Write down the real number | NOT TESTED |
| B4 | Read lost and unreadable | Both 0, or note them | NOT TESTED |
| B5 | Compare first and newest time stamp with a clock | Same span within 1 s | NOT TESTED |
| B6 | Look at the source badge | "Live device", and the simulator buttons are gone | NOT TESTED |
| B7 | Optional: change one input at a time, only with a method the manufacturer allows | Only that channel reacts | NOT TESTED |

## Stage C: picture of the signal

| # | Do | Pass when | Result |
|---|---|---|---|
| C1 | Open **Signal Monitor** | Lines move, unit is "counts" | NOT TESTED |
| C2 | Write down the rest values of all channels | Known. Open inputs may show noise; that is no eye signal | NOT TESTED |
| C3 | Pull the cable | "Connection interrupted"; "No source"; no simulated data appears | NOT TESTED |
| C4 | Plug in, tick the line, **Reconnect** (or **Connect by USB**) | Data again; eye control stays off | NOT TESTED |

## Stage D: Bluetooth

Needs the Bluetooth firmware. For USB and Bluetooth on one board, the firmware has to be exchanged; see the [recommendation](NPG_LITE_FIRMWARE_RECOMMENDATION.md).

| # | Do | Pass when | Result |
|---|---|---|---|
| D1 | Unplug USB, switch on by battery, **Connect by Bluetooth** | `NPG-Lite-3CH:…` or `-6CH:…` in the list | NOT TESTED |
| D2 | Choose it | "Receiving data": service, control and data were found | NOT TESTED |
| D3 | Wait 30 s | Battery level appears | NOT TESTED |
| D4 | Repeat B2 to B6 | Same limits | NOT TESTED |
| D5 | Switch the board off | "Connection interrupted", "No source" | NOT TESTED |
| D6 | Switch on, **Reconnect** | Data again | NOT TESTED |

## Stage E: eye signals

**Do not begin until all of these are true:**

- [ ] The manufacturer has confirmed electrical safety in writing.
- [ ] Stage D passed completely.
- [ ] Battery only. No USB cable, no charger.
- [ ] A person with experience in biosignal recording supervises.
- [ ] Electrode type, positions and skin preparation come from the manufacturer's guide.
- [ ] The volunteer is an informed adult who agreed, and does not depend on the system.

Then follow the [EOG validation plan](FINAL_REAL_EOG_VALIDATION_PLAN.md). This document gives no electrode positions on purpose. Passing stage E is a first technical result, not a medical validation.

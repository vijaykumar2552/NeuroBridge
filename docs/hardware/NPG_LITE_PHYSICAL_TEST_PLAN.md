# NPG Lite physical test plan

**No stage of this plan is complete.** On 2026-12-27 a real board sent raw data by USB for 83 seconds, without electrodes; that is less than stage 1 asks for. Follow the manufacturer's documentation wherever it differs from this plan.

## Safety rules

- Never connect electrodes directly to an ESP32 pin. Use the amplifier inputs as the manufacturer describes.
- **No electrodes on a person until electrical safety is confirmed in writing.** Battery and Bluetooth alone do not prove it. Also then: no USB cable, no charger, and no mains-powered equipment connected to the board. The manufacturer writes: "Keep electrode leads disconnected during USB programming or charging and use battery power for on-body work. Never bypass battery protection."
- We found no manufacturer statement of safe isolation. Protection against static discharge is not isolation.
- The battery connector has no protection against reversed polarity. Check before plugging in.
- Electrode positions and wiring come from the manufacturer's guide, not from this document.
- Stop at pain, heat, irritated skin, or a damaged or swollen battery.
- Tests with other people need informed consent and, where it applies, ethical approval. Do not start with people who depend on the system to communicate.

## Stage 1: board alone, nobody connected

| # | Test | Pass when |
|---|---|---|
| 1.1 | Connect by USB | Name and channel count match the board |
| 1.2 | Stream 10 minutes by USB | Rate 500 ± 5 per second; loss below 0.1 %; no unreadable data after the first second |
| 1.3 | Connect by Bluetooth on battery, 10 minutes at 1 m | Loss below 1 %; battery level shown |
| 1.4 | Move away until the link breaks | "Connection was lost" appears; the source is not shown as live; no command is given |
| 1.5 | Pull the USB cable (still nobody connected) | Same as 1.4 |
| 1.6 | Apply a known low-voltage test signal within the manufacturer's input limits | Right channel moves; size recorded, to work out the gain |
| 1.7 | Compare a recording with Chords | Same shape and rate |

## Stage 2: one informed adult volunteer, battery and Bluetooth only (blocked until safety is confirmed in writing)

| # | Test | Pass when |
|---|---|---|
| 2.1 | Electrodes placed as in the manufacturer's guide, eye control off | Rest level between 1500 and 2600 counts; quality at least "fair" |
| 2.2 | Look left, right, blink on request | Direction correct on the chart, otherwise reverse the channel |
| 2.3 | Calibrate | All six steps accepted |
| 2.4 | 40 movements in random order, eye control on | Record correct, wrong and missed. No target yet; this sets the first real baseline |
| 2.5 | 10 minutes of rest, reading and talking | Record every false command |
| 2.6 | Repeat 2.4 after 30 minutes | Record the change, to see how long calibration lasts |
| 2.7 | Write "HELLO" and confirm a help request | Completed without touching the computer |

The limits in stage 1 and 2.1 are our proposals, not manufacturer figures.

The [EOG validation plan](FINAL_REAL_EOG_VALIDATION_PLAN.md) replaces stage 2 with more detail. Where they differ, it applies.

## What to record

Date, board, firmware version, transport, app version, electrode type, calibration profile, exported CSV, and observations. Leave names out of files. Keep these results apart from the synthetic benchmark.

## Go on only if

Stage 1 passes completely before stage 2. After stage 2, a person with relevant experience should review safety and false commands before anyone else takes part.

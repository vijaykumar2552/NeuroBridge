# Protocol for the first real EOG recording

**Status: SAFETY BLOCKED. No step has been done.**

This is the run sheet for the first session only: **record and look, nothing is controlled by eye.** Later sessions, trial numbers and evaluation are in the [EOG validation plan](hardware/FINAL_REAL_EOG_VALIDATION_PLAN.md). Where the manufacturer's written answer differs from this sheet, the manufacturer's answer applies.

## Gate: every box must be ticked

- [ ] The manufacturer allows EOG on a person in writing and names board, playmate, battery, firmware, electrodes and connection.
- [ ] The setup on the table is exactly that one. Print and firmware file name are noted.
- [ ] Bluetooth has passed stage D of the [connection plan](hardware/NPG_LITE_PHYSICAL_VALIDATION_PLAN.md) with nobody connected.
- [ ] A person with experience in recording biosignals supervises and has read the answer.
- [ ] The volunteer is an informed adult, agreed in writing, can stop at any time, and does not depend on the system.
- [ ] **USB cable and charger are away from the board and stay away.**
- [ ] No open safety question is left.

If one box is empty, stop here. A general answer or no answer is not permission.

## Stop at once

Pain, tingling, heat, smell, irritated skin, a damaged or swollen battery, or the wish of the volunteer. Switch the board off first, then remove the electrodes.

## Before the session

1. In **Advanced Settings**, leave eye control off. Do not calibrate.
2. Delete or download old recordings: the app keeps five, 10 minutes each at most.
3. Set the mains filter to your country (50 Hz in India) and note it. It cannot be changed during a recording.
4. Keep the NeuroBridge tab visible and the computer awake. The computer may be on its charger only if the manufacturer's answer allows it; otherwise on battery.
5. Electrodes: only as the manufacturer's answer describes. The published positions are quoted in the [readiness document](REAL_EOG_HARDWARE_READINESS.md), section 6.

## Steps

**Status** is PASS, FAIL or NOT TESTED. **Evidence** is a file name or a screenshot. Durations and numbers marked (P) are proposals of this project.

| # | Aim | Do | Expected | Seen | Status | Evidence |
|---|---|---|---|---|---|---|
| 1 | Approved setup | Compare the setup with the written answer | Every part matches | | NOT TESTED | |
| 2 | Device found | Board on battery, **nobody connected**. **Connect by Bluetooth** | `NPG-Lite-6CH:…` or `-3CH:…`, then "Receiving data" | | NOT TESTED | |
| 3 | Channels | Read **Device information** | Number fits the playmate | | NOT TESTED | |
| 4 | Raw data, nobody connected | Diagnostics for 60 s | About 30,000 samples, none lost | | NOT TESTED | |
| 5 | Electrodes | Board **off**. The supervisor places them. Board on, connect again | "Receiving data"; badge "Live device" | | NOT TESTED | |
| 6 | Rest | Look at one point, 2 min (P). Record | A steady line; resting value noted | | NOT TESTED | |
| 7 | Left and right | On spoken request: left, back, right, back; 10 each (P). Record | One channel moves clearly and in opposite directions | | NOT TESTED | |
| 8 | Up and down | The same, up and down, 10 each (P). Record | The other channel moves in opposite directions | | NOT TESTED | |
| 9 | Natural blinks | Sit normally, 2 min (P). A second person notes each blink. Record | Short peaks at the noted times | | NOT TESTED | |
| 10 | Intended blinks | On request, 10 single and 10 double (P). Record | Peaks at the requests, two for double | | NOT TESTED | |
| 11 | Disturbance | Talk, move the head, touch a cable, 20 s each (P). Record | Noted, to be told apart from steps 7 to 10 | | NOT TESTED | |
| 12 | Save | After **each** recording: Stop, **CSV**, check the file in the downloads folder | File is there and opens | | NOT TESTED | |
| 13 | Finish | Board off, electrodes off the person, cables off the board, look at the skin | Skin unchanged | | NOT TESTED | |
| 14 | Origin | Open each CSV | It names a device, not the simulator | | NOT TESTED | |
| 15 | Continuity and time | Compare the length of each file with a clock; read lost and malformed | Same within 1 s (P); losses noted | | NOT TESTED | |
| 16 | First recognition | **Replay** each file and count what the app recognises. A replay cannot control anything | Counted: right, wrong, missed, false | | NOT TESTED | |

Write the time of every request on paper. Without it, nobody can later tell a movement from a disturbance.

## When is it an eye signal?

**Accepted as EOG only if all are true:**

1. Steps 7 and 8 show a clear change at **at least 8 of 10** requests (P).
2. Opposite looks give opposite directions, the same way every time.
3. The change is absent at rest (step 6) and different from the disturbances (step 11).
4. The supervisor agrees after looking at the **raw** values, not only at the filtered line.
5. No sample is missing during the counted movements.

Moving lines alone, or "Good signal" in the app, are **not** enough.

**Failed if:** no channel follows the requests, both channels react the same way, the signal sits at 0 or 4095, more than 1 % of the samples are lost (P), or files cannot be opened. Write it down as FAIL, end the session, and look for the cause with nobody connected.

## If nothing recognisable appears

Check in this order, with the board off before any cable is touched: battery, playmate switch, inputs chosen in the app, cable and electrode contact (only as the manufacturer describes), mains hum, resting value. Do not change limits in the app to make a signal appear.

## Data

Recordings of a person are health-related. Keep them encrypted, outside the project folder, under a code instead of a name. Never put them into the repository. The volunteer can ask for deletion. The app itself stores recordings **without** encryption: delete them there after the download was checked.

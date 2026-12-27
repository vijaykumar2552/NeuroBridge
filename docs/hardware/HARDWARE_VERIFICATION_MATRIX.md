# Hardware verification matrix

> **Update 2026-12-27:** this describes an earlier state. On 2026-12-27 one real NPG Lite sent raw data over USB: six channels, 41,220 samples in 83 seconds, none lost or malformed. No electrodes were attached. Current state: [project status](../FINAL_PROJECT_STATUS.md).

State of 2026-12-24. One table, six levels. **A pass at one level says nothing about the next one.**

| Level | Question it answers | Outcome |
|---|---|---|
| 1. Software tests | Does the code do what we wrote down? | VERIFIED |
| 2. Simulated hardware tests | Does it react correctly to an artificial board? | VERIFIED, artificial data only |
| 3. Windows USB detection | Does Windows see the real board? | NOT TESTED |
| 4. Physical board communication | Do readable samples come from the real board? | BLOCKED: no board connected |
| 5. EOG acquisition | Are the samples really eye signals? | BLOCKED by level 4 and by safety conditions |
| 6. Human usability | Can people use it well and safely? | BLOCKED by level 5 |

## What each outcome means

| Outcome | Use it when |
|---|---|
| NOT TESTED | Nobody has tried |
| BLOCKED | It cannot be tried yet; the reason is named |
| FAILED | Tried, and the expected result did not come |
| PARTIALLY VERIFIED | Some of the evidence below exists, not all |
| VERIFIED | All of the evidence below exists |

## Evidence needed

| Level | Evidence for VERIFIED | It does **not** show |
|---|---|---|
| 3 | New device lines that appear on plugging in and vanish on unplugging | That the firmware fits |
| 4 | Connection report with `"readable data received"`, 60 s or longer; reply and channel count that fit the board; rate, lost and unreadable counts; a second report after pulling the cable; your confirmation that it was the real board | That the numbers are eye signals |
| 5 | Supervised recording on battery and Bluetooth, with directions and blinks that match what the person did | Usefulness or medical suitability |
| 6 | A planned study with informed participants | Medical effectiveness |

NeuroBridge cannot tell a real board from an artificial one. The person who connects it must confirm that.

## Detail

| Item | 1 Software | 2 Simulated | 4 Real board |
|---|---|---|---|
| Permission refused | VERIFIED | VERIFIED | NOT TESTED |
| Port in use | VERIFIED | VERIFIED | NOT TESTED |
| Board identification, 3 and 6 channels | VERIFIED | VERIFIED | NOT TESTED |
| Unknown channel count, other firmware | VERIFIED | VERIFIED | NOT TESTED |
| No answer within 6 s | VERIFIED | VERIFIED | NOT TESTED |
| Connected without samples | VERIFIED | VERIFIED | NOT TESTED |
| Damaged and unreadable data | VERIFIED | VERIFIED | NOT TESTED |
| Unplugging and reconnecting | VERIFIED | VERIFIED | NOT TESTED |
| Report after success and failure | VERIFIED | VERIFIED | NOT TESTED |
| 500 samples per second | – | Set by the artificial board, so no evidence | NOT TESTED |
| Bluetooth | VERIFIED | VERIFIED | NOT TESTED |
| USB isolation from electrodes | – | – | UNKNOWN, not documented by the manufacturer |

# Which firmware does the board need?

**Do not flash anything yet.** First find out what is on the board. This page changes nothing on it, and NeuroBridge cannot flash.

## Answers

| Question | Answer |
|---|---|
| Is the firmware on your board compatible? | **Unknown** until you connect it. The one board tested, on 2026-12-27, answered `NPG-LITE-6CH` by USB and sent data |
| Is an update required? | Only if neither connection test below succeeds |
| Does NeuroBridge expect the right format? | Yes, compared line by line with the published firmware. Confirmed with one real board by USB; Bluetooth NOT TESTED on a board |
| Does USB work? | Only with Chords NPG-LITE-Serial |
| Does Bluetooth work? | Only with Chords NPG-LITE-BLE |
| Are the needed channels there? | Yes on paper: two are needed, the board has 3 or 6 |

## Find out, without changing the board

Nobody connected, no electrode cables in the board.

1. Switch the board on and watch it. A melody with a rainbow of lights suggests the `NPG-Default` demo, which sends no signals.
2. Follow [stage A](NPG_LITE_PHYSICAL_VALIDATION_PLAN.md) for USB.
3. If USB finds nothing, try **Connect by Bluetooth**. A board with the right firmware appears as `NPG-Lite-3CH:…` or `NPG-Lite-6CH:…`.

| Result | Meaning | Next |
|---|---|---|
| USB receives data | Chords Serial is installed | Finish the USB stages. Bluetooth needs the other firmware |
| Bluetooth receives data | Chords BLE is installed | Nothing to flash. USB data is not available, and not needed |
| "No NPG Lite answered" and no Bluetooth name | Other firmware, or a cable or power fault | Try another data cable first. Then decide about flashing |
| "The board answered …" or "Data cannot be read" | Another version | Save the connection report before deciding about flashing |

## If flashing turns out to be necessary

**Chords NPG-LITE-BLE** (`Chords-NPG-LITE-BLE-ESP32C6.merged.bin`, release v1.0.0 of [Chords-Arduino-Firmware](https://github.com/upsidedownlabs/Chords-Arduino-Firmware/releases)) is the one that matters for the goal, because a cable to the computer is ruled out with a person. **This does not mean that Bluetooth on battery is safe:** we found no confirmation of it, so no electrodes go on a person yet. The Serial build is useful for bench tests only.

Before deciding, know that:

- flashing **replaces** the present program, and you may have no copy of it;
- the published files are for the **ESP32-C6**, not for the older C3 board;
- it is done with the manufacturer's own [flasher](https://upsidedownlabs.github.io/NPG-Lite-Flasher-Web/) and guide, with no electrodes connected.

This is the decision of the board's owner. NeuroBridge never flashes, erases or writes firmware.

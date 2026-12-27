# Final hardware readiness report

> **Update 2026-12-27:** this describes an earlier state. On 2026-12-27 one real NPG Lite sent raw data over USB: six channels, 41,220 samples in 83 seconds, none lost or malformed. No electrodes were attached. Current state: [project status](FINAL_PROJECT_STATUS.md). Battery or Bluetooth alone do not prove safety with electrodes.

2026-12-25

**The software is ready for a first USB test. The board itself: BLOCKED.** Windows has never shown it on this computer, and it is not confirmed that it was plugged in.

## Results

| Level | Outcome |
|---|---|
| Software tests | VERIFIED |
| Tests with an artificial board | VERIFIED, artificial data only |
| Windows sees the board | NOT TESTED: scans on 24 December 23:10 and 25 December 00:44 showed only the laptop's own devices |
| Firmware identified | BLOCKED |
| Samples received | BLOCKED |
| Eye signals | BLOCKED |

## The physical test, from start to end

**Safety:** nobody wears electrodes. No electrode cables are in the board. Do not connect, change or turn round a battery. Do not flash. Unplug at once in case of heat, smell or a swollen battery.

### Step 1. Look at the board and note

1. Is it plugged into the laptop?
2. Is a light on? Colour? Steady, blinking, or going out after a while?
3. Name and revision printed on the main board
4. Name of the add-on board: Proto, VibZ, VibZ+, or none
5. Laptop socket: USB-A or USB-C?
6. Has this cable ever moved files?
7. Is a battery connected?
8. Is there an ON/OFF switch? Which position?

### Step 2. Compare in Windows

Board **unplugged**. In PowerShell:

```powershell
function Get-UsbList { Get-CimInstance Win32_PnPEntity | Where-Object { $_.Present -and ($_.PNPDeviceID -like 'USB*' -or $_.PNPClass -eq 'Ports') } | Select-Object Name, PNPClass, ConfigManagerErrorCode, Service, PNPDeviceID }
$before = @(Get-UsbList)
"Before: $($before.Count) devices"
```

Plug in the board. If it has a switch, set it to ON first. Wait 10 seconds. In the **same window**:

```powershell
$new = @(Get-UsbList | Where-Object { $_.PNPDeviceID -notin $before.PNPDeviceID })
"New: $($new.Count) devices"
$new | Format-List
```

These commands only read.

| Result | Meaning | Next |
|---|---|---|
| New: 0 | Windows notices nothing | Step 3 |
| Error code 28, or Service is empty | Seen, but a driver is missing | Stop and report. Install nothing yet |
| Error code 10 or 43 | Seen, but with a fault | Other cable, other socket, then report |
| New device, but no `Ports` | Seen, without a serial port | Report |
| `Ports` with a COM number, code 0 | A serial port exists. **The firmware is still unknown** | Step 4 |

`VID_303A` means a chip from Espressif, not necessarily an NPG Lite.

### Step 3. Only if nothing appears

One change at a time; repeat the second block of step 2 after each.

1. Push the plug in fully, or turn it over.
2. A cable that has moved files before.
3. Another socket on the laptop.
4. Press RESET once and compare within 15 seconds.
5. Hold BOOT, press and release RESET, release BOOT, compare. This writes nothing; RESET ends it.

Why 4 and 5 help, and the sources: [investigation](hardware/WINDOWS_USB_DETECTION_INVESTIGATION.md).

### Step 4. Only with a COM port

1. Start NeuroBridge (see the [user guide](FINAL_USER_GUIDE.md)), and open **Advanced Settings > Device Connection**.
2. Tick the safety line, press **Connect by USB**, choose the new port.
3. If it says **Receiving data**, wait 60 seconds.
4. Press **Save connection report**, also after a failure, before reloading the page.
5. If data arrived: pull the cable, and save a second report.

Fill in the record in the [test session](hardware/PHYSICAL_USB_TEST_SESSION.md). It also lists the evidence needed for VERIFIED.

500 samples per second is what the published firmware is written for. The real rate is whatever the report shows. Data arriving proves the connection, **not** an eye signal.

## What the manufacturers document

| Topic | Finding | Source |
|---|---|---|
| Board | ESP32-C6, 3 channels, 6 with VibZ+; USB-C for power, charging and programming | [M1] |
| Add-ons | Proto, VibZ, VibZ+; each has an ON/OFF switch | [M1] |
| USB data | Needs the firmware Chords **NPG-LITE-Serial** | [M2] |
| Bluetooth data | Needs **NPG-LITE-BLE**, another firmware. A board has one or the other | [M2] |
| Drivers | "No … drivers … needed", said of the manufacturer's web flasher | [M3] |
| Sleep | The BLE firmware sleeps when it reads a low battery at start. A sleeping ESP32-C6 disappears from USB | [M2], [E1] |
| Battery socket | "There is no polarity protection" | [M1] |
| With electrodes | "Use battery power for on-body recordings" | [M4] |
| **USB isolation** | **Not stated anywhere we looked.** Treat it as absent | – |
| Board revision, firmware on a new board, supported Windows versions | Not found | – |

[E1] describes the chip, not this board; it applies because [M1] names this chip.

[M1]: https://docs.upsidedownlabs.tech/hardware/bioamp/neuro-play-ground-lite/index.html
[M2]: https://github.com/upsidedownlabs/Chords-Arduino-Firmware
[M3]: https://github.com/upsidedownlabs/NPG-Lite-Flasher-Web
[M4]: https://github.com/upsidedownlabs/Chords-Web
[E1]: https://docs.espressif.com/projects/esp-idf/en/stable/esp32c6/api-guides/usb-serial-jtag-console.html

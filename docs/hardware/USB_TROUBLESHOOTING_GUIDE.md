# USB troubleshooting

For beginners. **No electrodes on anyone and no electrode cables in the board.** Do not flash the board to clear an error. One real board has been connected so far. On 2026-12-25 three attempts ended with "Device not identified": first nothing was received, then twice only the start message of the chip, `ESP-ROM:esp32c6-20220919`. About 16 minutes later it worked. What was changed in between was not recorded, so it is not known which remedy helped. On 2026-12-27 it connected at once.

**Quickest way:** `npm.cmd run usb -- --watch` in the project folder shows whether a socket notices the board, and what to do next. [How to read it](USB_DETECTION_DIAGNOSIS.md#2-the-diagnosis-tool). The same look is in the app: **Hardware Centre**, **Connection check**. It names the step that fails and what to do.

## Two questions, in this order

1. **Does Windows see the board?** Part A. If not, NeuroBridge cannot see it either.
2. **Does the board talk to NeuroBridge?** Part B.

## Part A: Windows

### USB device or serial port?

- A **USB device** is anything Windows notices when you plug it in.
- A **serial port** is a USB device through which programs exchange data. It has a **COM number**, for example `COM5`, and its line begins with `Ports`.

NeuroBridge needs the serial port. One board can produce several lines, of which one is the port.

**A COM port does not prove that the firmware fits.** Boards with quite different programs show the same port.

### Compare before and after

These commands only read the device list. With the board **unplugged**, run in PowerShell:

```powershell
$before = @(Get-PnpDevice -PresentOnly | Where-Object InstanceId -like 'USB*' | ForEach-Object { "$($_.Class) | $($_.FriendlyName) | $($_.InstanceId)" })
```

Plug in the board, wait 5 seconds, and run in the **same** window:

```powershell
$after = @(Get-PnpDevice -PresentOnly | Where-Object InstanceId -like 'USB*' | ForEach-Object { "$($_.Class) | $($_.FriendlyName) | $($_.InstanceId)" })
$after | Where-Object { $_ -notin $before }
```

Reading the result, with made-up examples:

| New line | Meaning |
|---|---|
| `Ports \| USB Serial Device (COM5) \| USB\VID_303A&PID_1001…` | The port. Name to note: "USB Serial Device (COM5)". Identifier: the last part |
| Lines with `USB` or other words, but no `Ports` | Windows sees a device, but no serial port |
| Nothing | Windows sees nothing new |

`VID` is the maker number of the USB chip and `PID` its product number. They name the chip, not the board.

### Nothing new appears

Try one thing at a time and compare again:

1. Another USB cable. Charging-only cables are the most common cause.
2. Another socket, directly on the computer.
3. The power switch on the playmate.
4. The board's reset button, once.
5. Wait 10 seconds; Windows may still be setting up the device.

Still nothing: note "nothing new" and stop. The board or its USB part may have a fault, or its present program may switch USB off.

### A device appears, but no port

Note the line. In Device Manager, look for a yellow warning sign and note its text. Do not install drivers from unknown websites.

## Part B: NeuroBridge

| State on the page | What is known | What is not known | Do this |
|---|---|---|---|
| Disconnected | Nothing was tried, or no port was chosen | Everything | Connect by USB |
| Permission denied | The browser blocked USB | Everything about the board | Symbol left of the address: allow serial ports |
| Port unavailable | The port exists but does not open | The firmware | Close Arduino, Chords, the flasher and other NeuroBridge tabs; plug in again |
| Device found, connecting | A port was chosen | Whether it is the board | Wait up to 6 seconds |
| Device not identified | The port opened; no NPG Lite answered | The firmware | Check the port once; save the report |
| Unsupported firmware | An unknown NPG Lite answered | Its data format | Save the report |
| Connected, no data yet | The board gave the right answer | Whether it can send samples | Disconnect, plug in again, try once more |
| Data cannot be read | Bytes arrive, in an unknown form | What they mean | Save the report |
| Receiving data | Readable samples arrive | Whether they are eye signals | Go on with the [connection plan](NPG_LITE_PHYSICAL_VALIDATION_PLAN.md) |
| Connection interrupted | It worked and then broke | Why | Plug in again and reconnect; note how often |

"Device not identified" often has a harmless cause: the board has the Bluetooth firmware. See the [firmware recommendation](NPG_LITE_FIRMWARE_RECOMMENDATION.md).

## Save the evidence

Press **Save connection report** before reloading the page. It works after a failure and contains every attempt, the exact message, what the board said, and the counts. It contains no signal and no names, but it does name your browser and system.

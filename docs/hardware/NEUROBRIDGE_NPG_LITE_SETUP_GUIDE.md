# Connect your NPG Lite to NeuroBridge

Each part is marked:

- **Checked**: tried in NeuroBridge, with an artificial board.
- **You confirm**: taken from the manufacturer's documents. Only your real board can show it.

One real NPG Lite was connected by USB on 2026-12-27 as in part 5, and sent data. Bluetooth has not been tried with a real board.

> **Safety first.** For everything on this page: no electrodes on anyone, and no electrode cables in the board.

## 1. What you need (you confirm)

- NPG Lite with ESP32-C6
- A computer with Chrome or Edge
- For Bluetooth work: a LiPo battery with the matching plug. **Check plus and minus before plugging in.** A wrong battery connection damages the board.

## 2. The cable (you confirm)

A USB-C cable that carries **data**. Many charging cables do not. The Explorer pack comes without a cable.

## 3. The firmware (you confirm)

The board can run one program at a time:

| Program on the board | Works with |
|---|---|
| Chords NPG-LITE-Serial | Connect by USB |
| Chords NPG-LITE-BLE | Connect by Bluetooth |
| Anything else | Not with NeuroBridge |

You may not know which one you have. That is fine: try both ways below. **Do not flash yet**; read the [firmware recommendation](NPG_LITE_FIRMWARE_RECOMMENDATION.md) first.

## 4. Start NeuroBridge (checked)

In PowerShell, in the project folder:

```powershell
npm.cmd run dev
```

Open http://localhost:3000 in Chrome or Edge. Go to **Advanced Settings > Device Connection**.

## 5. Connect by USB

1. Plug in the board.
2. Close other programs that use it, such as Arduino or Chords.
3. Take all electrode cables out of the board, then tick the safety line.
4. Press **Connect by USB**.
5. Chrome shows a list. Choose the entry that appears only when the board is plugged in. The manufacturer calls it "USB JTAG".
6. Wait up to 6 seconds.

## 6. Connect by Bluetooth

1. Switch on Bluetooth on the computer.
2. Switch on the board, on battery.
3. Press **Connect by Bluetooth**.
4. Choose the name that begins with `NPG-Lite-3CH` or `NPG-Lite-6CH`.

## 7. Permission in Chrome

Chrome asks each time by showing its list. Choosing a device is the permission. If you see **Permission denied**, press the symbol left of the address, allow USB or Bluetooth for this page, and check that Windows lets Chrome use Bluetooth.

## 8. How to know that data really arrives (checked)

All of these must be true:

- The state says **Receiving data**.
- The badge says **Live device**. It never does before readable data has arrived.
- **Received** keeps rising.
- **Samples per second** is near 500.

"Connected, no data yet" is **not** a success.

## 9. Messages and what to do (checked)

| Message | Do this |
|---|---|
| No device was chosen | Check power and cable, then press Connect again |
| Permission denied | See part 7 |
| Port unavailable | Close Arduino, Chords and other NeuroBridge tabs |
| Device not identified. Nothing was received | Other cable, other port; or the USB firmware is not installed |
| Device not identified. Something was received | The board runs another program |
| Unsupported firmware | The board runs another program |
| Connected, no data yet | Press Disconnect, press the board's reset button, connect again |
| Data cannot be read | Press **Save connection report** |
| Bluetooth adapter not available | Switch on Bluetooth in Windows |

## 10. If the connection breaks (checked)

NeuroBridge says **Connection interrupted** and shows no signal. It never fills in simulated data. Press **Reconnect**. For USB, tick the safety line again. If that fails, press **Connect by USB** and choose the port again. By USB, eye control always stays off. By Bluetooth, it stays off until you switch it on.

If the board stays connected but sends nothing, the top of the page says **No data**.

## 11. Next steps towards eye signals

Do the [physical validation plan](NPG_LITE_PHYSICAL_VALIDATION_PLAN.md), stages A to D, with nobody connected. Stage E is **blocked**: we found no confirmation that the board is electrically safe with electrodes on a person, on battery either. After a written confirmation it needs battery power, the manufacturer's electrode guide and an experienced person beside you. **Never put electrodes on anyone while a USB cable or charger is connected.**

## 12. More help

- The board is not in the Windows list: other cable, other port, no USB hub.
- Bluetooth name missing: charge the battery. The firmware sleeps when it is below about 10 %.
- Many samples lost: move closer, keep the NeuroBridge tab visible, close heavy programs.
- For support, press **Save connection report** before reloading the page. It works after a failure too.
- More: [USB troubleshooting](USB_TROUBLESHOOTING_GUIDE.md).

# NeuroBridge for beginners

From installation to the first message. Every button is described in the [detailed guide](USER_GUIDE.md).

**Not a medical device. Always keep another way to call for help.**

## 1. Install, once

You need Windows, [Node.js](https://nodejs.org/) 22 or newer, and Chrome or Edge. Open the project folder in the Explorer, type `powershell` in its address bar and press Enter:

```powershell
npm.cmd ci
```

## 2. Start

```powershell
npm.cmd run dev
```

Open http://localhost:3000. Keep the PowerShell window open. **Ctrl+C** in it stops the app.

## 3. Four movements

| Movement | Meaning |
|---|---|
| Look left, look right | previous, next |
| Blink | choose |
| Double blink | go back, or confirm when asked |

You need no hardware: the **Simulate** buttons at the top make these movements. Mouse, touch and keyboard also work everywhere.

## 4. Read

1. Open **Read** and choose a text, or **Paste text**.
2. **Read aloud** starts at the marked sentence. **Stop** ends it.
3. Looking left or right changes the sentence.

## 5. Write

1. Open **Write** and press **Start scanning**.
2. The rows light up one after another. **Blink** (or press Space) at the right row.
3. Now the keys light up. Blink at the right one.
4. **Speak** asks first. Double blink, or press the button, to confirm.

You can also click the keys. Too fast? Press **Scanning** and choose more time.

## 6. Help

1. Open **Help** and choose a request.
2. A question appears. **Double blink** or **Speak now** speaks it. **Look left** or **Cancel** does not.

It is spoken on this computer only. Someone must be near enough to hear it.

## 7. Simulated or live?

| Label at the top | The signal comes from |
|---|---|
| Simulated | NeuroBridge itself. It says nothing about any person |
| Recorded | A saved recording. It controls nothing |
| Live device | A connected board |
| No source | Nothing |

## 8. Connect a board

Supported: Upside Down Labs NPG Lite. A real board has sent raw data by USB, without electrodes. Bluetooth has not been tested with a real board. Nobody may wear electrodes: electrical safety is not confirmed. Follow the [setup guide](hardware/NEUROBRIDGE_NPG_LITE_SETUP_GUIDE.md).

## 9. If something does not work

| Problem | Try |
|---|---|
| `npm` is blocked in PowerShell | Type `npm.cmd` instead |
| "Port 3000 is in use" | Open the address that PowerShell shows, or close the other window |
| The page does not open | Is the PowerShell window still open? |
| No voice | Computer volume; **Settings > Speak aloud**; another voice |
| Movements are ignored | The reason is shown at the top. Is **Eye control** on? |
| The board is not found | [USB troubleshooting](hardware/USB_TROUBLESHOOTING_GUIDE.md) |

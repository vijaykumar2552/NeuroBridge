# User guide

NeuroBridge is a research prototype. **Always keep another way to call for help.** Help requests are shown and spoken on this computer; nobody else is notified.

## The bar at the top

- **Simulated, Recorded, Live or Disconnected** tells where the signal comes from.
- **Signal quality** is measured from the signal. **No data** means that the device is connected but sends nothing; eye movements then have no effect.
- **Eye control** switches commands from eye movements on or off. With a device on a USB cable it stays off. Mouse and keyboard always work.
- The text beside it says what was recognised, or why a movement was ignored.
- **Simulate** adds a movement to the simulated signal, so you can try everything without hardware.
- **Record signal** saves up to 10 minutes.

## On a phone or tablet

- The bar at the bottom opens Dashboard, Read, Write and Help. **Menu** has every other screen.
- The bar is hidden while scanning runs, so a stray touch cannot leave the screen. Stop scanning to bring it back.
- Back returns to the previous screen.
- In the Advanced Settings, tap a title to open or close a group.
- Tap a chart to read its values.

## Movements

| Where | Look left / right | Blink | Double blink |
|---|---|---|---|
| Dashboard | choose Read, Write or Help | open it | |
| Read | previous / next sentence, then the next text | start or stop reading aloud | back to the dashboard |
| Write | move the marker, pauses scanning | start scanning, then pick row and key | one step back; when stopped, dashboard |
| Help | previous / next request | start scanning, then pick | stop scanning; when stopped, dashboard |
| When asked to confirm | left: cancel | nothing | confirm |

## Read

Choose a text, open a `.txt` or `.md` file (up to 2 MB), or paste one. Your own texts are gone after the page is closed.

## Write

1. Choose **Start scanning**, or blink.
2. Rows are marked one after another. Blink when the right row is marked.
3. Keys in this row are marked. Blink again.

The highlighted item at the moment your blink **began** is chosen. Scanning stops by itself after a few rounds without a choice. Word suggestions, undo and the number keys are part of the scan. **Fast scan** needs the fewest steps.

With a keyboard or a switch that sends Space: Space or Enter chooses, arrow keys move, Escape pauses and then stops.

NeuroBridge asks before speaking or clearing. Your draft stays when you leave the screen or reload the page.

## Help

Choose a request and confirm it. The screen then shows whether the voice is waiting, speaking or finished. "Spoken" means the browser reported the end of the sentence, not that someone heard it. You can add your own requests.

## Calibration

Six short steps measure your rest, noise, looks and blinks. Then save the profile. If a movement was not measured, a direction is exchanged, or the signal was too noisy, the result **cannot be used**. It then says why and what to do.

A device connected by USB cannot be calibrated, because this needs electrodes on a person. **Do not connect electrodes to anyone yet, by Bluetooth either: electrical safety is not confirmed.** A simulator profile never applies to a device. Calibrate again after placing electrodes anew, changing the filter, or when movements are often missed.

## Device

Works in Chrome or Edge with an NPG Lite board. A real board has sent raw data by USB, without electrodes. Bluetooth has not been tested with a real board. Read the safety notes on the Device screen first, and connect no electrodes to a person.

Recordings are on the same screen; **Open recordings** in the Session History leads there. Up to five are kept in this browser, also after a refresh. None is replaced: delete one you no longer need to record again. A browser can delete its data when space runs out, so press **CSV** or **JSON** for each recording you need and check that the file is in your downloads. Until then a warning stays on every screen, and the browser asks before you leave the page. A running recording is saved about once a second, with a connected device also while its tab is in the background. If the page closes while recording, usually about the last second is missing. The browser can still pause a page in the background, and power loss was not tested, so keep the tab visible for important recordings. The simulator almost stops in a background tab. Recordings are not encrypted: anyone who uses this browser profile can open them. If the signal source changes or the cable is pulled while recording, the recording ends and is kept. Replay is for viewing and never controls the app.

## Settings

Theme (dark at first), high contrast, text size, reduced motion, voice, scanning speed, and which actions need confirmation. **Delete all my data** removes everything stored by NeuroBridge in this browser.

## Advanced Settings

Ten sections with everything that can be adjusted. Changes apply at once, and each value can be reset.

- **Device Connection:** connect, reconnect, and see whether data arrives.
- **Connection Diagnostics:** count samples and interruptions, and export a report.
- **Timing & Scanning:** speed of rows and keys, pauses, and an optional time limit for Help questions. When it runs out, nothing is spoken.
- **Gesture Configuration:** see what each movement does and try it. During a test, movements control nothing.
- **Calibration Management:** export a profile or import one. An imported profile is only used after you choose **Use**.
- **Accessibility & Display:** larger buttons, a stronger highlight, a theme that follows the computer.

**Development** marks settings without established limits. **Set by calibration** and **Fixed** mark values that cannot be changed there.

## If something does not work

| Problem | Try |
|---|---|
| Movements are ignored | Read the reason in the top bar; calibrate again |
| A calibration "cannot be used" | Follow the advice in the result. With the simulator, set **Signal condition** to Stable in the Signal Monitor |
| The wrong key is chosen | Increase **Time per row** under Advanced Settings, Timing & Scanning |
| No speech | Check **Speak aloud**, volume and voice in Settings |
| "Not saved" message | The browser blocks or has filled its storage; leave private browsing or free some space |

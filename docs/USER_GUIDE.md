# User guide

NeuroBridge is a research prototype. **Always keep another way to call for help.** Help requests are shown and spoken on this computer; nobody else is notified.

## The bar at the top

- **Simulated, Recorded, Live or Disconnected** tells where the signal comes from.
- **Signal quality** is measured from the signal. **No data** means that the device is connected but sends nothing; eye movements then have no effect.
- **Eye control** switches commands from eye movements on or off. With a device on a USB cable it stays off. Mouse and keyboard always work.
- The text beside it says what was recognised, or why a movement was ignored.
- **Simulate** adds a movement to the simulated signal, so you can try everything without hardware.
- **Record signal** saves up to 10 minutes.
- The thin line along the lower edge is the signal itself, as it runs now. It is not shown with reduced motion.

Every signal picture also shows its source by itself: a striped amber edge and the word SIMULATED for generated values, a dashed edge and REPLAY for a recording, a plain green edge for a connected device.

## Finding your way

The navigation at the left has seven groups: **Communication**, **Eye Control**, **Signal Lab**, **Recording & Data**, **AI & Recognition**, **Accessibility** and **Device & Settings**.

- Click the name of a group to fold it or open it again. A dot marks a folded group that holds the open screen.
- **… more** below a group shows what is needed less often.
- **Find a screen**, or **Ctrl K**, searches by name and by what something does, such as "voice", "contrast" or "csv". Up, down and Enter work. Without a word it lists what you used last.
- The **star** beside the title at the top keeps a screen under **Favourites**, above all groups. Press it again to remove it.
- **Narrow navigation** at the lower left leaves only the symbols.
- Below the list stands where the signal comes from and how good it is. It opens **Device**.

What you fold, mark and open stays like this in this browser.

## On a phone or tablet

- The bar at the bottom opens Dashboard, Read, Write and Help. **Menu** has every other screen, in the same groups, and the search.
- The bar is hidden while scanning runs, so a stray touch cannot leave the screen. Stop scanning to bring it back.
- Back returns to the previous screen.
- In the Advanced Settings, tap a title to open or close a group.
- Tap a chart to read its values.

## Movements

| Where | Look left / right | Blink | Double blink |
|---|---|---|---|
| Dashboard | choose Read, Write or Help | open it | |
| Read, texts | previous / next sentence, then the next text; left of the very first sentence are the phrases | start or stop reading aloud | back to the dashboard |
| Read, phrases | previous / next tile | start the moving highlight, then pick | stop it; then back to the groups; then dashboard |
| Write | move the marker, pauses scanning | start scanning, then pick row and key | one step back; when stopped, dashboard |
| Help | previous / next request | start scanning, then pick | stop scanning; when stopped, dashboard |
| All other screens | | | dashboard |
| When asked to confirm | left: cancel | nothing | confirm |

## Read

Read has two parts, **Phrases** and **Texts**. It opens with the one you used last.

**Phrases** says whole sentences without any typing. Choose a group such as *Yes or no* or *Feelings*, then a sentence. By eye, NeuroBridge asks first: double blink speaks, looking left cancels. With **Ask before** switched off in the settings it speaks at once. A click or a tap always speaks at once. **Often used** appears after you have used some. Above the tiles it says whether the voice is waiting, speaking or finished. Nobody is called or sent a message.

**Quick Needs** in the navigation opens the phrases directly.

**Texts:** choose a text, open a `.txt` or `.md` file (up to 2 MB), or paste one. Your own texts are gone after the page is closed.

## Write

1. Choose **Start scanning**, or blink.
2. Rows are marked one after another. Blink when the right row is marked.
3. Keys in this row are marked. Blink again.

The highlighted item at the moment your blink **began** is chosen. Scanning stops by itself after a few rounds without a choice. Word suggestions, undo and the number keys are part of the scan. **Fast scan** needs the fewest steps.

With a keyboard or a switch that sends Space: Space or Enter chooses, arrow keys move, Escape pauses and then stops.

NeuroBridge asks before speaking or clearing. Your draft stays when you leave the screen or reload the page.

## Help

Choose a request and confirm it. The screen then shows whether the voice is waiting, speaking or finished. "Spoken" means the browser reported the end of the sentence, not that someone heard it. You can add your own requests.

## Phrase Library

Every ready sentence, saved message and help request in one place, for somebody who prepares them with mouse, touch or keyboard.

- **Say** asks first. Then **Speak now** or a double blink speaks, **Cancel** or looking left does not. With **Ask before** switched off, phrases and messages are spoken at once. Help requests always ask.
- The pen adds a sentence to your message in Write. Nothing is spoken.
- **Add a request** makes a new one for Help. Only what you added yourself can be deleted here, and deleting asks first.

The library is not made for choosing by eye, because the list is long. **Quick Needs** is.

## Calibration

The top of the screen shows one of five states:

| State | Meaning |
|---|---|
| Not calibrated | Standard values are in use. They suit the simulator and belong to no person |
| Calibration in progress | Movements are measured and control nothing |
| Calibration complete | A saved profile is in use and fits the signal |
| Calibration invalid | The profile does not fit, for example because it was made with another source or filter. The reason stands below |
| Recalibration recommended | 6 of the last 10 movements were unclear, or the signal is more than twice as restless as during calibration |

The last one is advice by a simple rule. It does not stop anything and was not checked with people.

Six short steps measure your rest, noise, looks and blinks. Then save the profile. If a movement was not measured, a direction is exchanged, or the signal was too noisy, the result **cannot be used**. It then says why and what to do.

A device connected by USB cannot be calibrated, because this needs electrodes on a person. **Do not connect electrodes to anyone yet, by Bluetooth either: electrical safety is not confirmed.** A simulator profile never applies to a device. Calibrate again after placing electrodes anew, changing the filter, or when movements are often missed.

## Device

Works in Chrome or Edge with an NPG Lite board. A real board has sent raw data by USB, without electrodes. Bluetooth has not been tested with a real board. Read the safety notes on the Device screen first, and connect no electrodes to a person.

## Recordings

**Studio** records up to 10 minutes. While it runs, **Mark this moment** puts a note into the recording. The note says what happened, not what the person meant to do. **Stop and keep** ends it. The button **Record signal** at the top of every screen does the same and opens this screen when you stop. After 10 minutes a recording ends by itself and is kept; you then stay where you are.

**Look into a recording** shows one of them: where it comes from, its length and samples, whether samples are missing, both channels from beginning to end, every mark, and the numbers themselves. Click the picture, a mark or move the slider to see the samples of that moment. The line stops where samples are missing.

The recordings are also listed on the Device screen. Up to five are kept in this browser, also after a refresh. None is replaced: delete one you no longer need to record again. A browser can delete its data when space runs out, so press **CSV** or **JSON** for each recording you need and check that the file is in your downloads. Until then a warning stays on every screen, and the browser asks before you leave the page. A running recording is saved about once a second, with a connected device also while its tab is in the background. If the page closes while recording, usually about the last second is missing. The browser can still pause a page in the background, and power loss was not tested, so keep the tab visible for important recordings. The simulator almost stops in a background tab. Recordings are not encrypted: anyone who uses this browser profile can open them. If the signal source changes or the cable is pulled while recording, the recording ends and is kept. Replay is for viewing and never controls the app.

**Table** writes the same samples for other programs, such as the Chords CSV Plotter: names in the first row and `NaN` where samples are missing. It leaves out the notes about the recording, so keep the CSV or JSON file too.

You can also open files from other programs, for example from Chords. If a file does not say how many samples per second it holds, NeuroBridge asks. Enter the rate that was used for recording: with a wrong one, all times and frequencies are wrong.

## Hardware Centre

This page collects what is known about the board, and where each statement comes from: from Windows, from the browser, from the board, measured, or only by definition. What nobody could look at says "not known".

| Area | Use |
|---|---|
| Overview | Name, inputs, converter and sample rate of the board |
| USB diagnostics | The USB sockets of this computer, what arrives, every attempt to connect, and a log that can be filtered, copied and saved |
| Connection check | Eight steps from the socket to a steady signal. The step that fails says what to do |
| Signal quality | What the checks found on each input, with the limit, the reason and the moment |

"Device detected" only means that a chip with the right USB number is there. "Receiving data" only means that samples arrive. Neither says that the signal is good, and no check can tell whether electrodes are attached.

The page sees the USB sockets only on Windows, and only when NeuroBridge runs on the same computer with `npm run dev` or `npm run preview`. It looks and changes nothing. Elsewhere it says that it cannot look; connecting works all the same.

## Top of the page

The top bar shows the device, the theme button, settings and **Messages**, where earlier notices can be read again until the page is closed. The phrases on the Dashboard are added to your message in Write. They are not spoken until you choose to.

The brain on the Dashboard is an illustration, not a view of brain activity. Its light follows the eye signal. The button beside its note stops it, and **3D and light effects** under Settings turns it off. It also stays away with reduced motion, high contrast, or on a computer that would struggle.

## EOG Control Centre

Everything about the eye signal on one time axis: the signal as received and filtered, the movements found in it, how sure the recognition was, and the quality of every second.

- **Separate** and **Together** draw the two channels apart or in one field. Time window, height, zoom, pause and full screen work as in the Signal Visualizer.
- **Movements** lists everything that stood out from the resting level, also what was not used. Choose one to see its signal, the limits it had to reach, and the reason. **Table** saves the list.
- **Confidence** is a sum by fixed rules. It is not a probability, and it does not say how often NeuroBridge is right.
- **Mark this moment** puts a note into the picture, and into the recording if one is running.
- **Over time** shows quality, size, noise and confidence for up to 10 minutes.
- **Movements laid over each other** shows how alike several movements of one kind are.

An open connection only says that samples arrive. Whether electrodes touch the skin is not measured.

## Session Analytics

Choose the signal that is running or one of your recordings, and a second one to compare. You see its length, missing samples, quality, and what was recognised. **Report** saves these facts.

"Used" and "Not used" happened during the session. "Found again now" is calculated afterwards with the calibration you use today, so it can differ. How many movements were right, wrong or missed is shown for simulated sessions only, because only the simulator knows what was meant. For a real person it says **Not measured**.

## Recognition

What was recognised, how sure the rules were, and where they went wrong. **There is no trained AI model in NeuroBridge.** Movements are found by fixed rules with the limits of your calibration.

| Part | Shows |
|---|---|
| Overview | The newest movement, and how many of each kind were used or not since the source began |
| Confidence | How sure the rules were, movement by movement, and what the confidence was made of |
| Errors & evaluation | Why movements were not used. For the simulator also right, wrong and missed movements, precision, recall and F1. For a device it says **Not measured**, because nobody can know from the signal what the person meant |
| Method & model | The rules, their weights and the limits in use, and what is only planned |

## Looking closer at the signal

Beside the chart of the Signal Monitor, one tile for each channel shows the value now, the highest and lowest value of the last second, and how far the signal is from its detection limits. **Measured quality** shows every measured value on a bar with the two limits that the check uses.

In the Signal Monitor, **Freeze picture** stops the chart while the signal goes on. Then **Zoom in**, **Zoom out**, **Earlier**, **Later** and **Show all** move through the last 15 seconds. Dragging the picture does the same, and so does pinching on a touchpad. **3D** shows both channels as ribbons that run into the distance; use the flat chart to read values. The signal map draws one channel against the other. It does not show where someone looks.

**Signal Visualizer** shows every input of the board, raw and filtered. Choose the inputs, a window of 1 to 10 seconds, and the zoom. **Pause picture** and **Previous window** look back up to 60 seconds. The device, eye control and a recording go on meanwhile. Point at a line to read its value. The filters there change only the picture. **Both** shows the raw and the filtered signal one below the other. **Combined** draws them in one picture: the raw line in grey, moved so that it lies on the filtered one. The picture says by how much, and the values you read are the true ones.

Below the picture stands how many samples it shows and how many are missing. Missing samples are left open and marked with a yellow strip. ▲ or ▼ says that samples lie outside the chosen height. The filter panel says by how much the filters delay the line. **Save this window** writes the part on show as a table, with every input, raw and filtered.

The strip below the waveform is the last minute in small. Click it or move its frame, and the picture above shows that moment. A stopped picture can also be dragged. **Measure** stops the picture and puts two markers into it; drag them, or use the two sliders, to read the time between them and the values of every input.

**FFT Visualizer** shows which frequencies one input contains, with the power in five ranges and the Beta Candle. The names of the ranges come from EEG. NeuroBridge measures eye movements, so none of this says anything about the brain, concentration or mood. With the standard filter the candle stays small; choose **Raw** to see everything that arrived.

The peaks that stand out from the noise are numbered in the picture and listed below it. **Frequencies over time** shows the last minute: brighter means stronger, in the light theme darker. **Hold highest** adds a thin line with the highest value that every frequency has had since you switched it on. Hatched parts have no result because samples are missing. **How it is calculated** lists every formula with the numbers of this moment.

## Settings

Theme (light at first), high contrast, text size, reduced motion, 3D and light effects, voice, scanning speed, and which actions need confirmation. **Delete all my data** removes everything stored by NeuroBridge in this browser.

## Advanced Settings

It opens with an **overview**: every setting that differs from its standard value, each with a way back. Below it are ten sections with everything that can be adjusted. Changes apply at once, and each value can be reset. Many sections also have their own entry in the navigation.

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

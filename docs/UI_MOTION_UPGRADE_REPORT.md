# Motion and signal pictures

2027-01-01. This report follows the [premium redesign](UI_PREMIUM_REDESIGN_REPORT.md) and the [3D interface](UI_CINEMATIC_UPGRADE_REPORT.md).

![Signal Monitor, Combined view, Help and Settings](ui/motion-overview.jpg)

All pictures show the simulator, and say so in the picture itself.

## 1. What is new

| Screen | Change |
|---|---|
| Every signal picture | Shows its source by its edge and by a word behind the lines: SIMULATED, REPLAY, or nothing for a device that is measuring now. A screenshot can no longer be mistaken for a real measurement |
| Top bar | A thin line shows the signal as it runs, on every screen |
| Signal Monitor | One tile for each channel: value now, highest and lowest of the last second, distance to the detection limits. Five bars show the measured quality with the two limits that the check really uses |
| Signal Visualizer | **Combined** shows the raw and the filtered line in one picture. A change between Raw, Filtered, Both and Combined fades over |
| FFT Visualizer | **Hold highest** keeps the highest value of every frequency. Point at the picture to read it |
| Help | Every request has its own symbol, on the card and in the question. The urgent ones are larger |
| Write | Save and Copy show a tick when they are done |
| Settings | Themes are chosen from small pictures. Another theme or contrast fades over the page |
| Navigation | The symbol of the chosen screen draws itself once. The menu fits a window of 900 pixels without scrolling |
| Loading | A screen that comes slowly shows its shape first. All others are fetched in advance, so they open at once |
| Everywhere | New checkboxes, lists, switches and notes in one style |

![Light theme and phone](ui/motion-themes.jpg)

## 2. Movement

- **One set of times.** 120, 200 and 280 milliseconds for controls and panels, one curve for arriving and one for leaving. Pictures of signals appear in 620 milliseconds
- **Nothing waits for an animation.** What arrives can be used from its first moment, and what leaves is out of reach at once. During a change of theme every button can be pressed
- **Movement never changes a value.** Lines are drawn from the samples as they are. While one picture fades into another, both hold real values
- **Reduced motion** stops all of it. The thin line in the top bar is then left out, and pictures change at once

## 3. How honest the pictures are

- In **Combined**, the raw line is moved so that both lie on each other; an input with counts around 2000 would otherwise be far away. The picture says by how much. The values you read are not moved
- **Hold highest** keeps only calculated values. It never fades them or fills gaps, and starts again with another source, input or choice
- The quality bars use the same rules as the existing quality check. A test compares both
- No unit was invented. A board without calibration still shows counts

## 4. Tests

| Check | Before | Now |
|---|---|---|
| Unit tests | 302 of 302 | **309 of 309** |
| Browser tests in Chrome | 140 | **150 of 150**, ten of them new |
| Types, production build | no errors | no errors |

What the tests found on the way:

- **Three faults of this upgrade** in the first run, all repaired: a theme change that blocked presses for a quarter of a second, Help cards that were too wide on the smallest phone with the largest text, and small pictures without a name for screen readers.
- **Looking at the screens** showed two more: squeezed colour marks in the Monitor on a phone, and links between the steps of the Processing Lab that pointed out of the card.
- **One test failed only now and then, and was right.** A new picture is uncovered from left to right, and the part still covered did not take a tap. It does now, and the test checks it at the very first moment.
- **Eight tests, four of them new, measured at the wrong moment** on a slow or busy computer. Each was traced to its reason before it was changed. They now start watching before the press, or wait until the page rests. No check was removed and no limit was loosened. One of them uses the 10-second window, because a gap had left the 5-second one before the busy computer looked.
- **One run does not count.** A second test run was working on the same computer at the same time, and everything took twice as long.

## 5. Performance

Measured on this laptop in Chrome, 1440×900, **on battery**, one after the other with the version before the upgrade. Differences of a few percent, or of a few pictures on the slowed processor, lie within the spread of two measurements.

| Screen | Pictures per second, before and now | Main thread busy, before | Now |
|---|---|---|---|
| Dashboard in 3D | 60, 60 | 13 % | 22 % |
| Signal Monitor | 60, 60 | 23–24 % | 20–23 % |
| Signal Visualizer, 6 inputs, 10 s | 60, 60 | 29 % | 28 % |
| The same, Combined | –, 60 | – | 33 % |
| FFT Visualizer, 6 inputs | 60, 60 | 34 % | 22 % |
| Signal Monitor, processor at a quarter of its speed | 56–60, 55–62 | 67–80 % | 89–93 % |

At first the new tiles and the line in the top bar slowed the Monitor to 34–44 pictures on the slowed processor. They now share one beat of 20 times a second and write only what has changed. No block was longer than 50 ms at full speed. Memory stays below 10 MB.

## 6. Hardware

No board was connected. Everything here was tested with the simulator, with replayed simulations and with an artificial board. Protocol, recording format, filters for eye control, recognition and calibration were not touched.

## 7. Limits

- Not tried with the real board, on a real phone, with a screen reader, or in browsers other than Chrome.
- The own arrow of the lists appears in browsers that support it. Others show their usual one.
- A change of theme fades colours. Charts change at once, or fade as a whole.
- No users have judged the new look.

## 8. Files

**No new dependency.** Motion, three and Lucide were there before.

| | Files |
|---|---|
| New | [ChannelMeters](../src/components/ChannelMeters.tsx), [QualityGauges](../src/components/QualityGauges.tsx), [SignalEdge](../src/components/SignalEdge.tsx), [HelpSymbol](../src/components/HelpSymbol.tsx), [ThemeTiles](../src/components/ThemeTiles.tsx), [ScreenSkeleton](../src/components/ScreenSkeleton.tsx), [screen](../src/components/screen.tsx), [SourceWord](../src/components/visualizer/SourceWord.tsx), [peakHold](../src/dsp/peakHold.ts), [qualityGauge](../src/utils/qualityGauge.ts), and two test files |
| Changed, look and movement | [index.css](../src/index.css), [motion.ts](../src/motion.ts), [ui.tsx](../src/components/ui.tsx), [Motion.tsx](../src/components/Motion.tsx), [App.tsx](../src/App.tsx), [Sidebar](../src/components/Sidebar.tsx), [SignalBar](../src/components/SignalBar.tsx) |
| Changed, signal pictures | [canvasKit](../src/components/visualizer/canvasKit.ts), [WaveScope](../src/components/visualizer/WaveScope.tsx), [SpectrumPlot](../src/components/visualizer/SpectrumPlot.tsx), [Spectrogram](../src/components/visualizer/Spectrogram.tsx), [Controls](../src/components/visualizer/Controls.tsx), [EogWaveformCanvas](../src/components/EogWaveformCanvas.tsx), [LabWaveformCanvas](../src/components/LabWaveformCanvas.tsx), [SignalRibbons](../src/components/SignalRibbons.tsx), [signalView](../src/dsp/signalView.ts) |
| Changed, screens | Dashboard, Device, Signal Monitor, Signal Visualizer, FFT Visualizer, Processing Lab, Write, Help, Settings, [NpgLitePanel](../src/components/NpgLitePanel.tsx), [TimingSection](../src/components/advanced/TimingSection.tsx), [ConnectionCheck](../src/components/hardware/ConnectionCheck.tsx) |
| Tests | [e2e.ts](../scripts/e2e.ts): ten new tests. Four older ones look at the right moment now, and one also checks that a picture can be tapped at once |

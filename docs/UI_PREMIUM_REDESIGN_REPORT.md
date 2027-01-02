# Premium interface redesign

2026-12-28. This report follows the [earlier motion and design report](UI_MOTION_DESIGN_REPORT.md), whose pictures show the look before.

![Dashboard, Read, Write and Help](ui/premium-overview.jpg)

More pictures: [signal screens](ui/premium-signal.jpg), [history and settings](ui/premium-records-settings.jpg), [light and high contrast](ui/premium-themes.jpg), [phone](ui/premium-phone.jpg). All show the simulator.

## 1. Before

The app worked and passed its tests, but looked plain.

- One teal accent stood for selected, healthy, horizontal channel and "used" at the same time.
- No place in the top bar showed the device, earlier messages, the theme or settings.
- The dashboard did not show recordings, recent activity or phrases.
- Panels vanished without a transition.
- The Processing Lab had its own colours, buttons and tables.

## 2. Design system

All values are `--nb-*` tokens in `src/index.css`, for light, dark and high contrast.

| Colour | Meaning |
|---|---|
| Electric blue | Selected, active, main action |
| Green | Connected, good signal, movement used, finished |
| Amber | Simulated, caution |
| Red | Problem, recording, urgent |
| Cyan and violet | Horizontal and vertical channel, always with a name or dash pattern |

Surfaces are midnight navy and charcoal. Radii are 16, 10 and 7 px. A state always has a word or symbol, never colour alone.

## 3. Screens

| Screen | Changes |
|---|---|
| Shell | Navigation that can be narrowed and stays so; device state, messages, theme and settings at the top |
| Dashboard | Overview with Read, Write and Help; four status tiles; signal; device; phrases; recordings; recent activity |
| Read | Playback at the top with large button, speaking indicator, progress, place where reading stopped, voice settings |
| Write | Steps Row, Key, Confirm while scanning; larger suggestions; panels that open and close smoothly |
| Help | Steps Choose, Confirm, Spoken; "Not spoken yet" until confirmed; bar for the time limit, if one is set |
| Device, recordings | Small picture of each recording, five places, "Recording now" |
| Calibration | Green steps when measured, tick when complete, limits as separate values |
| Signal Monitor | Instrument head, line samples on the switches, lowest, highest, range and RMS of the samples |
| Processing Lab | Steps in the order they really run, with "Off" or "Skipped"; same parts and colours as the other screens |
| Session History | Number of entries of each type, clearer details |
| Settings, Advanced Settings | Grouped section list, uniform cards, what fills the storage |

A phrase on the dashboard is added to the message in Write. It is not spoken.

## 4. New components

`Motion`, `Notifications`, `DeviceChip`, `RecordingThumb`, `ChannelStats`, `VoiceFields`, `connectionStatus`, `utils/signalSummary`, and in `ui.tsx`: `Stepper`, `VoiceBars`, `Trace`, `Fact`, `StatusLight`.

## 5 to 7. Open source, dependencies, licences

| Project | Licence | Decision |
|---|---|---|
| Motion 15.0.3 | MIT | **Added.** Brings framer-motion, motion-dom and motion-utils, all MIT |
| Lucide, Tailwind CSS | ISC, MIT | Already in use, not changed |
| shadcn/ui, Radix | MIT | Not added. Dialogs, menus and switches are already accessible native elements |
| Recharts | MIT | Not added. It redraws SVG for each sample; the signal needs a canvas |
| React Bits | MIT with Commons Clause | Not used. The clause limits commercial use |

No code was copied from any of them. Notices: `public/third-party-licenses.txt`, [dependencies](open_source/DEPENDENCIES.md), [licence register](open_source/THIRD_PARTY_LICENSE_REGISTER.md), [software list](open_source/sbom.cdx.json). `npm audit`: 0 known problems.

## 8. Motion

- What arrives can be used from its first frame. What leaves is out of reach at once.
- Motion handles panels that leave the page. Everything else is CSS. If Motion does not load, panels still open and close.
- Scanning, time limits and confirmations never depend on an animation.
- "Reduced" in Settings or in the operating system removes the movement and draws the signal twice a second.

## 9. Accessibility

- The automatic check covers names, headings, contrast, text size, cut-off text and target sizes. It passes on every screen in light, dark and high contrast.
- New: the narrow navigation keeps its names, Escape closes the messages and returns the focus.
- The Help question still has two steps, starts on Cancel, and ignores a double tap.

## 10. Sizes

Checked from 320 to 1440 px. The redesign first made the phone dashboard wider than the screen once a recording existed. This was found by looking at it, corrected, and is now covered by a test that checks every screen with a recording and a draft.

## 11. Performance

Old and new version on the same computer, one after the other:

| | Before | After |
|---|---|---|
| First paint, median of 12 | 224 ms | 248 ms |
| Main thread on the Signal Monitor | 13.9 %, 13.8 % | 17.8 %, 14.9 % |
| Long tasks in 10 s | 0 | 0 |
| Memory | 4.0 MB | 4.4 MB |
| First JavaScript, compressed | 141 kB | 158 kB, and 27 kB later |
| Styles, compressed | 12.2 kB | 13.7 kB |

The new look costs a little. No delay was measured.

## 12 and 13. Tests and build

| Check | Before | After |
|---|---|---|
| Type check | passed | passed |
| Unit tests | 167 of 167 | 172 of 172 |
| Browser tests, Chrome | 98 of 98 | 102 of 102 |
| Production build | passed | passed, no warnings |

No test was removed, and no condition was relaxed. Two tests failed now and then on the busy computer because the test program acted late. They now wait or count inside the page:

- "late samples are not reported as lost": the loss was ended too late.
- "a changed direction blocks the device": the click came while the page was still scrolling.

A third, "reduced motion slows the chart", counted 7 redraws instead of at most 6 in the first run, with five test programs at once. It passed alone and in every later run, and was not changed.

The final run of all 102 passed after that.

**Not changed:** signal engine, filters, recognition, device protocol, recording format and storage, exports, firmware. The folders `src/engine`, `src/device`, `src/hooks` and `src/data` are identical to before the redesign. One new entry in the browser's storage remembers the narrow navigation.

## 14. Not verified, and limits

- No test with the real NPG Lite after the redesign. The tests use an artificial board.
- No screen reader, real phone, or browser other than Chrome.
- Whether a voice can be heard: tests use a stand-in for speech.
- No users have tried the new design.
- Below 360 px the Messages button is hidden to leave room for the title. Messages still appear when they happen.
- Messages are kept only until the page is closed.
- Eye control with real signals remains untested, see [known issues](FINAL_KNOWN_ISSUES.md). This is research software, not a medical device.

## Important files

| Area | Files |
|---|---|
| Look | `src/index.css`, `src/components/ui.tsx` |
| Shell | `src/App.tsx`, `Sidebar.tsx`, `SignalBar.tsx`, `DeviceChip.tsx`, `Notifications.tsx`, `Toaster.tsx` |
| Motion | `src/components/Motion.tsx`, `src/motionFeatures.ts` |
| Screens | `DashboardView`, `ReadModeView`, `WriteModeView`, `HelpModeView`, `SignalMonitorView`, `SignalLabView`, `CalibrationView`, `SessionHistoryView`, `RecordingsCard`, `advanced/*` |
| Charts | `EogWaveformCanvas.tsx`, `LabWaveformCanvas.tsx`, `ChannelStats.tsx`, `RecordingThumb.tsx`, `src/utils/signalSummary.ts` |
| Tests | `scripts/e2e.ts`, `src/utils/signalSummary.test.ts` |

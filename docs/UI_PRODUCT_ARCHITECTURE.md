# NeuroBridge: visual and navigation architecture

Written on 1 January 2027, after the [feature inventory](UI_PRODUCT_FEATURE_INVENTORY.md) and before the first change to the code. Corrected on 2 January 2027 to what was built; [section 8](#8-where-the-proposal-was-changed) says what differs from the proposal.

## 1. Principles

- Nothing is taken away. Every screen, its name and its way of working stay.
- Communication comes first, in the navigation and on the Dashboard.
- Every entry leads to something that works. What is planned is named as planned, inside the screen it belongs to, and never as a dead button.
- Numbers come from the engine. A screen that has none says so.

## 2. Navigation

Seven groups. **Bold** = always visible while its group is open. The others appear with "More", and in the search.

| Group | Entries |
| --- | --- |
| Communication | **Dashboard, Read, Write, Help, Quick Needs, Phrase Library** (new)**, Session History** |
| Eye Control | **Calibration, Gesture Configuration, Timing & Scanning**, Calibration Management |
| Signal Lab | **EOG Control Centre, Signal Monitor, Signal Visualizer, FFT Visualizer, Processing Lab**, Signal Configuration |
| Recording & Data | **Recordings** (new)**, Session Analytics**, Data & Storage |
| AI & Recognition | **Recognition, Confidence Analysis, Errors & Evaluation, Method & Model** (new) |
| Accessibility | **Accessibility & Display, Communication Settings** |
| Device & Settings | **Device, Hardware Centre, Settings, Advanced Settings**, Device Connection, Connection Diagnostics, System Information |

- "AI Intelligence" is named **AI & Recognition**, and its screen **Recognition**, because there is no trained model. That is the first sentence on the screen.
- Groups fold, and stay as they were left. The group of the open screen is marked while it is folded.
- **Search** (Ctrl K or the field at the top) finds screens, sections and words such as "dwell", "voice" or "csv". Without a word it shows favourites and the screens used last.
- **Favourites** stand at the top of the navigation once there are any.
- **State**: source and quality stand below the list, always visible, and open Device.
- **Path**: the line at the top names the group, the screen and the part of it, as far as there is room. The name of the screen is never cut.
- On a phone the bar at the bottom keeps the four communication screens. The menu holds the rest in the same groups.

## 3. Colour

The requested palette is the base. Each colour was checked against its ground before it got a task. Text needs 4.5 : 1, lines and symbols 3 : 1.

| Requested | On white | Task |
| --- | --- | --- |
| Midnight navy `#101B30` | – | ground of the dark theme, hero of the Dashboard |
| Sidebar `#15243A` | – | navigation, in both themes |
| Royal blue `#326BDB` | 4.9 : 1, but 4.2 : 1 on a selected row | buttons and marks. Links and words on tinted ground use the deeper `#1F4FB0` |
| Cyan `#27C5D9` | 2.1 : 1 | highlights on navy and in gradients. The line of the horizontal channel on white is `#0B8BA3` |
| Lavender `#9275E8` | 3.5 : 1 | symbols, gradients. The line of the vertical channel on white is `#7A58DC` |
| Teal `#18A999` | 2.9 : 1 | symbols on navy. "Healthy" in words on white is `#0B6B5F` |
| Background `#F4F7FC`, surface `#FFFFFF`, text `#172438` | 15.6 : 1 | as asked |
| Secondary text `#64748B` | 4.8 : 1, but 4.4 : 1 on the background | `#52617A`, one step darker, so that it can be read everywhere |

The pair of the two signal channels also passed the check for colour-blind readers. High contrast keeps its own colours.

Gradients appear in four places only: the hero, the symbol of a screen, the mark of the selected entry, the first button of a screen.

## 4. Form

- Type: Plus Jakarta Sans for words, IBM Plex Mono for numbers. Both are in the project already.
- Radii 7, 10, 16 and 20 px. Shadows in two steps, soft and navy. No glow on things that only inform.
- Motion as it is: 120, 200 and 280 ms, one curve, nothing with reduced motion.
- The light theme is the standard for new users, because the requested palette is a light one. Whoever has chosen a theme keeps it.

## 5. Screens

| Phase | Work |
| --- | --- |
| 2 | Tokens, navigation, search, favourites, state |
| 3 | Dashboard: communication first, quick needs, personal setup, readiness. Phrase Library |
| 4 | Calibration and eye control reachable directly, with the limits of EOG explained |
| 5 | Signal Lab: colours and frames of the charts. No change to how they calculate |
| 6 | Recordings: record, mark, library, looking into one recording |
| 7 | Recognition: overview, confidence, errors and evaluation, method. Settings |
| 8 | Keyboard, touch, four widths, contrast, reduced motion |
| 9 | All tests, types, build, pictures, report |

## 6. What is not touched

The engine, the filters, the recognition, calibration rules, speech, the recording format, the connection to the board, exports, and all stored data. New stored values are only: folded groups, favourites and recently used screens.

## 7. Dependencies

None are added.

## 8. Where the proposal was changed

| Proposed | Built | Why |
| --- | --- | --- |
| One entry "Recognition" | Four entries, one for each part of the screen | Confidence, errors and method are what people look for by name |
| "Advanced Settings" opens its first section | It opens an overview: what differs from the standard, and the way to every section | Without it, the entry could never be marked as the open one |
| Charts stand on the surface colour | A ground of their own (`--nb-plot`) | On white, the pale grid and the line of a resting signal were hard to tell apart |
| The path at the top from a fixed window width on | From the room that is really there | With large text the same window holds less |

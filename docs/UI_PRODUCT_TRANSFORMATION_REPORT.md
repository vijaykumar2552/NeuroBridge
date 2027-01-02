# Product redesign: navigation, design and new screens

2027-01-02. Before the work: [feature inventory](UI_PRODUCT_FEATURE_INVENTORY.md) and [architecture](UI_PRODUCT_ARCHITECTURE.md). This report says what was built, how it was checked, and what is still missing.

![Dashboard, Phrase Library, Recordings and Recognition](ui/product-overview.jpg)

All pictures show the built-in simulator. **No board, no electrodes and no person were involved.** Nothing here says how well NeuroBridge reads real eye movements.

## 1. In short

- Every screen, setting and way of working from before is still there. Nothing was simplified away.
- The flat list of screens became **seven groups** with search, favourites and the state of the signal.
- Three screens are new: **Phrase Library**, **Recordings** and **Recognition**. The Advanced Settings have a new first page.
- The requested colours are in use in both themes. Where one could not be read well enough, a darker step of it is used, see [section 4](#4-design).
- No engine, filter, recognition rule, speech logic, recording format or board protocol was changed. No package was added.

## 2. Navigation

| Group | Entries |
|---|---|
| Communication | Dashboard, Read, Write, Help, Quick Needs, Phrase Library, Session History |
| Eye Control | Calibration, Gesture Configuration, Timing & Scanning, *Calibration Management* |
| Signal Lab | EOG Control Centre, Signal Monitor, Signal Visualizer, FFT Visualizer, Processing Lab, *Signal Configuration* |
| Recording & Data | Recordings, Session Analytics, *Data & Storage* |
| AI & Recognition | Recognition, Confidence Analysis, Errors & Evaluation, Method & Model |
| Accessibility | Accessibility & Display, Communication Settings |
| Device & Settings | Device, Hardware Centre, Settings, Advanced Settings, *Device Connection*, *Connection Diagnostics*, *System Information* |

Entries in *italics* appear with "more", and always in the search.

- **Every entry opens a place of its own.** A browser test goes through all of them.
- **Search** with Ctrl K, also while writing. It knows what a place does: "contrast" finds Accessibility & Display.
- **Favourites** by the star beside the title, and the screens used last in the search.
- Groups fold. A folded group shows that it holds the open screen.
- Source and signal quality stand below the list and lead to Device.
- On a phone: a bar with the four communication screens, and a menu with the same groups.

## 3. Screens

| Screen | What is new |
|---|---|
| **Dashboard** | Communication first: Read, Write, Help with what is waiting there, then six quick actions. Phrases, your setup, readiness of device, signal, calibration and recordings, the newest recognised movement with its reason, recent recordings and activity |
| **Phrase Library** (new) | All ready phrases, saved messages and help requests, with search and counts. Say, put into the message, add, delete |
| **Quick Needs** | The phrase board of Read, now with an entry of its own |
| **Recordings** (new) | Record with a live picture, mark moments, keep, replay, download. Look into one recording: facts, missing samples, both channels from beginning to end, every mark, every sample |
| **Recognition** (new) | Newest movement, counts of used and not used, spread of the confidence and what it was made of, reasons for not using a movement, a table of meant and given, precision, recall and F1 for the simulator, and the rules with their limits |
| **Advanced Settings** | First page: every setting that differs from its standard, with the way there and back |
| **Header** | The path to the open place, as far as there is room |
| **Stopping a recording** | Opens Recordings with the new recording, in place of the bottom of the Device screen. Whoever is on Device stays there |
| **Charts** | A ground of their own, the two channel colours everywhere, a line that breaks only where samples are missing |

**What Recognition does not claim.** Its first sentence is "There is no trained AI model in NeuroBridge." Confidence is called a sum by fixed rules. For every source except the simulator, errors are "Not measured". A model version, training data and accuracy for people are listed as planned, with the reason why they are missing.

**Where somebody looks for something that is not there**, the app explains it: choosing by resting the eyes under Timing & Scanning, a free sensitivity slider under Method & Model, labels for training data beside the marks.

## 4. Design

| | |
|---|---|
| Colours | The requested navy, royal blue, cyan, lavender and teal. The navigation is navy in both themes |
| Changed for reading | Secondary text `#52617A` in place of `#64748B`, which has only 4.4 : 1 on the page background and needs 4.5. On white, the channel lines are `#0B8BA3` and `#7A58DC`, darker steps of the cyan and lavender, which have 2.1 and 3.5 : 1 |
| Gradients | In four places: the hero, the symbol of a screen, the marked entry, the first button |
| Standard theme | **Light for new users**, because the requested palette is a light one. Whoever has chosen a theme keeps it. It is under Settings > Theme |
| Type | Plus Jakarta Sans and IBM Plex Mono, as before, both included |
| Motion | As before: 120, 200 and 280 ms. New: the mark glides between entries, groups unfold, bars grow. Nothing waits for it, and reduced motion stops it |

## 5. Accessibility

- New screens work by mouse, touch and keyboard. Questions in them are answered by eye like all others: a double blink confirms, looking left cancels.
- The search is operated by keyboard alone: type, up and down, Enter, Escape.
- Every new screen was checked with content for contrast, names, size of targets, cut text and sideways scrolling: two themes, five widths from 1440 to 320 pixels. The empty screens also with high contrast and the largest text.
- No state is shown by colour alone. Charts name their values for screen readers.
- Not everybody can make every movement. Scanning works with one movement, all keys work without any, and limits are measured per person.

**Not there:** settings of their own for several people on one computer (calibration profiles exist), choosing by resting the eyes, and a reminder to rest.

## 6. Code

| | |
|---|---|
| New | `navigation.ts`, `Finder.tsx`, `SourceState.tsx`, `SayQuestion.tsx`, `PhraseLibraryView.tsx`, `RecordingsView.tsx`, `RecognitionView.tsx`, `advanced/AdvancedOverview.tsx`, `advanced/changed.ts`, `utils/recognitionReport.ts`, `utils/recordingLook.ts` |
| Rebuilt | `Sidebar.tsx`, `DashboardView.tsx`, colours and navigation in `index.css` |
| Changed | `App.tsx` and 28 other files, mostly colours of charts and links to the new places |
| Stored | One new value in the browser: folded groups, favourites and places used last. "Delete all my data" removes it. Nothing that was stored before is read or written differently |
| Packages | none added, none changed |
| Size | {{SIZE}} |

## 7. Tests

| Check | Before | Now |
|---|---|---|
| Types (`npm run lint`) | no errors | {{LINT}} |
| Unit tests (`npm test`) | 380 of 380 | {{UNIT}} |
| Browser tests (`npm run e2e`) | 170 of 170 | {{E2E}} |
| Production build (`npm run build`) | no errors | {{BUILD}} |

**First complete run with the redesign: 170 tests, 162 passed, 8 failed.** All eight were explained and resolved:

| Failed | Cause | Done |
|---|---|---|
| Title cut at 1024 × 768 by touch, at 640 × 400, and on the smallest phone with the largest text | The new path at the top took room from the title | The path now shows only what fits; the title is never cut |
| Recognition and Recordings wider than the window (three tests) | New layouts followed the window instead of the room beside the navigation | They follow their own width |
| "advanced: display choices work and stay" | It expected the dark standard theme | The test now starts from the light one and checks the same things in reverse |
| "a marked moment is in the signal and in the recording" | The page was still gliding to the field when the test clicked. The code from before fails in the same way | The test waits until nothing moves |

**Existing tests that were changed**

| Test | Change |
|---|---|
| Lists of screens and sections | Three screens and the overview page added |
| "phone menu": | Presses "Settings" by its exact name, because "Communication Settings" now comes first |
| "colours …" | Scrolls the navigation to an entry before checking that it can be pressed |
| "advanced: display choices …" and "a marked moment …" | As above |
| Twelve places where a recording is stopped | The app now opens Recordings afterwards, which has the new recording in front. Before, it opened Device, where the list stands at the bottom |
| Unit test of the stored theme | Compares with the standard value instead of "dark" |

No test was removed, and no limit was changed.

**New browser tests:** {{NEWTESTS}}

## 8. Faults found on the way

These were in the program before the redesign:

- **Bars of the confidence always looked full** in the Control Centre, whatever the number beside them said. The width was written as "87 %" with a space, which browsers ignore. The numbers were right. Fixed, with a test that compares bar and number.
- The logo had no colour in the menu of a phone.
- With high contrast, free places for recordings looked taken.
- In narrow windows, the two panels beside the 3D picture of the Dashboard were cut off.
- **When a recording reached its limit of 10 minutes, the app opened another screen by itself**, even while somebody was writing or asking for help. Now a message appears and the screen stays.
- While the browser was still reading the stored recordings, the app said "No recordings". It now says that it is reading them.
- The page opened in dark colours for a moment before it became light. The colours are now set before the first picture.
{{FOUND}}

## 9. Speed

{{PERF}}

## 10. Known limits

- Tested with the simulator and artificial boards only. Chrome only. No screen reader, no real phone, and nobody who depends on such a program.
- Some parts of the request need what does not exist yet: results of a trained model, its version, and errors for real people. They are named as missing and not imitated.
- Choosing the sample rate is not offered, because the firmware of the board fixes it.
- All others: [known issues](FINAL_KNOWN_ISSUES.md).

## 11. Protected things

{{PROTECTED}}

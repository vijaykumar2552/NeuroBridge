# NeuroBridge: feature inventory

Made on 1 January 2027 by reading every screen and its code, before the product redesign began. It lists what existed then, how well it worked, and where it was to be found afterwards. **What became of every item of class 2, 3 and 4 stands [at the end](#state-after-the-redesign).** The tables before it are left as they were written.

**Classes**

1. Implemented and working.
2. Implemented, but hard to find or in need of a better form.
3. Partly implemented. What is missing is said.
4. Planned or not implemented. The app must not pretend otherwise.

"Working" means: covered by the automated tests, with a simulated signal or an artificial board. Nothing here was tested with electrodes or on a person.

## A. Communication

| Feature | Where today | Class | Place after the redesign |
| --- | --- | --- | --- |
| Overview with what is waiting in Read, Write and Help | Dashboard | 1 | Communication > Dashboard |
| Choosing Read, Write or Help by eye | Dashboard | 1 | the same |
| Texts read aloud: sentence by sentence, with word highlight, stop, next, previous, from start | Read | 1 | Communication > Read |
| Opening a text file, pasting a text, sample texts | Read | 1 | Read |
| Reading layout, text size, calm layout | Read | 1 | Read |
| Whole sentences in eight groups, chosen in two steps | Read, second tab | 2: hidden behind a tab | Communication > Quick Needs, and still the tab |
| Scanning keyboard with four layouts | Write | 1 | Communication > Write |
| Word suggestions and learned words | Write | 1 | Write |
| Questions before speaking and clearing | Write, Read, Help | 1 | the same |
| Undo, copy, save, speak again, add to Help | Write | 1 | Write |
| Ready phrases inside Write | Write, drawer | 1 | Write, and Phrase Library |
| Saved messages | Write, drawer | 2: only visible while writing | Write, and Phrase Library |
| Help requests in three groups, spoken only after a yes | Help | 1 | Communication > Help |
| Own help requests: add and delete | Help, Advanced Settings | 1 | Help, and Phrase Library |
| All phrases, messages and requests in one place, with search | nowhere | 4 | **new:** Communication > Phrase Library |
| History of what was spoken, read and asked for; search, filter, copy, CSV, JSON, delete | Session History | 1 | Communication > Session History |
| Calling or messaging another person | nowhere | 4: not planned without a safety review | says so in Help |

## B. Eye control and calibration

| Feature | Where today | Class | Place after the redesign |
| --- | --- | --- | --- |
| Guided calibration in steps, measured from the running signal | Calibration | 1 | Eye Control > Calibration |
| Quality report of a calibration, with the reasons when it fails | Calibration | 1 | Calibration |
| Personal profiles: save, compare, activate, delete | Calibration | 1 | Calibration, Calibration Management |
| Profiles as files: export, import, rename | Advanced Settings | 2: four clicks away | Eye Control > Calibration Management |
| Testing a calibration, running signal or fixed examples | Calibration | 1 | Calibration |
| What each movement does, and a place to try it | Advanced Settings | 2 | Eye Control > Gesture Configuration |
| Giving a movement another meaning | nowhere | 4: fixed on purpose, the app says why | Gesture Configuration |
| Scanning speed, rounds, automatic start, pause after a selection | Settings, Advanced Settings | 2: in two places | Eye Control > Timing & Scanning |
| Dwell: selecting by resting the eyes on a target | nowhere | 4: EOG measures movements, not where somebody looks | Timing & Scanning says what there is instead |
| Blink length for deliberate blinks | measured by calibration | 1 | Calibration |
| Sensitivity as a slider | nowhere | 4: limits come from calibration, a free slider could make unsafe ones | Calibration |

## C. Signal Lab

| Feature | Where today | Class | Place after the redesign |
| --- | --- | --- | --- |
| Signal, recognition and quality on one time axis | EOG Control Centre | 1 | Signal Lab > EOG Control Centre |
| Horizontal and vertical channel, separate or together | Control Centre, Monitor | 1 | the same |
| Live monitor with limits, movements, freeze and a closer look | Signal Monitor | 1 | Signal Lab > Signal Monitor |
| Simulator: condition, size, drift, noise, head movement, mains hum | Signal Monitor | 1 | Signal Monitor |
| All inputs with zoom, pan, rulers, measurements, picture and table | Signal Visualizer | 1 | Signal Lab > Signal Visualizer |
| Spectrum, bands, spectrogram, peak, noise floor | FFT Visualizer | 1 | Signal Lab > FFT Visualizer |
| Filters of the picture, which change no recording | Visualizer, FFT | 1 | the same |
| Before and after filtering, steps of the processing, CSV import | Processing Lab | 1 | Signal Lab > Processing Lab |
| Signal quality with reasons | five screens | 1 | the same, and always beside the navigation |
| Source, filters and chart settings | Advanced Settings | 2 | Signal Lab > Signal Configuration |
| Contact of electrodes | nowhere | 4: the board does not measure it | the app says so |
| Values in microvolts for the real board | nowhere | 4: the amplification is not confirmed, so values stay in counts | the app says so |

## D. Recording and data

| Feature | Where today | Class | Place after the redesign |
| --- | --- | --- | --- |
| Recording of raw and filtered signal, up to 10 minutes | button in the header | 1 | header, and **new** Recordings |
| Five kept recordings, replay, delete with a question | Device, at the very bottom | 2: nobody looks for recordings under "Device" | Recording & Data > Recordings. The list under Device stays |
| CSV, JSON and table for other programs; opening CSV files | Device | 1 | Recordings, Device |
| Recovery after a crash, warning about recordings that were not downloaded | every screen | 1 | the same |
| Marking a moment with words | Control Centre | 2 | Control Centre, and Recordings |
| Looking into one recording: facts, marks, samples, soundness | nowhere | 4 | **new:** Recordings |
| Quality report, comparison of two sessions, report as a file | Session Analytics | 1 | Recording & Data > Session Analytics |
| Labels for training data (what the person meant to do, by time span) | nowhere | 4: needs a change of the recording format, which is not authorised | not shown |
| Where data is, and how much | Advanced Settings | 1 | Recording & Data > Recording & Data |

## E. Recognition ("AI")

There is **no trained model** in NeuroBridge. Movements are recognised by fixed rules with limits from the calibration. Everything below has to say so.

| Feature | Where today | Class | Place after the redesign |
| --- | --- | --- | --- |
| Newest movement with confidence and the reason | Control Centre, signal bar | 1 | Control Centre, and **new** Recognition |
| List of movements, used and not used, why, as a table file | Control Centre | 1 | the same |
| Parts of the confidence | Control Centre | 1 | the same |
| Spread of the confidence over a session | nowhere | 4 | **new:** Recognition |
| Most frequent reasons for not using a movement | nowhere | 4 | **new:** Recognition |
| Precision, recall, missed and false commands | Session Analytics, simulator only | 1 | Session Analytics, and Recognition |
| F1 and confusion matrix | nowhere | 4 | **new:** Recognition, simulator only |
| The same numbers for a person | nowhere | 4: needs a labelled data set of real movements | shown as "not measured" |
| Facts about the method, its limits and its weights | in the documentation | 2 | **new:** Recognition |
| Trained model, its version, predictions | nowhere | 4: planned | Recognition says "none" |

## F. Accessibility

| Feature | Where today | Class | Place after the redesign |
| --- | --- | --- | --- |
| Text size, density, size of controls, contrast, theme | Settings, Advanced Settings | 1 | Accessibility > Accessibility & Display |
| Reduced motion, without 3D and light effects | Settings, Advanced Settings | 1 | the same |
| Strong focus, highlight of scanning, announcements for screen readers | Advanced Settings | 1 | the same |
| Voice, speed, pitch, volume, test | Settings, Advanced Settings | 1 | Accessibility > Communication Settings |
| Keyboard: 1, 2, 3, scanning by keys | everywhere | 1 | the same, and search with Ctrl K |
| Mouse, touch, keyboard and eye at the same time | everywhere | 1 | the same |
| Several people with settings of their own on one computer | only calibrations | 3: settings are shared by everybody who uses this browser | not shown as existing |
| Reminder to rest the eyes | nowhere | 4 | not shown |

## G. Device and settings

| Feature | Where today | Class | Place after the redesign |
| --- | --- | --- | --- |
| Connecting an NPG Lite by USB or Bluetooth | Device | 1 with an artificial board. A real board sent data by USB once, on 27 December 2026 | Device & Settings > Device |
| Which input carries which eye signal, and its direction | Device, Advanced Settings | 1 | the same |
| Connection check step by step, USB sockets, what arrives, log | Hardware Centre | 1 | Device & Settings > Hardware Centre |
| Counters and connection log | Advanced Settings | 2 | Device & Settings > Connection Diagnostics |
| Choosing the sample rate | nowhere | 4: the firmware fixes it, the app measures and shows it | Hardware Centre |
| Common settings | Settings | 1 | Device & Settings > Settings |
| Ten sections with every setting, standard values, "saved at" | Advanced Settings | 1 | Device & Settings > Advanced Settings |
| Abilities of the browser, version | Advanced Settings | 2 | Device & Settings > System Information |
| Deleting all data, with a question | Settings | 1 | Settings |

## Across all screens

| Feature | Class | After the redesign |
| --- | --- | --- |
| Navigation beside the page, narrow or wide; tab bar and menu on a phone | 2: one flat list | seven groups that can be folded |
| Search for a screen or a setting, favourites, recently used | 4 | **new** |
| State of the source and the quality beside the navigation | 4 | **new** |
| Signal bar, messages, device state, theme, record button | 1 | the same |
| Back button, place on the page, focus, loading outlines | 1 | the same |

## What the audit found

1. Nothing is missing that the app claims to have. The weakness is **finding** it: fourteen useful places sit in Advanced Settings or at the bottom of another screen.
2. Recordings have no home of their own.
3. Phrases live in three places (Read, Write, Help) and can be seen together nowhere.
4. What is known about the recognition is good, but spread over two screens.

## State after the redesign

Written on 2 January 2027, with the finished code. "Working" has the same meaning as above.

**Now class 1, implemented and working**

| Was | Feature | Now at |
| --- | --- | --- |
| 2 | Whole sentences chosen in two steps | Communication > Quick Needs, and the tab in Read |
| 2 | Saved messages outside Write | Communication > Phrase Library |
| 4 | All phrases, messages and requests in one place, with search | Communication > Phrase Library |
| 2 | Calibration profiles as files | Eye Control > Calibration Management |
| 2 | What each movement does, and a place to try it | Eye Control > Gesture Configuration |
| 2 | Scanning speed, rounds, pauses | Eye Control > Timing & Scanning. Settings keeps the two most used |
| 2 | Source, filters and chart settings | Signal Lab > Signal Configuration |
| 2 | Recordings | Recording & Data > Recordings. The list under Device stays |
| 2 | Marking a moment with words | Recordings, and the Control Centre |
| 4 | Looking into one recording: facts, marks, samples, missing samples | Recordings |
| 4 | Spread of the confidence, reasons for not using a movement | AI & Recognition |
| 4 | F1 and confusion matrix, for the simulator only | AI & Recognition > Errors & Evaluation |
| 2 | Facts about the method, its limits and weights | AI & Recognition > Method & Model |
| 2 | Counters and connection log, abilities of the browser | Device & Settings |
| 2 | Navigation as one flat list | seven groups that fold, with favourites, search and the screens used last |
| 4 | State of the source and the quality beside the navigation | below the navigation |
| – | Overview of every setting that differs from its standard, with a way back | Advanced Settings > Overview. It was not in the first list |

**Still partly implemented (class 3)**

| Feature | What is missing |
| --- | --- |
| Several people on one computer | Each person can have a calibration profile. All other settings are shared by everybody who uses this browser |

**Still not there (class 4).** The app says so at the place where somebody would look for it, or does not mention it. There is no button for any of these.

| Feature | Why |
| --- | --- |
| A trained model, its version and its predictions | It needs recordings of real eye movements with labels. None exist, and recording people is blocked until the maker of the board has confirmed that it is safe |
| Precision, recall and errors for a person | The same reason. The screen says "Not measured" for every source but the simulator |
| Labels for training data | Needs a change of the recording format, which is not authorised |
| Selecting by resting the eyes (dwell) | EOG measures movements, not where somebody looks. Scanning takes its place, and its speed can be set |
| Sensitivity as a free slider | Limits come from the calibration. A wrong one could give commands nobody meant |
| Another meaning for a movement | Fixed on purpose, explained at Gesture Configuration |
| Contact of the electrodes | The board does not measure it |
| Microvolts for the real board | The amplification is not confirmed, so values stay in counts |
| Choosing the sample rate | The firmware fixes it. The app measures and shows it |
| Calling or messaging another person | Not without a safety review |
| Reminder to rest the eyes | Not built. Scanning stops by itself after a number of rounds that can be set |

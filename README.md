# NeuroBridge

**An EOG-based assistive communication prototype that runs in the browser.**

NeuroBridge explores communication by eye movement. EOG (electrooculography) measures the small voltage changes that appear at the skin when the eyes move or blink. NeuroBridge looks for four movements in such a signal and uses them to read texts aloud, write messages and ask for help.

> **Research and software prototype. Not a medical device, not clinically validated, not an alarm.** It has never been used with real eye signals or by the people it is meant for. Nobody may rely on it to call for help. **Do not connect electrodes to a person**, see [hardware safety](#hardware-safety).

![Dashboard, Read, Write and Help, shown with the built-in simulator](docs/ui/premium-overview.jpg)

## The problem

Some people can neither speak nor use their hands, but can still move their eyes. Eye-operated communication exists, but it is often expensive or tied to one device. This student project asks how far a web page and a low-cost biosignal board can go, and which safeguards such a tool needs.

## Objectives

- Turn left, right, blink and double blink into dependable, confirmed commands.
- Do nothing when a movement is uncertain or the signal is poor.
- Always show whether a signal is simulated, recorded or live.
- Stay usable by mouse, touch and keyboard, without any hardware.
- Report honestly what has been tested and what has not.

## Features

| Area | What it does |
|---|---|
| Read | Reads texts aloud, controlled by movements |
| Write | Scanning keyboard with word suggestions; asks before speaking |
| Help | Spoken requests, always confirmed first. It calls and messages nobody |
| Phrases | Whole sentences chosen by eye, and a library of every phrase, saved message and request |
| Signal | Simulator, control centre, signal monitor, waveforms of every input, frequency spectrum, processing lab, calibration, quality check |
| Recognition | Every recognised movement with its confidence and the reason why it was used or not. Fixed rules, **no trained AI model**; errors can be counted for the simulator only |
| Recording | Up to five recordings in the browser, marks, a look into every sample, CSV and JSON export, replay, quality report |
| Device | NPG Lite board by USB or Bluetooth. A Hardware Centre with USB diagnostics, connection check and signal quality |
| Settings | Timing, scanning, speech, themes, text size, reduced motion, with an overview of everything that was changed |
| Navigation | Seven groups, search with Ctrl K, favourites, a menu of its own for phones |

| Movement | Meaning |
|---|---|
| Look left / right | previous / next |
| Blink | choose |
| Double blink | go back, or confirm when asked |

## What has been tested

These are separate kinds of evidence. One never proves another.

| Evidence | State |
|---|---|
| Simulated signals | Unit tests, benchmark and Chrome browser tests |
| Artificial device data | USB and Bluetooth connection code, tested in Chrome against an imitation of the board |
| Raw data from a real board | One NPG Lite by USB, twice. On 2026-12-25 three attempts failed before the fourth connected and sent data for 136 seconds. On 2026-12-27 it connected at the first attempt: six channels, 41,220 samples in 83 seconds, none lost or malformed, 499.3 samples per second measured by the app. **No electrodes were attached.** Bluetooth has not been tested with a real board |
| Recorded real eye signals | **None** |
| Recognised movements of real eyes | **None** |
| Communication by a person using their eyes | **None** |

## Architecture

```
simulator ─┐
recording ─┼─> check ─> filter ─> recognise ─> command gate ─> Read, Write, Help ─> speech
NPG Lite ──┘
```

There is no server. One engine owns the signal for the whole app. The command gate is the last safety check before anything happens. More in the [architecture](docs/40_HOUR/ARCHITECTURE.md).

**Technology:** React 19, TypeScript (strict), Vite 8, Tailwind CSS 4, Web Serial, Web Bluetooth, Web Speech and IndexedDB. The shipped application contains React with its scheduler, Lucide icons, Motion, and three for the 3D pictures; see [dependencies](docs/open_source/DEPENDENCIES.md).

## Installation

You need [Node.js](https://nodejs.org/) 22.12 or newer, and Chrome or Edge. Download or clone this repository and open a terminal in its folder:

```powershell
npm ci
npm run dev
```

Open http://localhost:3000. If PowerShell blocks `npm`, type `npm.cmd` instead.

`npm ci` installs exactly the versions in `package-lock.json`.

## Usage

1. Open the app. It starts with the simulator.
2. Press **Look left**, **Look right**, **Blink** or **Double blink** at the top. Each button adds a movement to the simulated signal, which the app must then recognise.
3. Open **Read**, **Write** or **Help**.

Next: the [beginner's guide](docs/FINAL_USER_GUIDE.md), the [detailed user guide](docs/USER_GUIDE.md) and the [demo guide](docs/FINAL_DEMO_GUIDE.md).

## Development and tests

| Command | Does |
|---|---|
| `npm run dev` | Development server, this computer only |
| `npm run lint` | Type check |
| `npm test` | Unit tests |
| `npm run e2e` | Browser tests, needs Chrome; `npm run e2e -- help` runs matching tests |
| `npm run build`, `npm run preview` | Production build, and a look at it |
| `npm run bench` | Recognition benchmark on synthetic signals |

All tests use artificial signals. They show that the software does what it should, not how well it works with real eyes. See the [developer guide](docs/DEVELOPER_GUIDE.md) and the [benchmarks](docs/research/ALGORITHM_BENCHMARKS.md).

## Device

The connection code is written for the NeuroPlayground Lite (NPG Lite) by Upside Down Labs with their Chords firmware. NeuroBridge does not flash boards and contains no firmware.

- [Integration](docs/hardware/NPG_LITE_INTEGRATION.md) and [protocol research](docs/hardware/NPG_LITE_OFFICIAL_PROTOCOL_RESEARCH.md)
- [Setup guide](docs/hardware/NEUROBRIDGE_NPG_LITE_SETUP_GUIDE.md), [firmware](docs/hardware/NPG_LITE_FIRMWARE_RECOMMENDATION.md), [USB troubleshooting](docs/hardware/USB_TROUBLESHOOTING_GUIDE.md)
- [Connection plan](docs/hardware/NPG_LITE_PHYSICAL_VALIDATION_PLAN.md), [measurement plan](docs/hardware/NPG_LITE_PHYSICAL_TEST_PLAN.md) and [EOG validation plan](docs/hardware/FINAL_REAL_EOG_VALIDATION_PLAN.md) (blocked)

### Hardware safety

- **No electrodes on a person.** We found no confirmation from the manufacturer that the board is electrically safe for this, neither by USB nor by Bluetooth on battery.
- Never have electrodes on anyone while a USB cable or charger is connected.
- Never connect electrodes directly to a pin of the ESP32, and never change the battery wiring.

The complete rules are in [safety and limitations](docs/FINAL_SAFETY_AND_LIMITATIONS.md).

## Current limitations

- With simulated signals, natural blinks, drift, long looks and reading wide lines can cause unwanted commands. How often this happens with real eyes is unknown.
- Calibration limits have not been checked against real signals.
- Not tested with a screen reader, a real phone, other browsers than Chrome, or users.
- English only.

More: [known issues](docs/FINAL_KNOWN_ISSUES.md) and [project status](docs/FINAL_PROJECT_STATUS.md).

## Privacy

There is no account and no server. Messages, history, settings and up to five recordings stay in this browser **without encryption**, until you delete them. Anyone who uses the same browser profile can open them.

A running recording is saved about once a second and comes back after a refresh or a closed tab. This is no guarantee: the browser can pause a page or delete its data. Only a downloaded file is safe.

Only a voice marked "online", if chosen, sends text to its provider. More in the [privacy audit](docs/security/PRIVACY_SECURITY_AUDIT.md).

**Never upload recordings or connection reports of a person to this repository or an issue.**

## Contributing

See [CONTRIBUTING](CONTRIBUTING.md), also for reporting a security problem.

## Licence

**No licence has been chosen yet**, so there is no general permission to reuse this code. Third-party parts keep their own licences: [attributions](docs/open_source/OPEN_SOURCE_ATTRIBUTIONS.md).

## Acknowledgements

- [Upside Down Labs](https://upsidedownlabs.tech/) for the NPG Lite and its public documentation. This project is independent of them and not endorsed by them.
- The projects studied for this work, listed in the [attributions](docs/open_source/OPEN_SOURCE_ATTRIBUTIONS.md). None of their code is included.
- The Plus Jakarta Sans and IBM Plex projects for the fonts.
- The scientific sources in the [evidence register](docs/research/RESEARCH_EVIDENCE_REGISTER.md).

The first version of the user interface was generated with Google AI Studio. Later development used AI coding tools.

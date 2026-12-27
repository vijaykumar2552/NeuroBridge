# Baseline report

State of the project on 2026-12-23, before any change. The complete original source is in
`backup/original-source-2026-12-23.tar.gz`. The project was, and is, not a Git repository.

## Checks as found

| Check | Result |
|---|---|
| Unit tests | 41 of 41 passed |
| Type check | passed, but strict mode was off |
| Production build | passed; one 526.57 kB script (142.70 kB compressed), 60.03 kB CSS |
| `npm install` from scratch | **failed** (ERESOLVE: `esbuild ^0.25` against the range Vite 8 asks for) |
| `npm audit` | not possible, no lockfile |
| Browser tests | none existed |

## Feature matrix as found

| Feature | State | What was really there |
|---|---|---|
| Dashboard | Partial | Navigation worked; figures included invented demo sessions |
| READ | Partial | Worked by mouse; with speech off, automatic reading ran through every sentence at once |
| WRITE | Partial | Keyboard and scanning worked by mouse and keys; draft and undo were lost on leaving; suggestions could not be scanned |
| HELP | Partial | Worked by mouse; no hands-free way to choose |
| Signal Monitor | Simulated | The chart itself created the signal, about 60 times per second, while the screen said 250 Hz |
| Signal quality | Simulated | Computed from the simulator's settings, not from the signal |
| Mains filter | Simulated | Multiplied the generated hum by 0.12 |
| Processing Lab | Working | Real offline filters on synthetic or imported data |
| Calibration | Simulated | Real calculations on generated samples |
| Gesture control | **Broken** | Buttons triggered the action and drew a matching pulse. No signal ever triggered anything |
| Recording | Broken | Stored the duration only |
| Session History | Partial | Worked, but mixed with invented entries, all marked simulated |
| Device | Unimplemented | Described a local bridge at `ws://127.0.0.1:8765` that does not exist, and the wrong chip (ESP32-S3; the board has a C6) |
| Settings, export | Working | |
| Live signal | Needs hardware | Never verified |

## Other findings

- Fonts came from Google, so every start contacted an outside server.
- The development server accepted connections from the whole network.
- State updates had side effects, and old speech callbacks could act on new speech.
- `@google/genai`, `express`, `dotenv` and `@types/express` were installed but not used. README and `metadata.json` were AI Studio templates.

## Original data flow

```
button -> action
       -> pulse drawn in the chart
chart  -> generated samples -> screen only
```

The new flow is described in [ARCHITECTURE](ARCHITECTURE.md).

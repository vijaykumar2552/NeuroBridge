# Privacy and security audit

2026-12-24, storage of recordings updated on 2026-12-27, list of stored values on 2027-01-02. Own review of the source, supported by browser tests. No outside penetration test was made.

## Findings

| # | Topic | Finding | State |
|---|---|---|---|
| 1 | Outside requests | Fonts were loaded from Google. Now included. Every browser test fails if another server is contacted | Fixed |
| 2 | Development server | Was open to the whole network; now this computer only | Fixed |
| 3 | CSV export | Text starting with `=`, `+`, `-` or `@` could run as a formula in a spreadsheet; now neutralised in history, lab and recordings | Covered by tests |
| 4 | Stored data | Messages, help requests and history are kept in `localStorage`, recordings in IndexedDB, all **without encryption**. Anyone using the same browser profile can read them | Open, explained in Settings |
| 5 | Online voices | Some browser voices send text to their provider. They are marked "online" | Open by nature, explained in Settings |
| 6 | Damaged or hostile stored data | Checked on loading; falls back to defaults | Covered by tests |
| 7 | Imported files | Size limits (60 MB recordings, 2 MB texts, and a limit for calibration files, whose values are also checked); content is only parsed or shown as text | Covered in part by tests |
| 8 | Script injection | No `innerHTML`, `eval`, network calls or sockets in `src/` | Checked by search |
| 9 | Device access | The browser asks before each Bluetooth or USB connection. Only a click can start it | By design |
| 10 | Secrets | No real key found. `.env.example` holds placeholders of the original template | Harmless; may be removed |
| 11 | Dependencies | `npm audit`: 0 known vulnerabilities on 2026-12-24 and 2026-12-27. Registry signatures were checked with `npm audit signatures`, without findings. `package-lock.json` fixes versions and hashes | Fixed; repeat the audit regularly |
| 12 | Unused packages | `@google/genai`, `express`, `dotenv`, `@types/express` and `autoprefixer` removed; 130 fewer packages installed | Fixed |
| 13 | Security headers | None, because no hosting is defined. Use HTTPS and a Content Security Policy when publishing. `index.html` holds one short script that sets the colours before the first picture; the policy must allow it by its hash | Open |

## What is stored

Fourteen `localStorage` entries starting with `neurobridge.`: settings, active calibration, calibration profiles, history, help phrases, saved messages, phrase use, learned words, draft, channel map, last successful device connection (time, name, type), narrow or wide navigation, the part of Read used last, and the navigation (folded groups, favourites, the last six screens that were opened). "Delete all my data" removes all of them and all recordings, which is tested. Opened texts, diagnostics and the connection log are only in memory. An exported diagnostic report contains the device name and the browser identification.

### Recordings

| Question | Answer |
|---|---|
| Where are they? | In the browser database IndexedDB, named `neurobridge-recordings`, on this computer. NeuroBridge sends them nowhere |
| What is in them? | Unfiltered and filtered signal, times, recognised events, channel settings and filter. No name of a person |
| Encrypted? | **No.** Anyone who uses the same browser profile can open them. Once they come from a person, treat them as health data |
| How long? | Until you delete them. A download does not remove the copy in the browser. Five at most; a sixth does not start |
| When are they saved? | About once a second while recording, and when the recording stops |
| Recovery | After a refresh or a closed tab, the saved part comes back, marked "Interrupted" |
| What can be lost? | Usually about the last second. More if the browser pauses the page in the background, and everything if it deletes its data. In a private window, all is gone when it closes. Power loss was not tested |
| How to delete | The bin beside a recording, or **Settings > Delete all my data**. Downloaded files stay |

On a shared computer, use your own Windows account, download what you need, and delete the recordings afterwards.

## Safety against unintended commands

Uncertain movements do nothing. Recordings cannot control the app. A live device needs its own calibration and explicit activation. Speaking and clearing ask first unless the user turns this off.

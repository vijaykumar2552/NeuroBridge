# Third-party licence register

This is an engineering review, not legal advice.

## Projects studied

| Project | Licence file read | Licence | Copying into NeuroBridge |
|---|---|---|---|
| Chords-Python | `LICENSE` | MIT, © 2024 Upside Down Labs | allowed with notice; none copied |
| NeuroKit2 | `LICENSE` | MIT, © 2020 Dominique Makowski | allowed with notice; none copied |
| EOGERT | `LICENSE` | MIT, © 2014 BWRC, Miika Toivanen | allowed with notice; none copied |
| Blink-Data-Analysis | `LICENSE` | MIT, © 2025 Chetana Krishnan | allowed with notice; none copied |
| Iris AAC | `LICENSE` | MIT, © 2026 Aventure Studio | allowed with notice; none copied |
| OpenBCI GUI | `LICENSE` | MIT | allowed with notice; none copied |
| AsTeRICS | per component | MIT, or GPL-3.0 with exception | check each component; none copied |
| OptiKey | `LICENSE.txt` | GPL-3.0 | not copied |
| AsTeRICS AAC | `LICENSE` | AGPL-3.0 | not copied |
| Chords-Arduino-Firmware | `LICENSE` | GPL-3.0 | not copied |
| NPG-Lite-Firmware | `LICENSE` | GPL-3.0 | not copied |
| Chords-Web | none in the revision read | none | **not cleared** |
| Oculy | none in the revision read | none | **not cleared** |

## Installed npm packages

Licence fields of all 53 packages installed on Windows on 2026-12-24, after the dependency cleanup:

| Licence | Packages | Note |
|---|---|---|
| MIT | 43 | |
| Apache-2.0 | 3 | TypeScript, detect-libc; tools only |
| ISC | 2 | lucide-react, which is shipped, and picocolors |
| MPL-2.0 | 2 | lightningcss, build tool only, not shipped |
| BSD-3-Clause | 1 | source-map-js |
| 0BSD | 1 | tslib |
| BlueOak-1.0.0 | 1 | graceful-fs |

The lockfile lists 134 packages, including those for other operating systems, under the same licences. See [dependencies](DEPENDENCIES.md).

No GPL or AGPL package is installed. Only react, react-dom, scheduler and lucide-react end up in the application bundle.

## Open point

`src/App.tsx` has carried an Apache-2.0 mark since the first version, which was generated with Google AI Studio. The mark is kept.

NeuroBridge itself has no licence file. Until its owner chooses one, others have no permission to reuse it.

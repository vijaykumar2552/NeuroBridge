# Dependencies

2026-12-28, from `package-lock.json`. The complete machine-readable list with versions, licences and checksums is [sbom.cdx.json](sbom.cdx.json) (CycloneDX 1.5).

## Direct

| Package | Version | Licence | Used for | In the shipped app |
|---|---|---|---|---|
| react, react-dom | 19.3.1 | MIT | User interface | yes |
| lucide-react | 0.546.0 | ISC | Icons | yes |
| motion (brings framer-motion, motion-dom, motion-utils) | 15.0.3 | MIT | Panels that leave the page | yes, half of it loads later |
| three | 0.188.0 | MIT | 3D pictures on the Dashboard and in the Signal Monitor, with the glow from its own `addons` | yes, loaded only when a 3D picture is shown |
| vite | 8.4.5 | MIT | Development server and build | no |
| @vitejs/plugin-react | 6.4.0 | MIT | React support in Vite | no |
| @tailwindcss/vite, tailwindcss | 4.3.5 | MIT | Styles | only the generated styles |
| esbuild | 0.28.2 | MIT | Needed by Vite and tsx | no |
| tsx | 4.23.16 | MIT | Runs tests and scripts | no |
| typescript | 7.1.2 | Apache-2.0 | Type check | no |
| @types/node, @types/react, @types/react-dom, @types/three | 22.20.8, 19.3.4, 19.3.0, 0.188.0 | MIT | Types | no |

`scheduler` (MIT) comes with react-dom and is shipped too. The app loads nothing from other servers.

## All packages

The lockfile lists 146 packages for all operating systems. Windows installs 65 of them.

| Licence | Packages | Note |
|---|---|---|
| MIT | 105 | |
| Apache-2.0 | 24 | Mainly TypeScript; tools only. One, rapier3d-compat, comes with the types of three and is not used |
| MPL-2.0 | 12 | lightningcss, a build tool; not changed, not shipped |
| ISC | 2 | lucide-react, picocolors |
| BSD-3-Clause, 0BSD, BlueOak-1.0.0 | 1 each | Tools only |

There is no GPL or AGPL package. The two bundled fonts are under the SIL Open Font License, see [attributions](OPEN_SOURCE_ATTRIBUTIONS.md).

## Known vulnerabilities

`npm audit` on 2026-12-28: **0**. This covers published reports only and changes over time.

## Keeping it healthy

- Install with `npm ci`, so that everybody gets the same versions.
- Run `npm audit` and `npm audit signatures` before a release and about once a month.
- Change one package at a time, then run the type check, all tests and the build.
- `esbuild` must stay in the range that Vite asks for.
- After a change, update this page, `public/third-party-licenses.txt` if a shipped library changed, and the list:

  ```powershell
  cmd /c "npm sbom --sbom-format cyclonedx --package-lock-only > docs\open_source\sbom.cdx.json"
  ```

Newer versions existed on 2026-12-27 for vite (8.4.6), lucide-react (1.96.0) and @types/node (26). They were left alone, because nothing requires them.

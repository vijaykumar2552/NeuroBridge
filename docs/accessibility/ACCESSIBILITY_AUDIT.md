# Accessibility audit

2026-12-24, Chrome on Windows. The aim was WCAG 2.2 level AA for the points below. **This is not a statement of conformance: no screen reader and no person with a disability was involved.**

## Automatic checks

`scripts/audit.js` runs on 11 screens and all ten sections of the Advanced Settings, at 4 widths (1440, 1024, 768, 390), in light and dark, with standard and high contrast. The high-contrast runs also use the largest text size, and in the Advanced Settings large buttons. Last result: **no problems in 336 combinations**.

It checks text contrast, names of controls, target size of at least 24 px, duplicate ids, heading order, one main area, and sideways scrolling of the page.

`scripts/touch-audit.js` is stricter: 44 px targets, overlaps, cut-off text and text below 12 px, at 13 window sizes. Last result: no problems.

## Tested by browser tests

| Topic | Result |
|---|---|
| Keyboard | Skip link; focus moves to the new screen; dialogs keep focus and close with Escape |
| Switch input | Writing with Space, Enter, arrows and Escape |
| Eye input | Dashboard, Read, Write and Help completed with simulated movements only |
| Closing dialogs | Focus returns at once; the fading copy cannot be reached or read |
| Reduced motion | Animations stop and the chart redraws about twice per second |
| Theme at start | Correct from the first frame |

## Built in, checked by reading the code and screenshots

- State never depends on colour alone: source, quality and results have words or symbols; the two signal lines also differ in line style when drawn together.
- Changes such as recognised movements and notices are announced through live regions.
- Charts have a text label; their values are also shown as text.

- Optional: larger buttons, a thicker scanning highlight, and announcements of the highlighted row or key. The announcements have not been tried with a screen reader.

## Found and fixed

- Low contrast and small targets in the Processing Lab; sideways scrolling on phones.
- Text in dark theme started in light-theme colours for about half a second.
- Help could not be used hands-free. Suggestions and undo could not be scanned.
- Selecting took what was highlighted after the blink instead of when it began.

## Still open

1. Test with NVDA or Narrator.
2. Try it with people who would use it, including fatigue and comfortable scanning speed.
3. Interface and word suggestions are English only.
4. The Processing Lab is dense and meant for researchers with a mouse or keyboard. It has no eye control.
5. Windows contrast themes were not tested. Zoom to 200 % and 400 % was checked through matching window sizes only.

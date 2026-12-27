# Accessibility work

**This is not a statement of conformance.** No screen reader, no real phone and nobody with a disability was involved.

## Changed

| Area | Change |
|---|---|
| Moving | 44 px targets, highlight and questions kept in sight, double-tap protection, no navigation bar while scanning |
| Seeing | No text below 12 px; charts follow the text size; no cut-off titles; works with the largest text and controls at 320 px |
| Screen readers (not tried) | Folding groups use a heading with a button and `aria-expanded`; bottom bar has a name and `aria-current`; row headings in the Lab table; pressed state on Lab choices |
| Keyboard | What gets focus is kept clear of the fixed header and bottom bar |
| Motion | Moving to the highlight or a new screen happens at once. Existing reduced-motion support is unchanged |

## Tested in Chrome

- `scripts/audit.js` (contrast, names, headings) passes in 336 combinations of screen, width, theme and contrast.
- `scripts/touch-audit.js` passes on 20 screens and sections at 13 window sizes, and on the main screens at 320 px with the largest text, large controls and high contrast.
- Skip link, focus after navigation, focus inside dialogs, Escape and the keyboard switch still work.
- Reduced motion, themes and hands-free Dashboard, Read, Write and Help still work.

## Needs people

1. NVDA, Narrator or TalkBack.
2. Real Android phones and tablets, held and mounted.
3. People who would use NeuroBridge, including fatigue and comfortable speed.
4. Windows contrast themes. Zoom was checked through matching window sizes, not with the zoom command.

The interface is in English only.

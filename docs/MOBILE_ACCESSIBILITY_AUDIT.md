# Mobile and accessibility audit

2026-12-24. State of NeuroBridge **before** the mobile work, and what happened to each finding.

## Method

- All ten main screens and all ten sections of the Advanced Settings, at ten window sizes from 320 × 640 to 1920 × 1080, in Chrome.
- `scripts/touch-audit.js` measures controls below 44 × 44 px, controls outside the window or on top of each other, text below 12 px, cut-off text and sideways scrolling.
- Phone screenshots were looked at, and the source of the affected screens was read.
- Chrome simulated the phones. No real phone was used.

## Measured before

| Window | Controls | Below 44 px | Header height |
|---|---|---|---|
| 320 × 640 | 502 | 243 | 251 px |
| 360 to 390 wide | 502 | 245 | 251 px |
| 412 × 915 | 502 | 245 | 235 px |
| 768 × 1024 | 502 | 285 | 155 px |
| 1024 × 768 | 722 | 525 | 155 px |

No screen scrolled sideways. The earlier check asked only for 24 px, so it passed all of this.

## Findings

| Severity | Finding | Result |
|---|---|---|
| Critical | Letter keys in Write were 28 px wide at 390 px, with 6 px between them | Fixed |
| Critical | While scanning, the highlighted row could lie outside the window. Someone using only the eyes cannot scroll | Fixed |
| Critical | A question in Write (“Speak this?”) appeared above the visible part when asked from the keyboard | Fixed |
| High | About half of all controls were below 44 px on phones and tablets | Fixed |
| High | Every change of screen on a phone needed the menu; Back left the app | Fixed |
| High | A double tap could open a question and answer it | Fixed |
| High | Lab chart: values could be read with a mouse only; chart far below a long list of filters | Fixed |
| High | Smooth scrolling could cancel a later scroll, leaving the target out of sight | Fixed |
| Medium | Advanced sections were up to 3810 px long at 390 px | Fixed: at most 2006 px |
| Medium | Lab table scrolled sideways in its box; chart text was 9.5 to 11 px; time labels ran together at 320 px | Fixed |
| Medium | Header took 251 px on phones | Improved: 193 px at 390, 241 px at 320 |
| Medium | “Saved at …” appeared after a change and pushed the page down under the finger | Fixed |
| Medium | Saved messages and own Help phrases were deleted by one tap | Fixed: asks first |
| Low | Hover colour stayed after a tap | Fixed |
| Low | “Advanced Settings” could only be reached by scrolling the menu on small laptops | Fixed |
| Open | Signal Monitor and Lab remain long on a phone, about 3350 px | Accepted: nothing was removed |

Pictures: [Write and Timing, before and after](ui/mobile-before-after-1.jpg), [Signal Monitor and Lab, before and after](ui/mobile-before-after-2.jpg).

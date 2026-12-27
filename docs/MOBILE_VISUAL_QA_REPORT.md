# Visual check

Screenshots were taken from the running production build in Chrome and looked at.

| Group | Pictures |
|---|---|
| Before and after | [Write, Timing](ui/mobile-before-after-1.jpg), [Signal Monitor, Lab](ui/mobile-before-after-2.jpg) |
| Phone, 390 px | [Main screens](ui/mobile-phone-main.jpg), [Advanced Settings](ui/mobile-phone-advanced.jpg) |
| Small phone, 320 px | [Main screens](ui/mobile-phone-small.jpg) |
| Large phone, 412 px | [Other screens](ui/mobile-phone-more.jpg) |
| Phone sideways | [Scanning, questions, chart](ui/mobile-landscape.jpg) |
| Tablet and desktop | [768 px](ui/mobile-tablet.jpg), [1440 px](ui/mobile-desktop.jpg) |
| In use | [Menu, scanning, questions, chart](ui/mobile-states.jpg) |
| Appearance | [Light, high contrast, very large text](ui/mobile-themes.jpg) |

Every main screen was seen on a phone, and nearly all at tablet and desktop size. The sections of the Advanced Settings were seen on phones, and a few of them larger. Light, high contrast and very large text were seen on selected phone screens; the automatic checks cover all of them. Reduced motion was checked by a test, not by picture.

## Found in the pictures and corrected

- Movement text cut in the header at the largest text size
- Question in Write out of sight
- Keyboard not brought to the top when scanning started
- Menu list squeezed on short windows
- Scroll bar over numbers in the Lab
- “Communication” running out of its button at 320 px (corrected after the pictures were taken, then measured and looked at again)

## Still visible

- At 320 px, “This sentence only” in Read needs three lines.
- The key “123” stands alone in its line on phones.
- With the largest text, the hint inside the empty message field needs scrolling.

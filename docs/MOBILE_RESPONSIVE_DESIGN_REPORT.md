# Responsive design

## Layout

| Window | Navigation | Layout |
|---|---|---|
| Below 640 px | Bottom bar and menu | One column. Groups in the Advanced Settings fold |
| 640 to 1023 px | Bottom bar and menu | One or two columns |
| 1024 px and more | Side navigation, as before | As before |
| Height up to 480 px (phone held sideways) | Menu only | Header scrolls away, charts fit the height |

It uses the existing CSS variables and components. No package was added.

## Navigation

- The bottom bar has Dashboard, Read, Write, Help and Menu. The menu holds every screen.
- The active screen has a bar above it, bold text and `aria-current`. Colour is not the only sign.
- While Write or Help is scanning, the bottom bar is hidden so that a stray touch cannot leave the screen. The menu button at the top stays.
- Back returns to the previous screen and closes an open menu. The address does not change, and reloading still opens the Dashboard.

## Advanced Settings

- On phones every card is a group that opens and closes; the first is open. Closed groups stay in the page, so entered values are kept.
- Buttons at the end lead to the next and previous section.
- All settings, limits, “Development” labels and notes on missing abilities are unchanged.

## Charts

| Topic | Change |
|---|---|
| Text | At least 12 px, and it follows the chosen text size |
| Time axis | Shows as many labels as fit |
| Phones | Smaller margins; the unit is printed once in the Lab |
| Height | Never taller than the window |
| Reading values | Tap or point. In the live chart a second tap at the same place ends it. The Lab shows values below the picture instead of over it |
| Lab | Filters fold below 1280 px, so the chart comes first. The table becomes labelled blocks on phones |

Signal values, filters, detection limits and file formats were not touched. Simulated, recorded and live signals keep their labels.

## Checked sizes

320 × 640, 360 × 800, 375 × 812, 390 × 844, 412 × 915, 844 × 390, 768 × 1024 and 1024 × 768 by touch; 1280 × 800, 1440 × 900 and 1920 × 1080 by mouse; 640 × 400 and 320 × 256, which correspond to 200 % and 400 % zoom in a 1280 px window. No sideways scrolling, overlap, cut-off text or control outside the window was found.

Pictures: [phone](ui/mobile-phone-main.jpg), [small phone](ui/mobile-phone-small.jpg), [large phone](ui/mobile-phone-more.jpg), [Advanced Settings](ui/mobile-phone-advanced.jpg), [sideways](ui/mobile-landscape.jpg), [tablet](ui/mobile-tablet.jpg), [desktop](ui/mobile-desktop.jpg).

# Touch interaction

## Size of controls

Every control is at least 44 × 44 px in windows below 1024 px and on every touch screen. With a mouse on a larger window, compact controls stay 36 px high.

| Window | Below 44 px before | After |
|---|---|---|
| 320 × 640 | 243 | 0 |
| 360 to 412 wide | 245 | 0 |
| 768 × 1024 | 285 | 0 |
| 1024 × 768 (touch) | 525 | 0 |

For checkboxes the whole line counts, because all of it can be tapped.

## Write

- Rows of ten letters are shown as two lines of five on a phone. At 390 px a key went from 28 × 56 to about 60 × 48 px, with 8 px between keys.
- For scanning they are still one row, so order, number of steps and timing are the same.
- The chosen row has a frame around both lines. The chosen key is filled.
- The page follows the highlight, but only when it would be out of sight.
- On phones the scan state and the end of the message stay at the top of the keyboard.
- A question scrolls into sight, also when it was asked from the last row.

## Help

- The exact message is shown before anything is spoken. Both answers are at least 52 px high and visible without scrolling at 320 × 640 and 844 × 390.
- Two steps are still needed. Both “yes” buttons, here and in Write, ignore the second tap of a double tap.
- On small phones the four simulate buttons in this window can need scrolling.

## Read

Its controls reached 44 px. Speech logic is unchanged: “finished” appears only after the browser reports the end.

## Changed behaviour

- Deleting a saved message or one of your own Help phrases now asks first.
- Sliders let the page scroll when a finger moves up or down across them.
- Double-tap zoom is off on controls. Zooming with two fingers still works.

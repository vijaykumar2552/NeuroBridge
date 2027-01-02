/**
 * Watches how fast pictures really appear and asks for less work when they come too slowly.
 * Levels: 0 everything, 1 without glow, 2 half as often, 3 give up. It never goes back up,
 * so the picture does not change to and fro.
 */
export class Pace {
  level = 0;
  private last = 0;
  private spans: number[] = [];
  private work = 0;

  constructor(private onChange: (level: number) => void) {}

  /** The next span is not measured, for example after the page was hidden. */
  pause(): void {
    this.last = 0;
    this.spans = [];
    this.work = 0;
  }

  /** `workMs`: how long the last picture kept this page from doing anything else. */
  frame(now: number, workMs = 0): void {
    const span = now - this.last;
    const first = this.last === 0;
    this.last = now;
    // A long gap is the browser or the computer doing something else, not a slow picture.
    if (first || span > 500) return;
    this.spans.push(span);
    this.work += workMs;
    if (this.spans.length < 45) return;
    const median = [...this.spans].sort((a, b) => a - b)[22];
    const work = this.work / this.spans.length;
    this.spans = [];
    this.work = 0;
    const slow = median > (this.level >= 2 ? 62 : 27);
    // The rest of the page needs most of the time between two pictures.
    const busy = work > (this.level >= 2 ? 16 : 2.6);
    if ((slow || busy) && this.level < 3) this.onChange(++this.level);
  }
}

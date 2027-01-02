export type Pen = Pick<CanvasRenderingContext2D, 'moveTo' | 'lineTo'>;

/** Half the width of the mark for a sample without neighbours. */
const ALONE = 1.25;
/** Closer together than this, in pixels, samples are put together by columns of the screen. */
const DENSE = 0.75;

/**
 * Draws a line sample by sample. When several samples share one column of the screen, the first, the lowest, the
 * highest and the last of them are drawn in the order in which they came, so no peak disappears and the line never has
 * more corners than there are samples. Nothing is drawn across a break, and a sample between two breaks gets a short
 * mark of its own, because a line needs two points.
 */
export class Tracer {
  private column = NaN;
  private first = 0;
  private lo = 0;
  private hi = 0;
  private last = 0;
  /** Which of the two came first in this column. */
  private loFirst = true;
  private down = false;
  /** Where the line began, as long as nothing else was drawn from there. */
  private aloneX = NaN;
  private aloneY = 0;
  private readonly dense: boolean;

  constructor(
    private pen: Pen,
    /** The usual distance between two samples. */
    private readonly pxPerSample: number
  ) {
    this.dense = pxPerSample < DENSE;
  }

  add(x: number, v: number, isBreak: boolean): void {
    if (isBreak || Number.isNaN(v)) {
      this.end();
      if (Number.isNaN(v)) return;
    }
    if (!this.dense) return this.point(x, v);
    const c = Math.floor(x);
    if (c !== this.column) {
      this.flush();
      this.column = c;
      this.first = this.lo = this.hi = v;
      this.loFirst = true;
    } else if (v < this.lo) {
      this.lo = v;
      this.loFirst = false;
    } else if (v > this.hi) {
      this.hi = v;
      this.loFirst = true;
    }
    this.last = v;
  }

  /** Finishes the line here. The next sample begins another one. */
  end(): void {
    this.flush();
    if (!Number.isNaN(this.aloneX)) {
      this.pen.moveTo(this.aloneX - ALONE, this.aloneY);
      this.pen.lineTo(this.aloneX + ALONE, this.aloneY);
      this.aloneX = NaN;
    }
    this.down = false;
  }

  /** Draws what `end` would still add, with another pen, and leaves this line open for more samples. */
  rest(pen: Pen): void {
    const copy = Object.assign(new Tracer(pen, this.pxPerSample), this);
    copy.pen = pen;
    copy.end();
  }

  private point(x: number, v: number): void {
    if (this.down) {
      this.pen.lineTo(x, v);
      this.aloneX = NaN;
      return;
    }
    this.pen.moveTo(x, v);
    this.aloneX = x;
    this.aloneY = v;
    this.down = true;
  }

  private flush(): void {
    if (Number.isNaN(this.column)) return;
    const x = this.column + 0.5;
    this.point(x, this.first);
    if (this.hi > this.lo) {
      const a = this.loFirst ? this.lo : this.hi;
      const b = this.loFirst ? this.hi : this.lo;
      // The first and the last may themselves be the lowest or the highest. Nothing is drawn twice.
      if (a !== this.first) this.point(x, a);
      if (b !== this.last) this.point(x, b);
      this.point(x, this.last);
    }
    this.column = NaN;
  }
}

/** Draws the samples `from` to `to` (without it) in one go. */
export function trace(pen: Pen, from: number, to: number, x: (n: number) => number, y: (n: number) => number, isBreak: (n: number) => boolean): void {
  const line = new Tracer(pen, to - from > 1 ? (x(to - 1) - x(from)) / (to - from) : 1);
  for (let n = from; n < to; n++) line.add(x(n), y(n), isBreak(n));
  line.end();
}

/** Results of the same kind of analysis: one value per frequency line, as amplitude and as power density. */
export interface Lines {
  amplitude: ArrayLike<number>;
  density: ArrayLike<number>;
}

/**
 * The highest value every single line has had. It only ever keeps values that were calculated: nothing decays, is
 * averaged or fills a gap. With another `key` older results cannot be compared with new ones, so it starts again.
 */
export class PeakHold {
  amplitude = new Float64Array(0);
  density = new Float64Array(0);
  /** How many results it was taken from. */
  results = 0;
  private key: string | null = null;

  fits(key: string, lines: number): boolean {
    return this.results > 0 && this.key === key && this.density.length === lines;
  }

  add(key: string, { amplitude, density }: Lines): void {
    if (!this.fits(key, density.length)) {
      this.key = key;
      this.amplitude = Float64Array.from(amplitude);
      this.density = Float64Array.from(density);
      this.results = 1;
      return;
    }
    for (let i = 0; i < density.length; i++) {
      if (amplitude[i] > this.amplitude[i]) this.amplitude[i] = amplitude[i];
      if (density[i] > this.density[i]) this.density[i] = density[i];
    }
    this.results += 1;
  }

  clear(): void {
    this.results = 0;
    this.key = null;
  }
}

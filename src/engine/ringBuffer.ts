/** Fixed-capacity buffer that drops the oldest item when full. Index 0 is the oldest. */
export class RingBuffer<T> {
  private items: T[] = [];
  private start = 0;

  constructor(readonly capacity: number) {
    if (!Number.isInteger(capacity) || capacity < 1) throw new Error('capacity must be a positive integer');
  }

  get length(): number {
    return this.items.length;
  }

  push(item: T): void {
    if (this.items.length < this.capacity) {
      this.items.push(item);
    } else {
      this.items[this.start] = item;
      this.start = (this.start + 1) % this.capacity;
    }
  }

  at(index: number): T {
    return this.items[(this.start + index) % this.items.length];
  }

  last(): T | undefined {
    return this.items.length === 0 ? undefined : this.at(this.items.length - 1);
  }

  /** Newest `count` items, oldest first. */
  tail(count: number): T[] {
    const n = Math.min(count, this.items.length);
    const out = new Array<T>(n);
    const first = this.items.length - n;
    for (let i = 0; i < n; i++) out[i] = this.at(first + i);
    return out;
  }

  clear(): void {
    this.items = [];
    this.start = 0;
  }
}

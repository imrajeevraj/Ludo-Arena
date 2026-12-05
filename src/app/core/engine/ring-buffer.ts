export const MAX_DICE_HISTORY = 250;
export const MAX_TURN_HISTORY = 250;

/**
 * Fixed-capacity O(1) circular buffer (P02.6 / REC-010).
 * Never exceeds `capacity` entries and materializes chronological (oldest -> newest) snapshots on demand.
 */
export class BoundedRingBuffer<T> {
  private readonly buffer: (T | undefined)[];
  private head = 0;
  private count = 0;
  private cachedSnapshot: T[] | null = [];

  constructor(public readonly capacity: number) {
    if (!Number.isInteger(capacity) || capacity <= 0) {
      throw new RangeError('BoundedRingBuffer capacity must be a positive integer');
    }
    this.buffer = new Array<T | undefined>(capacity);
  }

  get length(): number {
    return this.count;
  }

  push(item: T): void {
    if (this.count < this.capacity) {
      const writeIdx = (this.head + this.count) % this.capacity;
      this.buffer[writeIdx] = item;
      this.count++;
    } else {
      this.buffer[this.head] = item;
      this.head = (this.head + 1) % this.capacity;
    }
    this.cachedSnapshot = null;
  }

  clear(): void {
    if (this.count === 0) return;
    this.buffer.fill(undefined);
    this.head = 0;
    this.count = 0;
    this.cachedSnapshot = [];
  }

  replaceAll(items: readonly T[]): void {
    this.buffer.fill(undefined);
    this.head = 0;
    this.count = 0;
    if (!Array.isArray(items) || items.length === 0) {
      this.cachedSnapshot = [];
      return;
    }
    const startIdx = Math.max(0, items.length - this.capacity);
    for (let i = startIdx; i < items.length; i++) {
      this.buffer[this.count++] = items[i];
    }
    this.cachedSnapshot = null;
  }

  toArray(): T[] {
    if (this.cachedSnapshot !== null) {
      return this.cachedSnapshot;
    }
    const out = new Array<T>(this.count);
    for (let i = 0; i < this.count; i++) {
      out[i] = this.buffer[(this.head + i) % this.capacity] as T;
    }
    this.cachedSnapshot = out;
    return out;
  }
}

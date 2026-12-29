/** Lets `perSecond` units through with bursts of up to `burst`, refilling continuously. */
export class Bucket {
  private tokens: number;
  private updated: number;

  constructor(private readonly perSecond: number, private readonly burst: number, private readonly now: () => number = Date.now) {
    this.tokens = burst;
    this.updated = now();
  }

  take(amount = 1): boolean {
    this.refill();
    if (this.tokens < amount) return false;
    this.tokens -= amount;
    return true;
  }

  /** Milliseconds until `amount` can be taken. */
  waitFor(amount = 1): number {
    this.refill();
    return this.tokens >= amount ? 0 : Math.ceil(((amount - this.tokens) / this.perSecond) * 1000);
  }

  /** Full again, so whoever it tracks has been quiet for a while. */
  get idle(): boolean {
    this.refill();
    return this.tokens >= this.burst;
  }

  private refill(): void {
    const now = this.now();
    this.tokens = Math.min(this.burst, this.tokens + ((now - this.updated) / 1000) * this.perSecond);
    this.updated = now;
  }
}

/** One bucket per key (an IP address), dropped once it's full again so the map can't grow forever. */
export class BucketsByKey {
  private buckets = new Map<string, Bucket>();

  constructor(private readonly perSecond: number, private readonly burst: number, private readonly now: () => number = Date.now) {}

  take(key: string, amount = 1): boolean {
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = new Bucket(this.perSecond, this.burst, this.now);
      this.buckets.set(key, bucket);
    }
    return bucket.take(amount);
  }

  sweep(): void {
    for (const [key, bucket] of this.buckets) if (bucket.idle) this.buckets.delete(key);
  }
}

// Sliding-window rate limiter per username; implements 2.4 (max 2 messages per second per user).
export type RateLimitResult = { allowed: true } | { allowed: false; retryAfterMs: number };

export class RateLimiter {
  private readonly hits = new Map<string, number[]>(); // key -> timestamps (ms) of accepted messages, oldest first

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now, // injectable clock so tests do not need real time
  ) {}

  /** Records the attempt when allowed. Rejected attempts are not recorded. */
  tryConsume(key: string): RateLimitResult {
    const now = this.now();
    const recent = (this.hits.get(key) ?? []).filter((time) => time > now - this.windowMs);

    if (recent.length >= this.max) {
      this.hits.set(key, recent);
      // The oldest hit leaves the window at (oldest + windowMs).
      return { allowed: false, retryAfterMs: Math.max(1, recent[0] + this.windowMs - now) };
    }

    recent.push(now);
    this.hits.set(key, recent);
    return { allowed: true };
  }
}

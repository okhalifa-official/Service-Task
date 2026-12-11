// Unit tests for the sliding-window rate limiter (assignment 2.4).
import { RateLimiter } from './rate-limiter.js';

describe('RateLimiter (2 messages per 1000 ms)', () => {
  let time: number;
  let limiter: RateLimiter;

  beforeEach(() => {
    time = 10_000;
    limiter = new RateLimiter(2, 1000, () => time);
  });

  it('allows the first two messages and rejects the third with retryAfterMs', () => {
    expect(limiter.tryConsume('omar')).toEqual({ allowed: true });
    time += 100;
    expect(limiter.tryConsume('omar')).toEqual({ allowed: true });
    time += 100;
    // oldest hit was at t=10000 -> leaves the window at 11000, now is 10200
    expect(limiter.tryConsume('omar')).toEqual({ allowed: false, retryAfterMs: 800 });
  });

  it('allows again once the window has passed', () => {
    limiter.tryConsume('omar');
    limiter.tryConsume('omar');
    expect(limiter.tryConsume('omar').allowed).toBe(false);
    time += 1000;
    expect(limiter.tryConsume('omar')).toEqual({ allowed: true });
  });

  it('does not count rejected attempts', () => {
    limiter.tryConsume('omar');
    limiter.tryConsume('omar');
    for (let i = 0; i < 5; i++) expect(limiter.tryConsume('omar').allowed).toBe(false);
    time += 1000; // only the two accepted hits mattered
    expect(limiter.tryConsume('omar').allowed).toBe(true);
    expect(limiter.tryConsume('omar').allowed).toBe(true);
    expect(limiter.tryConsume('omar').allowed).toBe(false);
  });

  it('tracks each user separately', () => {
    limiter.tryConsume('omar');
    limiter.tryConsume('omar');
    expect(limiter.tryConsume('omar').allowed).toBe(false);
    expect(limiter.tryConsume('sara')).toEqual({ allowed: true });
  });
});

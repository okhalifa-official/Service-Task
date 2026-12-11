// Constant-time ADMIN_KEY comparison, used by the socket `join` (2.7 admin role) and by /stats (Part 2).
import { createHash, timingSafeEqual } from 'node:crypto';

export function keyMatches(provided: unknown, expected: string | undefined): boolean {
  if (!expected || typeof provided !== 'string') return false;
  // Hash first so both buffers have the same length (timingSafeEqual requires it).
  const a = createHash('sha256').update(provided).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

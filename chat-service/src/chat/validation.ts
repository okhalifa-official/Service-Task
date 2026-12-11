// Server-side input checks for socket payloads ("never trust the client"); part of 2.1 rooms and 2.4 message rules.
export const USERNAME_RE = /^[A-Za-z0-9_-]{2,20}$/;
export const ROOM_RE = /^[a-z0-9-]{2,30}$/;
export const MAX_TEXT_LENGTH = 500;

export const isUsername = (value: unknown): value is string => typeof value === 'string' && USERNAME_RE.test(value);
export const isRoom = (value: unknown): value is string => typeof value === 'string' && ROOM_RE.test(value);

/** Trimmed text of 1..500 chars, or null when invalid. */
export function cleanText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return text.length >= 1 && text.length <= MAX_TEXT_LENGTH ? text : null;
}

/** Narrow an unknown socket payload to a plain object (or an empty one). */
export function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

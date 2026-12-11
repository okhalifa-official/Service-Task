// Tiny sessionStorage wrapper that never throws (private mode / SSR safe).
// Used for state recovery (2.3: chat:last:<room>) and for remembering the admin key on /admin (Part 2).
export function readSession(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch (error: unknown) {
    console.warn('sessionStorage is not available', error);
    return null;
  }
}

export function writeSession(key: string, value: string): void {
  try {
    window.sessionStorage.setItem(key, value);
  } catch (error: unknown) {
    console.warn('sessionStorage is not available', error);
  }
}

export function removeSession(key: string): void {
  try {
    window.sessionStorage.removeItem(key);
  } catch (error: unknown) {
    console.warn('sessionStorage is not available', error);
  }
}

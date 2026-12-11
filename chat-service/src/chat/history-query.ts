// Builds the MongoDB query for message history; implements 2.3 state recovery (id > lastMessageId) and the last-50 default.
export const DEFAULT_HISTORY_LIMIT = 50;

export interface HistoryQuery {
  filter: { room: string; id?: { $gt: number } };
  sort: 1 | -1;
  limit?: number; // undefined = no limit (recovery returns ALL missed messages)
  reverse: boolean; // true when we fetched newest-first and must flip back to ascending
}

export function buildHistoryQuery(room: string, afterId?: number, limit?: number): HistoryQuery {
  if (afterId !== undefined) {
    // Recovery / REST "after": everything newer than afterId, oldest first.
    return { filter: { room, id: { $gt: afterId } }, sort: 1, limit, reverse: false };
  }
  // No cursor: take the newest N, then flip so the client receives them ascending.
  return { filter: { room }, sort: -1, limit: limit ?? DEFAULT_HISTORY_LIMIT, reverse: true };
}

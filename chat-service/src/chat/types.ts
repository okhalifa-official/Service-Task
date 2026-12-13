// Shared data shapes of the chat protocol (messages, acks, presence, stats). Used by every feature 2.1-2.7 + Part 2.
export const DEFAULT_ROOMS = ['general', 'random', 'help'];
export const SYSTEM_USERNAME = 'system';

export type MessageType = 'user' | 'system';

export interface ChatMessage {
  id: number;
  room: string;
  username: string;
  text: string;
  type: MessageType;
  createdAt: string; // ISO
}

export type ErrorCode = 'INVALID' | 'BANNED' | 'MUTED' | 'RATE_LIMITED' | 'NOT_JOINED' | 'FORBIDDEN' | 'NOT_FOUND';

export interface AckError {
  ok: false;
  error: ErrorCode;
  message: string;
  retryAfterMs?: number;
}

/** Every client->server event answers with an ack: `{ ok: true, ... }` or an AckError. */
export type Ack = (
  { ok: true } 
  & 
  Record<string, unknown>
) | AckError;

export function fail(error: ErrorCode, message: string, extra: { retryAfterMs?: number } = {}): AckError {
  return { ok: false, error, message, ...extra };
}

export interface PresenceUser {
  username: string;
  status: 'online' | 'offline';
  room: string | null;
  isAdmin: boolean;
  mutedIn: string[];
  bannedIn: string[];
  lastSeen: string; // ISO
}

export interface PresenceSnapshot {
  users: PresenceUser[];
  online: number;
  at: string; // ISO
}

export interface StatsSnapshot {
  at: string;
  messagesPerMinute: number;
  largestRoom: { name: string; online: number } | null;
  mostActiveUser: { username: string; messages: number } | null;
  connectedUsers: number;
  connectedSockets: number;
  totalMessages: number;
  rooms: Array<{ name: string; online: number; messagesLastMinute: number }>;
}

// Zod schemas + inferred types for every payload the chat client receives (socket events, acks, REST, SSE).
// Incoming data is always validated with safeParse before use. Serves features 2.1-2.7 and Part 2 (stats).
import { z } from 'zod';

// ---------- validation rules (same as the server, used by the join form) ----------

export const USERNAME_PATTERN = /^[A-Za-z0-9_-]{2,20}$/;
export const ROOM_PATTERN = /^[a-z0-9-]{2,30}$/;
export const MAX_MESSAGE_LENGTH = 500;
export const DEFAULT_ROOMS = ['general', 'random', 'help'] as const;

export const joinFormSchema = z.object({
  username: z.string().regex(USERNAME_PATTERN, '2-20 characters: letters, digits, _ or -'),
  room: z.string().regex(ROOM_PATTERN, '2-30 characters: lowercase letters, digits or -'),
  adminKey: z.string(),
});
export type JoinFormData = z.infer<typeof joinFormSchema>;

// ---------- messages ----------

export const chatMessageSchema = z.object({
  id: z.number().int(),
  room: z.string(),
  username: z.string(),
  text: z.string(),
  type: z.enum(['user', 'system']),
  createdAt: z.string(),
});
export type ChatMessage = z.infer<typeof chatMessageSchema>;

// ---------- socket events (server -> client) ----------

export const presenceUserSchema = z.object({
  username: z.string(),
  status: z.enum(['online', 'offline']),
  room: z.string().nullable(),
  isAdmin: z.boolean(),
  mutedIn: z.array(z.string()),
  bannedIn: z.array(z.string()),
  lastSeen: z.string(),
});
export type PresenceUser = z.infer<typeof presenceUserSchema>;

export const presenceSnapshotSchema = z.object({
  users: z.array(presenceUserSchema),
  online: z.number().int(),
  at: z.string(),
});
export type PresenceSnapshot = z.infer<typeof presenceSnapshotSchema>;

export const typingEventSchema = z.object({
  room: z.string(),
  username: z.string(),
  isTyping: z.boolean(),
});

export const kickedEventSchema = z.object({ room: z.string(), by: z.string() });

export const mutedEventSchema = z.object({
  room: z.string().optional(),
  username: z.string(),
  muted: z.boolean(),
  by: z.string(),
});

// ---------- acknowledgements (server -> client callback of every emit) ----------

// The first seven are server codes; TIMEOUT and BAD_RESPONSE are produced locally by the client.
export const ackErrorCodeSchema = z.enum([
  'INVALID',
  'BANNED',
  'MUTED',
  'RATE_LIMITED',
  'NOT_JOINED',
  'FORBIDDEN',
  'NOT_FOUND',
  'TIMEOUT',
  'BAD_RESPONSE',
]);
export type AckErrorCode = z.infer<typeof ackErrorCodeSchema>;

export const ackErrorSchema = z.object({
  ok: z.literal(false),
  error: ackErrorCodeSchema,
  message: z.string(),
  retryAfterMs: z.number().optional(),
});
export type AckError = z.infer<typeof ackErrorSchema>;

export const joinAckSchema = z.discriminatedUnion('ok', [
  z.object({
    ok: z.literal(true),
    room: z.string(),
    username: z.string(),
    isAdmin: z.boolean(),
    muted: z.boolean(),
    history: z.array(chatMessageSchema),
    recovered: z.boolean(),
  }),
  ackErrorSchema,
]);
export type JoinAck = z.infer<typeof joinAckSchema>;

export const sendAckSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), message: chatMessageSchema }),
  ackErrorSchema,
]);

export const simpleAckSchema = z.discriminatedUnion('ok', [z.object({ ok: z.literal(true) }), ackErrorSchema]);

// ---------- REST + SSE ----------

export const roomSummarySchema = z.object({
  name: z.string(),
  online: z.number().int(),
  messageCount: z.number().int(),
});
export type RoomSummary = z.infer<typeof roomSummarySchema>;
export const roomsListSchema = z.array(roomSummarySchema);

export const statsSnapshotSchema = z.object({
  at: z.string(),
  messagesPerMinute: z.number(),
  largestRoom: z.object({ name: z.string(), online: z.number() }).nullable(),
  mostActiveUser: z.object({ username: z.string(), messages: z.number() }).nullable(),
  connectedUsers: z.number(),
  connectedSockets: z.number(),
  totalMessages: z.number(),
  rooms: z.array(z.object({ name: z.string(), online: z.number(), messagesLastMinute: z.number() })),
});
export type StatsSnapshot = z.infer<typeof statsSnapshotSchema>;

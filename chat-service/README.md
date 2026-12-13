# chat-service

Live chat with rooms (Socket.IO) and live statistics (Server-Sent Events), served by **one NestJS app on one port (3004)**.
REST, WebSocket and SSE all share the same HTTP server: `@WebSocketGateway()` has no port argument, so it attaches to the HTTP server that `app.listen()` creates. `main.ts` applies the same CORS origins to REST/SSE (`app.enableCors`) and to Socket.IO (a small `IoAdapter` subclass).

## Features

| Feature | Where |
|---------|-------|
| Rooms | `chat.gateway.ts` (`join`), `room-state.service.ts` |
| Typing indicator | `chat.gateway.ts` (`typing`) |
| State recovery with `lastMessageId` | `join` + `history-query.ts` |
| Rate limit, 2 msgs/sec/user (configurable) | `rate-limiter.ts` |
| Online/offline presence for everyone | `presence` event, `room-state.service.ts` |
| MongoDB persistence | `messages.service.ts`, `database.ts` |
| Admin kick, unban and mute | `kick`/`unban`/`mute` events, `moderation.service.ts` |
| Live statistics stream (SSE) | `stats/stats.controller.ts`, `stats.service.ts`, `stats.calc.ts` |

Responses are plain JSON (`[...]` / `{...}`). The browser connects to this service **directly** (`NEXT_PUBLIC_CHAT_URL`) rather than through the api-gateway, because WebSocket and SSE connections are long-lived and the gateway forwards plain HTTP requests.

## Environment (`.env`, copy from `.env.example`)

| Variable | Meaning |
|----------|---------|
| `PORT` | HTTP port, default 3004 |
| `MONGODB_URI` | Mongo connection string (Atlas or local such as `mongodb://127.0.0.1:27017`). Startup fails only if it still contains `<db_password>` |
| `MONGODB_DB_NAME` | Database name, `chat_db` |
| `ADMIN_KEY` | Secret that makes a user an admin and unlocks `/stats` |
| `FRONTEND_ORIGIN` | Allowed browser origin(s) for CORS (REST, SSE and Socket.IO), comma separated if several. Default `http://localhost:3002` |
| `RATE_LIMIT_MAX` | Messages allowed per window per user, default 2 |
| `RATE_LIMIT_WINDOW_MS` | Window size in ms, default 1000 |

Never commit `.env` (it is git-ignored).

## Run

```bash
cd chat-service
npm install
cp .env.example .env     # then fill in MONGODB_URI and ADMIN_KEY
npm run start:dev        # http://localhost:3004   (or: npm run build && npm start)
npm test                 # unit tests, no database needed
npm run test:e2e:live    # live end-to-end test against a RUNNING throwaway test instance (see header of test/e2e.mjs)
```

## Rules

- `username`: `^[A-Za-z0-9_-]{2,20}$` (same name may be used by several browser tabs)
- `room`: `^[a-z0-9-]{2,30}$` (lowercase). `general`, `random`, `help` always exist; any valid name can be joined and then exists
- The username `system` (any letter case) is reserved for server notices (kick / mute / unban); `join` with it returns `INVALID`
- `text`: trimmed, 1 to 500 characters
- Message ids are one global increasing integer (`counters` collection)

## Socket.IO events (client to server)

Every event takes an **ack callback**. The ack is always `{ ok: true, ... }` or
`{ ok: false, error, message, retryAfterMs? }` with `error` one of
`INVALID | BANNED | MUTED | RATE_LIMITED | NOT_JOINED | FORBIDDEN | NOT_FOUND`.

```ts
type ChatMessage = { id: number; room: string; username: string; text: string;
                     type: 'user' | 'system'; createdAt: string /* ISO */ };
```

| Event | Payload | Ack on success | Notes |
|-------|---------|----------------|-------|
| `join` | `{ room, username, adminKey?, lastMessageId? }` | `{ ok, room, username, isAdmin, muted, history: ChatMessage[], recovered: boolean }` | `BANNED` if banned from the room. One room per socket: joining another room leaves the previous one. If `lastMessageId` is an integer, `history` = **all** messages with `id > lastMessageId` ascending and `recovered: true`; otherwise the last 50 ascending, `recovered: false`. `isAdmin` is true only when `adminKey` equals `ADMIN_KEY` (a wrong key just means not admin). |
| `sendMessage` | `{ text }` | `{ ok, message }` | Checks in order: `NOT_JOINED`, `INVALID`, `MUTED`, `RATE_LIMITED` (with `retryAfterMs`). Rejected messages are not stored or counted. On success the message is saved, then `message` is emitted to the room. |
| `typing` | `{ isTyping: boolean }` | none | Relayed as `typing` to the **other** sockets in the room. The server itself sends `isTyping:false` when the user sends a message, leaves, switches room or disconnects. |
| `kick` | `{ username }` | `{ ok }` | Admin, same room. Saves a ban, removes all sockets of the target from the room (they get `kicked`), posts a system message, broadcasts presence. Banned users get `BANNED` on `join` until unbanned. |
| `unban` | `{ username }` | `{ ok }` | Admin. `NOT_FOUND` if the user is not banned. Posts a system message and broadcasts presence. |
| `mute` | `{ username, muted: boolean }` | `{ ok }` | Admin. Saves/removes the mute, emits `muted` to the room, posts a system message, broadcasts presence. A muted user's `sendMessage` returns `MUTED`. |

Admins cannot kick or mute themselves or other admins (`FORBIDDEN`). Non-admins calling these get `FORBIDDEN`.
Unexpected server/database errors also answer the ack (as `INVALID`, "Internal server error") so a client never waits forever.

## Socket.IO events (server to client)

| Event | Payload | Sent to |
|-------|---------|---------|
| `message` | `ChatMessage` | everyone in the room |
| `typing` | `{ room, username, isTyping }` | others in the room |
| `presence` | `{ users: [{ username, status: 'online'\|'offline', room: string\|null, isAdmin, mutedIn: string[], bannedIn: string[], lastSeen }], online: number, at }` | **all** connected sockets, whenever someone joins, switches room, disconnects, is kicked, unbanned or muted/unmuted. `mutedIn` / `bannedIn` list the rooms where the user is muted / banned (also for offline users, so an admin can still unban them). Online users first, then by name. Offline users = anyone who joined since start plus users found in stored messages at boot. |
| `kicked` | `{ room, by }` | the kicked user's sockets |
| `muted` | `{ room, username, muted, by }` | everyone in the room |

Rate limiting has no separate event: the `sendMessage` ack carries `RATE_LIMITED` and `retryAfterMs`.

## REST and SSE

| Endpoint | Description |
|----------|-------------|
| `GET /health` | `{ service: 'chat-service', status: 'ok' }` |
| `GET /rooms` | `[{ name, online, messageCount }]` for the default rooms plus any room with messages or members |
| `GET /rooms/:room/messages?after=<id>&limit=<1..200>` | `ChatMessage[]` ascending. With `after`: messages newer than that id. Without: the last `limit` (default 50) |
| `GET /stats?key=ADMIN_KEY` | One `StatsSnapshot`. 401 without a correct key |
| `GET /stats/stream?key=ADMIN_KEY` | SSE (`@Sse`): one snapshot immediately, then every 1000 ms and right after any message/presence change (throttled to about 4 per second). 401 for a wrong key (thrown before the stream starts) |

```ts
type StatsSnapshot = {
  at: string;
  messagesPerMinute: number;                 // user messages in the last 60 s
  largestRoom: { name, online } | null;      // most online users; tie -> more messages in last 60 s, then name
  mostActiveUser: { username, messages } | null;   // most user messages in the last 10 minutes
  connectedUsers: number;                    // distinct online usernames
  connectedSockets: number;
  totalMessages: number;                     // all stored messages (user + system)
  rooms: { name, online, messagesLastMinute }[];
};
```

The activity windows live in memory but are re-seeded from MongoDB at boot (last 10 minutes of user messages), so the numbers are right after a restart.
Browser usage: `new EventSource(`${CHAT_URL}/stats/stream?key=${key}`)` and parse `event.data` as JSON.

## Admin role

There is no login. A user is an admin if they send `adminKey` in `join` and it equals `ADMIN_KEY` (constant-time comparison). The same key (as `?key=`) protects `/stats` and `/stats/stream`. Admins see the kick / mute / unban controls in the frontend.

## MongoDB collections (`chat_db`)

| Collection | Fields | Indexes |
|-----------|--------|---------|
| `messages` | `id, room, username, text, type, createdAt` | unique `{id}`, `{room, id}`, `{createdAt}` |
| `bans` | `room, username, by, createdAt` | unique `{room, username}` |
| `mutes` | `room, username, by, createdAt` | unique `{room, username}` |
| `counters` | `_id: 'messages', value` | (default `_id`) |

`_id` is never returned to clients. Bans and mutes are also cached in memory (loaded at boot) so checks do not hit the database on every message.

## Code map

```
src/main.ts, app.module.ts, health.controller.ts, database.ts
src/chat/      chat.gateway.ts (socket events) - room-state.service.ts (who is where, presence, typing)
               rate-limiter.ts - messages.service.ts (MongoDB) - moderation.service.ts (bans/mutes, bannedRooms/mutedRooms)
               history-query.ts - validation.ts - types.ts - chat.module.ts
src/stats/     stats.calc.ts (pure math) - stats.service.ts (windows + snapshot) - stats.controller.ts (REST + SSE)
src/rooms/     rooms.controller.ts, rooms.dto.ts
src/common/    admin-key.ts
```

Unit tests (`*.spec.ts`, vitest) cover the rate limiter, room/presence state, moderation lookups, stats math and the history query builder.

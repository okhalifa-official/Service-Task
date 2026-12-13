# Course Platform: NestJS Microservices with an API Gateway and Live Chat

A course platform built from independent NestJS microservices. Users, courses and enrollments each live in their own service with their own MongoDB database, behind a single API Gateway. A Next.js frontend talks to the gateway for all platform data. A separate **chat-service** provides real-time chat rooms over Socket.IO and a live statistics stream over Server-Sent Events.

---

## 1. Architecture

| Component          | Port | Database          | Responsibility                                                                 |
| ------------------ | ---- | ----------------- | ------------------------------------------------------------------------------ |
| frontend           | 3002 | —                 | Next.js UI for the platform, the chat and the admin dashboard                  |
| api-gateway        | 4000 | —                 | Single entry point for platform data; forwards requests to the services        |
| user-service       | 3000 | `users_db`        | User registration, login, user CRUD                                            |
| course-service     | 3001 | `courses_db`      | Course CRUD                                                                    |
| enrollment-service | 3003 | `enrollments_db`  | Enrolls a user in a course; checks both through the other services over HTTP   |
| chat-service       | 3004 | `chat_db`         | Chat rooms, presence, moderation and live statistics; REST, Socket.IO and SSE on one server |

### Request flow

```
Browser (Next.js :3002)
   │  HTTP + JSON
   ▼
API Gateway :4000   ── GET /health (own)
   │  forward(): method + path + body, 5 s timeout
   ├── /users/*        ──► user-service       :3000 ──► users_db
   ├── /courses/*      ──► course-service     :3001 ──► courses_db
   └── /enrollments/*  ──► enrollment-service :3003 ──► enrollments_db
                                  │  GET /users/:id   (HTTP, 5 s timeout)
                                  ├──────────────────► user-service
                                  │  GET /courses/:id (HTTP, 5 s timeout)
                                  └──────────────────► course-service

Browser (Next.js :3002)  ── /chat and /admin pages
   │  Socket.IO (WebSocket) + SSE (EventSource) + REST, same server and port
   ▼
chat-service :3004 ──► chat_db
```

### Design principles

- **Single entry point for platform data.** The browser calls the gateway for users, courses and enrollments; those service URLs are never exposed to the client.
- **Database per service.** Each service owns its database, and no service reads another's data. Enrollment-service asks the user and course services over HTTP instead of reading their databases.
- **Thin gateway.** The gateway forwards the method, path and body to a configured destination and returns the service's response and status code unchanged.
- **Real-time traffic goes straight to chat-service.** WebSocket and SSE connections are long-lived, so the chat and dashboard pages connect to chat-service directly instead of through the HTTP gateway.
- **Independent deployment.** Every component has its own `package.json` and `.env` and can be started, stopped or replaced on its own.

---

## 2. Technology Stack

| Layer     | Technology                                                      |
| --------- | --------------------------------------------------------------- |
| Frontend  | Next.js 16 (App Router), React 19, TypeScript, socket.io-client |
| Gateway   | NestJS 12, `@nestjs/config`, native `fetch`                     |
| Services  | NestJS 12, `class-validator`, official `mongodb` driver         |
| Real time | Socket.IO 4 (`@nestjs/websockets`), Server-Sent Events (RxJS)   |
| Database  | MongoDB Atlas (one database per service)                        |
| Testing   | Vitest unit tests, end-to-end scripts                           |
| Runtime   | Node.js 22+                                                     |

---

## 3. Setup and Running

### Prerequisites

- Node.js 22 or newer
- A MongoDB Atlas cluster with a database user, and your IP allowed under **Network Access**

### 3.1 Environment variables

Each app reads its own env file. Copy the `.env.example` in each folder to `.env` (frontend: `.env.local.example` to `.env.local`) and fill in the values. Never commit real values.

| App                | File                      | Variables (see the example file for defaults)                                                          |
| ------------------ | ------------------------- | ------------------------------------------------------------------------------------------------------ |
| user-service       | `user-service/.env`       | `PORT`, `MONGODB_URI`, `MONGODB_DB_NAME` (`users_db`)                                                  |
| course-service     | `course-service/.env`     | `PORT`, `MONGODB_URI`, `MONGODB_DB_NAME` (`courses_db`)                                                |
| enrollment-service | `enrollment-service/.env` | `PORT`, `MONGODB_URI`, `MONGODB_DB_NAME` (`enrollments_db`), `USER_SERVICE_URL`, `COURSE_SERVICE_URL` |
| api-gateway        | `api-gateway/.env`        | `PORT`, `USER_SERVICE_URL`, `COURSE_SERVICE_URL`, `ENROLLMENT_SERVICE_URL`, `FRONTEND_ORIGIN`          |
| chat-service       | `chat-service/.env`       | `PORT` (3004), `MONGODB_URI`, `MONGODB_DB_NAME` (`chat_db`), `ADMIN_KEY`, `FRONTEND_ORIGIN`, `RATE_LIMIT_MAX`, `RATE_LIMIT_WINDOW_MS` |
| frontend           | `frontend/.env.local`     | `NEXT_PUBLIC_API_URL` (default `http://localhost:4000`), `NEXT_PUBLIC_CHAT_URL` (default `http://localhost:3004`) |

Example shape for a service that uses MongoDB (placeholders only):

```dotenv
PORT=3000
MONGODB_URI=mongodb+srv://<db_user>:<db_password>@<cluster-host>/
MONGODB_DB_NAME=users_db
```

> Special characters in the database password must be URL-encoded (for example `@` becomes `%40`). `FRONTEND_ORIGIN` sets the allowed CORS origins for the gateway and chat-service; it accepts several comma-separated origins and defaults to `http://localhost:3002`. Choose your own `ADMIN_KEY` for chat-service.

### 3.2 Install and start

Start the components in this order, each in its own terminal (run `npm install` once per folder first):

```bash
cd user-service       && npm install && npm run start:dev   # :3000
cd course-service     && npm install && npm run start:dev   # :3001
cd enrollment-service && npm install && npm run start:dev   # :3003
cd chat-service       && npm install && npm run start:dev   # :3004
cd api-gateway        && npm install && npm run start:dev   # :4000
cd frontend           && npm install && npm run dev         # :3002
```

Open **http://localhost:3002**. Every service exposes `GET /health` (`{ "service": "<name>", "status": "ok" }`) for a quick liveness check. chat-service runs on its own, so the chat works even when the other services are stopped.

On first start, user-service and course-service create their indexes and seed sample data if their collection is empty (users `john@example.com` / `jane@example.com`, and three sample courses).

### 3.3 Tests

```bash
# Unit tests (no database needed), in any service folder
npm test

# End-to-end check through the gateway (user, course, enrollment services and gateway running)
npm run test:smoke          # or: GATEWAY_URL=http://localhost:4000 node smoke-test.mjs
```

The smoke test prints `PASS`/`FAIL` per step (health, users, login, courses, enrollments and their error cases) and exits with code 1 on any failure. It creates a temporary user, course and enrollment and deletes them at the end.

chat-service also has a live end-to-end test (34 checks covering REST, Socket.IO, restart persistence and SSE). It creates test data, so run it against a separate test instance and database:

```bash
# terminal 1: test instance (local mongod on :27027, separate port and database)
cd chat-service && npm run build
PORT=3994 MONGODB_URI=mongodb://127.0.0.1:27027 MONGODB_DB_NAME=chat_e2e ADMIN_KEY=e2e-admin \
  RATE_LIMIT_MAX=2 RATE_LIMIT_WINDOW_MS=1000 node dist/main.js
# terminal 2: the test (set CHAT_RESTART_CMD to a command that restarts the instance above
# to include the restart-persistence checks)
cd chat-service && CHAT_URL=http://localhost:3994 ADMIN_KEY=e2e-admin node test/e2e.mjs
```

---

## 4. Platform API

All requests go to the gateway at `http://localhost:4000`. Bodies are JSON (`Content-Type: application/json`). Ids are positive integers.

| Method | Path                | Body                                      | Success | Error statuses                         |
| ------ | ------------------- | ----------------------------------------- | ------- | -------------------------------------- |
| GET    | `/health`           | —                                         | 200     | —                                      |
| GET    | `/users`            | —                                         | 200     | —                                      |
| GET    | `/users/:id`        | —                                         | 200     | 400 bad id, 404                        |
| POST   | `/users`            | `{ name, email, password }`               | 201     | 400 validation, 409 email exists       |
| POST   | `/users/login`      | `{ email, password }`                     | 200     | 400 validation, 401 invalid credentials |
| PATCH  | `/users/:id`        | any of `{ name, email, password }`        | 200     | 400, 404, 409                          |
| DELETE | `/users/:id`        | —                                         | 200 `{ id }` | 400 bad id, 404                   |
| GET    | `/courses`          | —                                         | 200     | —                                      |
| GET    | `/courses/:id`      | —                                         | 200     | 400 bad id, 404                        |
| POST   | `/courses`          | `{ name, price }`                         | 201     | 400 validation                         |
| PATCH  | `/courses/:id`      | any of `{ name, price }`                  | 200     | 400, 404                               |
| DELETE | `/courses/:id`      | —                                         | 200 `{ id }` | 400 bad id, 404                   |
| GET    | `/enrollments`      | —                                         | 200     | —                                      |
| GET    | `/enrollments/:id`  | —                                         | 200     | 400 bad id, 404                        |
| POST   | `/enrollments`      | `{ userId, courseId }`                    | 201     | 400 validation / user or course does not exist, 409 already enrolled, 503 a service is down |
| DELETE | `/enrollments/:id`  | —                                         | 200 `{ id }` | 400 bad id, 404                   |

Gateway-level errors: **503** if a service is unreachable or does not answer within 5 seconds, **502** if a service returns an unparsable response.

**Validation rules:** user `name` at least 3 characters, `email` a valid address (trimmed, lowercased, unique), `password` at least 6 characters (login only requires a non-empty string). Course `name` non-empty, `price` a number >= 0. Enrollment `userId` and `courseId` positive integers. Unknown fields are rejected with 400.

**Response format.** Every success is wrapped by a global interceptor, and the gateway passes it through:

```json
{ "statusCode": 200, "message": "Success", "data": { "id": 1, "name": "Course 1", "price": 100 } }
```

Users are returned as `{ id, name, email }`; the password is never returned. An enrollment is `{ id, userId, courseId, courseName, price, enrolledAt }`. Errors use NestJS's standard body:

```json
{ "statusCode": 404, "message": "Course not found", "error": "Not Found" }
```

### Examples

```bash
# Register
curl -X POST http://localhost:4000/users -H "Content-Type: application/json" \
  -d '{"name":"Sara Ahmed","email":"sara@example.com","password":"secret123"}'

# Log in
curl -X POST http://localhost:4000/users/login -H "Content-Type: application/json" \
  -d '{"email":"sara@example.com","password":"secret123"}'

# Update only a course's price
curl -X PATCH http://localhost:4000/courses/1 -H "Content-Type: application/json" -d '{"price":250}'

# Enroll user 1 in course 2
curl -X POST http://localhost:4000/enrollments -H "Content-Type: application/json" \
  -d '{"userId":1,"courseId":2}'
```

---

## 5. Live Chat

chat-service serves three protocols from one NestJS HTTP server on port 3004:

| Protocol  | Used for                                                                 |
| --------- | ------------------------------------------------------------------------ |
| Socket.IO | Joining rooms, sending messages, typing indicator, presence, moderation  |
| SSE       | `/stats/stream`, a live statistics feed for the admin dashboard          |
| REST      | `/health`, `/rooms`, `/rooms/:room/messages`, `/stats`                   |

Responses are plain JSON. The full event and endpoint reference is in [chat-service/README.md](chat-service/README.md).

### Features

- **Rooms.** Users join a room by name; messages reach only the people in that room.
- **Persistent history.** Messages are stored in MongoDB and survive a server restart. Every message gets a global, increasing id.
- **State recovery.** After a reconnect, the client sends the last message id it saw and receives only the messages it missed.
- **Typing indicator.** Other users in the room see who is typing.
- **Presence.** Everyone sees who is online and in which room, updated live.
- **Rate limiting.** Each user may send at most 2 messages per second (configurable); extra messages are rejected with a "slow down" notice.
- **Moderation.** An admin can mute a user, or kick them, which bans them from that room until unbanned. Bans and mutes are stored in MongoDB.
- **Live dashboard.** `/admin` shows messages per minute, the largest room, the most active user, connected users, a live chart and a rooms table, all pushed over SSE.

### Using it

Open **http://localhost:3002/chat**, pick a username and a room, and join. To try presence, rooms and typing with several users, open them side by side: a normal window, a private window and a second browser each get their own user.

**Admin role.** Fill the optional **Admin key** field in the join form with chat-service's `ADMIN_KEY`. The user then gets an Admin badge and Kick, Mute and Unban buttons next to the other users in the same room (admins cannot moderate themselves or each other). The same key opens **http://localhost:3002/admin**. The username `system` is reserved for server notices.

### Screenshots

| Feature | Screenshot |
| ------- | ---------- |
| Join form | [01-join-form.png](docs/screenshots/01-join-form.png) |
| Rooms, two users | [02-rooms-two-users-general.png](docs/screenshots/02-rooms-two-users-general.png) |
| Room isolation | [03-room-isolation-carol-random.png](docs/screenshots/03-room-isolation-carol-random.png) |
| Typing indicator | [04-typing-indicator.png](docs/screenshots/04-typing-indicator.png) |
| Rate limiting | [05-rate-limit.png](docs/screenshots/05-rate-limit.png) |
| Presence online/offline | [06-presence-online-offline.png](docs/screenshots/06-presence-online-offline.png) |
| State recovery | [07-state-recovery.png](docs/screenshots/07-state-recovery.png) |
| Admin mute | [08-admin-mute.png](docs/screenshots/08-admin-mute.png), [08b (admin view)](docs/screenshots/08b-admin-mute-teacher-view.png) |
| Admin kick / ban | [09-admin-kick.png](docs/screenshots/09-admin-kick.png), [09b (admin view)](docs/screenshots/09b-admin-kick-teacher-view.png), [09c (after unban)](docs/screenshots/09c-admin-unban-teacher-view.png) |
| History after reload | [10-history-after-reload.png](docs/screenshots/10-history-after-reload.png) |
| Dashboard (SSE) | [11-admin-dashboard.png](docs/screenshots/11-admin-dashboard.png), [12 (live update)](docs/screenshots/12-admin-dashboard-live.png), [11b (wrong key)](docs/screenshots/11b-admin-wrong-key.png) |

---

## 6. Data Model

| Database (service)            | Collection    | Fields                                                              |
| ----------------------------- | ------------- | ------------------------------------------------------------------- |
| `users_db` (user)             | `users`       | `id`, `name`, `email` (unique, lowercase), `password`               |
| `courses_db` (course)         | `courses`     | `id`, `name`, `price` (>= 0)                                        |
| `enrollments_db` (enrollment) | `enrollments` | `id`, `userId`, `courseId`, `courseName`, `price`, `enrolledAt` (ISO string); unique on (`userId`, `courseId`) |
| `chat_db` (chat)              | `messages`, `bans`, `mutes` | chat messages with global ids, and per-room ban and mute records |

The API uses small numeric ids rather than MongoDB `ObjectId`s. Each database has a `counters` collection that hands out the next id atomically (`findOneAndUpdate` with `$inc`), and MongoDB's `_id` is never returned. An enrollment stores a snapshot of the course name and price at enrollment time, so enrollment-service never needs to query `courses_db`.

---

## 7. Frontend

| Page                         | Features                                                  |
| ---------------------------- | --------------------------------------------------------- |
| `/`                          | Overview and navigation                                   |
| `/login`                     | Log in, or switch to the register form                    |
| `/users`, `/users/[id]`      | List, view, edit and delete users                         |
| `/courses`, `/courses/[id]`  | List, create, view, edit and delete courses               |
| `/enrollments`               | List enrollments, enroll a user in a course, remove one   |
| `/chat`                      | Live chat: rooms, typing, presence, admin controls        |
| `/admin`                     | Live statistics dashboard (needs the admin key)           |

Platform pages read the gateway URL from `NEXT_PUBLIC_API_URL`; the chat and dashboard pages read the chat-service URL from `NEXT_PUBLIC_CHAT_URL`.

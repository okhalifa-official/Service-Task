# Course Platform — NestJS Microservices with an API Gateway

**Course:** CS425 Service-Oriented Programming
**Student:** Omar Khalifa — *ID: 247923*

A small course-platform backend built as three independent NestJS microservices (users, courses, enrollments) behind an API Gateway, each with its own MongoDB database, plus a Next.js frontend that talks only to the gateway. A fourth service, **chat-service**, adds live chat (Socket.IO) and a live statistics stream (SSE); see [section 9](#9-live-chat-cs425-assignment).

---

## 1. Architecture

| Component          | Port | Database          | Responsibility                                                                 |
| ------------------ | ---- | ----------------- | ------------------------------------------------------------------------------ |
| frontend           | 3002 | —                 | Next.js UI; calls only the gateway                                             |
| api-gateway        | 4000 | —                 | Single public entry point; forwards requests to the services (no business logic) |
| user-service       | 3000 | `users_db`        | User registration, login, user CRUD                                            |
| course-service     | 3001 | `courses_db`      | Course CRUD                                                                    |
| enrollment-service | 3003 | `enrollments_db`  | Enroll a user in a course; validates both through the other services over HTTP |
| chat-service       | 3004 | `chat_db`         | Live chat rooms (Socket.IO), admin kick/mute, presence, live stats (SSE); REST + Socket.IO + SSE on one server. Reached **directly** by the browser, not through the gateway |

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

Browser (Next.js :3002)  ── /chat and /admin pages, direct to NEXT_PUBLIC_CHAT_URL
   │  Socket.IO (WebSocket) + SSE (EventSource) + REST, same server and port
   ▼
chat-service :3004 ──► chat_db   (not proxied by the gateway, see section 9)
```

**Design principles**

- **Single entry point.** The browser only calls the gateway; service URLs are never exposed to the client.
- **Database per service.** Each service owns its database; no service reads another's data. Enrollment-service talks to the user and course services over HTTP, never to their databases.
- **Thin gateway.** It forwards the method, path and body to a configured destination and returns the service's response and status code unchanged.
- **Independent deployment.** Every component has its own `package.json` and `.env` and can be started, stopped or replaced on its own.

---

## 2. Technology Stack

| Layer    | Technology                                              |
| -------- | ------------------------------------------------------- |
| Frontend | Next.js 16 (App Router), React 19, TypeScript           |
| Gateway  | NestJS 12, `@nestjs/config`, native `fetch`             |
| Services | NestJS 12, `class-validator`, official `mongodb` driver |
| Database | MongoDB Atlas (one database per service)                |
| Runtime  | Node.js 22+                                             |

---

## 3. Setup and Running

### Prerequisites

- Node.js 22 or newer
- A MongoDB Atlas cluster with a database user, and your IP allowed under **Network Access**

### 3.1 Environment variables

Each app reads its own env file. Copy the `.env.example` in each folder to `.env` (frontend: `.env.local.example` to `.env.local`) and fill in the values. Never commit real values.

| App                | File                  | Variables (see the example file for defaults)                                                              |
| ------------------ | --------------------- | ---------------------------------------------------------------------------------------------------------- |
| user-service       | `user-service/.env`       | `PORT`, `MONGODB_URI`, `MONGODB_DB_NAME` (`users_db`)                                                  |
| course-service     | `course-service/.env`     | `PORT`, `MONGODB_URI`, `MONGODB_DB_NAME` (`courses_db`)                                                |
| enrollment-service | `enrollment-service/.env` | `PORT`, `MONGODB_URI`, `MONGODB_DB_NAME` (`enrollments_db`), `USER_SERVICE_URL`, `COURSE_SERVICE_URL` |
| api-gateway        | `api-gateway/.env`        | `PORT`, `USER_SERVICE_URL`, `COURSE_SERVICE_URL`, `ENROLLMENT_SERVICE_URL`, `FRONTEND_ORIGIN`          |
| chat-service       | `chat-service/.env`       | `PORT` (3004), `MONGODB_URI`, `MONGODB_DB_NAME` (`chat_db`), `ADMIN_KEY`, `FRONTEND_ORIGIN`, `RATE_LIMIT_MAX`, `RATE_LIMIT_WINDOW_MS` |
| frontend           | `frontend/.env.local`     | `NEXT_PUBLIC_API_URL` (gateway URL, default `http://localhost:4000`), `NEXT_PUBLIC_CHAT_URL` (chat-service URL, default `http://localhost:3004`) |

Example shape for a service that uses MongoDB (placeholders only):

```dotenv
PORT=3000
MONGODB_URI=mongodb+srv://<db_user>:<db_password>@<cluster-host>/
MONGODB_DB_NAME=users_db
```

> `.env` files contain credentials and are excluded from version control. Special characters in the database password must be URL-encoded (for example `@` becomes `%40`). `FRONTEND_ORIGIN` (gateway CORS) accepts several comma-separated origins and defaults to `http://localhost:3002`.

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

Open **http://localhost:3002**. The services expose `GET /health` (`{ "service": "<name>", "status": "ok" }`) for a quick liveness check.

On first start, user-service and course-service create their indexes and seed sample data if their collection is empty (users `john@example.com` / `jane@example.com`, and three sample courses).

### 3.3 Smoke test

`smoke-test.mjs` runs an end-to-end check through the gateway only (health, users, login, courses, enrollments and their error cases). Node 20+ is enough; no dependencies.

```bash
# user, course, enrollment services and the gateway must be running first
npm run test:smoke          # or: node smoke-test.mjs
GATEWAY_URL=http://localhost:4000 node smoke-test.mjs
```

It prints `PASS`/`FAIL` per step and exits with code 1 on any failure. **It writes temporary test records (a user, a course and an enrollment) to the real databases and deletes them at the end**, so only run it when you are happy with that.

---

## 4. API Reference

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

`/health` is the gateway's own check. Gateway-level errors: **503** if a service is unreachable or does not answer within 5 seconds, **502** if a service returns an unparsable response.

**Validation rules:** user `name` at least 3 characters, `email` a valid address (trimmed, lowercased, unique), `password` a string of at least 6 characters (login only requires a non-empty string). Course `name` non-empty, `price` a number >= 0. Enrollment `userId` and `courseId` positive integers. Unknown fields are rejected with 400.

**Response format.** Services wrap every success in a global interceptor, and the gateway passes it through:

```json
{ "statusCode": 200, "message": "Success", "data": { "id": 1, "name": "Course 1", "price": 100 } }
```

Users are returned as `{ id, name, email }`; the password is never returned. An enrollment is `{ id, userId, courseId, courseName, price, enrolledAt }`. Errors use NestJS's standard body and are passed through unchanged:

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

## 5. Data Model

| Database (service)          | Collection    | Fields                                                              |
| --------------------------- | ------------- | ------------------------------------------------------------------- |
| `users_db` (user)           | `users`       | `id`, `name`, `email` (unique, lowercase), `password`               |
| `courses_db` (course)       | `courses`     | `id`, `name`, `price` (>= 0)                                        |
| `enrollments_db` (enrollment) | `enrollments` | `id`, `userId`, `courseId`, `courseName`, `price`, `enrolledAt` (ISO string); unique on (`userId`, `courseId`) |

The API uses small numeric ids rather than MongoDB `ObjectId`s. Each database has a `counters` collection that hands out the next id atomically (`findOneAndUpdate` with `$inc`). MongoDB's `_id` is never returned. An enrollment stores a snapshot of the course name and price at enrollment time, so the enrollment service never needs to query `courses_db`.

---

## 6. Frontend

| Page                         | Features                                                  |
| ---------------------------- | --------------------------------------------------------- |
| `/`                          | Overview and navigation                                   |
| `/login`                     | Log in, or switch to the register form                    |
| `/users`, `/users/[id]`      | List, view, edit and delete users                         |
| `/courses`, `/courses/[id]`  | List, create, view, edit and delete courses               |
| `/enrollments`               | List enrollments, enroll a user in a course, remove one   |
| `/chat`                      | Live chat: rooms, typing, presence, admin controls (talks to chat-service directly) |
| `/admin`                     | Live statistics dashboard fed by SSE (needs the admin key) |

The frontend reads the gateway URL from `NEXT_PUBLIC_API_URL` (default `http://localhost:4000`).

---

## 7. Lab alignment

| Lab feature                                   | Where it is implemented                                                                                         |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Thin controllers (Lab 5)                      | Controllers only map routes to service methods; logic and Mongo access live in `*.service.ts`; `ParseIntPipe` on ids |
| DTO + `ValidationPipe` (Lab 5)                | `class-validator` DTOs; global `ValidationPipe({ whitelist, forbidNonWhitelisted, transform })` in every service |
| Proper HTTP errors and status codes (Lab 5)   | Nest exceptions (400/401/404/409); never a 200 with an error message; Mongo duplicate-key (11000) mapped to 409 |
| Health endpoints (Lab 6)                      | `GET /health` in the gateway and every service                                                                  |
| API Gateway forwarding (Lab 6)                | `GatewayService.forward()` to fixed, env-configured URLs, 5 s timeout, unreachable becomes 503, bad response becomes 502, service errors pass through |
| Database per service (Lab 6)                  | `users_db`, `courses_db`, `enrollments_db`, each with its own connection settings                              |
| Cross-service validation (Lab 6)              | Enrollment-service checks user and course over HTTP (5 s timeout); downstream 404 becomes 400 "User/Course does not exist", downstream failure becomes 503 |
| Environment-driven configuration (Lab 6)      | Ports, URLs, DB names and CORS origin come from `.env` via `@nestjs/config`                                     |
| Smoke test (Lab 6)                            | `smoke-test.mjs` exercises the whole system through the gateway                                                 |

---

## 8. Known Limitations

- **Passwords are stored in plain text** (never returned by the API). **There are no sessions or JWTs**: login only checks credentials and no route is protected. Hashing and authentication come in Lab 8.
- **No stock or capacity logic.** Any number of users can enroll in a course; the only rule is one enrollment per user and course.
- **HTTP-only communication.** Services and the gateway talk over HTTP/JSON; the TCP transport comes in Lab 7.
- **No distributed transactions.** Deleting a user or course does not remove their enrollments, and an enrollment keeps the course name and price from when it was created.

---

## 9. Live Chat (CS425 assignment)

**What it is.** `chat-service` is a fifth NestJS app (port **3004**, database `chat_db`) that implements the live-chat assignment: Socket.IO rooms, typing indicator, state recovery after a reconnect, rate limiting (2 messages per second per user), online/offline presence for everyone, MongoDB message persistence that survives a restart, and admin kick / mute (Part 1); plus a Server-Sent Events statistics stream and a Next.js dashboard (Part 2).

**One server, three protocols.** REST (`/health`, `/rooms`, `/rooms/:room/messages`, `/stats`), the Socket.IO gateway and the SSE stream (`/stats/stream`) are all served by the same NestJS HTTP server on port 3004. The browser connects to it directly through `NEXT_PUBLIC_CHAT_URL`; this is a documented deviation from the "everything goes through the gateway" rule, because proxying WebSocket/SSE through the gateway is out of scope and the assignment asks for one server for both. Responses are plain JSON (no `{ statusCode, message, data }` envelope in this service). Full event and endpoint reference: [chat-service/README.md](chat-service/README.md).

**Configuration.**

- `chat-service/.env` (copy from `chat-service/.env.example`): `PORT`, `MONGODB_URI`, `MONGODB_DB_NAME`, `ADMIN_KEY`, `FRONTEND_ORIGIN` (CORS, comma-separated), `RATE_LIMIT_MAX`, `RATE_LIMIT_WINDOW_MS`. Choose your own `ADMIN_KEY`; never commit it.
- `frontend/.env.local` (copy from `frontend/.env.local.example`): `NEXT_PUBLIC_CHAT_URL=http://localhost:3004`.

**Start.**

```bash
cd chat-service && npm install && cp .env.example .env   # fill in MONGODB_URI and ADMIN_KEY
npm run start:dev                                        # http://localhost:3004  (GET /health)
cd ../frontend && npm install && npm run dev             # http://localhost:3002
```

Open **http://localhost:3002/chat** to chat and **http://localhost:3002/admin** for the dashboard. chat-service does not need the other services (the gateway, user, course and enrollment services) to be running.

**Testing with several clients.** Presence, rooms and typing need more than one user. Each browser tab has its own socket and its own sessionStorage (the last-seen message id per room), so several tabs also work; after a reload you join again and the room history loads from MongoDB, but separate windows are easier to watch side by side:

1. Open `/chat` in a normal window and join as `alice` in `#general`.
2. Open `/chat` in a **private/incognito window** and join as `bob` in `#general`.
3. Open `/chat` in a **second browser** (for example Safari next to Chrome) and join as `carol` in `#random`.

Now type in one window to see the typing indicator in the others, send messages (only people in the same room get them), close a window to watch that user go offline in the others' Users list, and use "Simulate disconnect" to see state recovery (messages sent while disconnected arrive once on reconnect). Sending more than 2 messages per second shows the "Slow down" notice.

**Admin role.** There is no login. In the join form, fill the optional **Admin key** field with the server's `ADMIN_KEY`; the user then gets an Admin badge and Kick / Mute / Unban buttons next to the other users in the same room (admins cannot moderate themselves or each other). Kicked users get a persistent ban for that room until an admin unbans them; the Users list shows a *Banned* badge and an *Unban* button to the admin, and a *Muted* badge for muted users. The username `system` is reserved for server notices. The same key opens the **/admin** dashboard (messages per minute, largest room, most active user, connected users, live chart and rooms table, pushed over SSE).

**Tests.**

```bash
cd chat-service
npm test                 # unit tests (vitest), no database needed
```

The live end-to-end test (`npm run test:e2e:live`, 34 checks covering REST, Socket.IO, restart persistence and SSE) runs against a **running throwaway test instance** and **creates test data** in whatever database that instance uses, so never point it at a shared or production database. Example with a local MongoDB:

```bash
# terminal 1: test instance (local mongod on :27027, separate port and database)
cd chat-service && npm run build
PORT=3994 MONGODB_URI=mongodb://127.0.0.1:27027 MONGODB_DB_NAME=chat_e2e ADMIN_KEY=e2e-admin \
  RATE_LIMIT_MAX=2 RATE_LIMIT_WINDOW_MS=1000 node dist/main.js
# terminal 2: the test (CHAT_RESTART_CMD = a command that restarts the instance above with the same env;
# without it the restart-persistence checks are skipped)
cd chat-service && CHAT_URL=http://localhost:3994 ADMIN_KEY=e2e-admin node test/e2e.mjs
```

**Screenshots.** Captured from a real browser walkthrough, in [docs/screenshots/](docs/screenshots/):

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
| Admin kick / ban | [09-admin-kick.png](docs/screenshots/09-admin-kick.png), [09b (admin view, Banned + Unban)](docs/screenshots/09b-admin-kick-teacher-view.png), [09c (after unban)](docs/screenshots/09c-admin-unban-teacher-view.png) |
| History after reload | [10-history-after-reload.png](docs/screenshots/10-history-after-reload.png) |
| Dashboard (SSE) | [11-admin-dashboard.png](docs/screenshots/11-admin-dashboard.png), [12 (live update)](docs/screenshots/12-admin-dashboard-live.png), [11b (wrong key)](docs/screenshots/11b-admin-wrong-key.png) |

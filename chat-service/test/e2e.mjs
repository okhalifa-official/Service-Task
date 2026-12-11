// Live end-to-end test of chat-service against a RUNNING instance (REST + Socket.IO + SSE on one port).
//
// WARNING: this CREATES TEST DATA (messages, bans, mutes, users, rooms) in whatever database the target
// service uses. Run it ONLY against a throwaway test instance (e.g. a local mongod), never against production
// or a shared Atlas database. Room and user names get a random suffix so repeated runs do not collide.
//
// Start the test instance with the rate limit the assignment specifies, e.g.:
//   PORT=3994 MONGODB_URI=mongodb://127.0.0.1:27027 MONGODB_DB_NAME=chat_e2e ADMIN_KEY=e2e-admin \
//   RATE_LIMIT_MAX=2 RATE_LIMIT_WINDOW_MS=1000 node dist/main.js
// then:
//   CHAT_URL=http://127.0.0.1:3994 ADMIN_KEY=e2e-admin node test/e2e.mjs
//
// Env:
//   CHAT_URL           base URL of the service (default http://127.0.0.1:3994)
//   ADMIN_KEY          the service's ADMIN_KEY (default e2e-admin)
//   CHAT_RESTART_CMD   optional shell command that stops and restarts the service with the SAME env and returns
//                      once it is up. Needed for the persistence-after-restart checks (2.6); skipped without it.
//
// Prints PASS/FAIL per check; exit code 1 if anything failed.
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { io } from 'socket.io-client';

const BASE = (process.env.CHAT_URL || 'http://127.0.0.1:3994').replace(/\/$/, '');
const ADMIN_KEY = process.env.ADMIN_KEY || 'e2e-admin';
const RESTART_CMD = process.env.CHAT_RESTART_CMD;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const sfx = Math.random().toString(36).slice(2, 7);
const R = (name) => `${name}-${sfx}`; // room names (a-z0-9-, <= 30)
const U = (name) => `${name}-${sfx}`; // usernames (<= 20)

let passed = 0;
let failed = 0;
const failures = [];

async function check(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`PASS  ${name}`);
  } catch (error) {
    failed++;
    failures.push(name);
    console.log(`FAIL  ${name}\n        ${String(error.message ?? error).split('\n').join('\n        ')}`);
  }
}

// ---------- socket helpers ----------
const clients = [];

async function connect(label) {
  const socket = io(BASE, { transports: ['websocket'], forceNew: true, reconnection: false });
  const c = { label, socket, events: [] };
  socket.onAny((ev, data) => c.events.push({ ev, data, t: Date.now() }));
  await new Promise((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
  });
  clients.push(c);
  return c;
}

const closeAll = async () => {
  for (const c of clients.splice(0)) c.socket.close();
  await sleep(150);
};

const emit = (c, ev, payload) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no ack for ${ev} on ${c.label}`)), 3000);
    c.socket.emit(ev, payload, (ack) => {
      clearTimeout(timer);
      resolve(ack);
    });
  });

const mark = (c) => c.events.length;
const matching = (c, ev, pred = () => true, from = 0) => c.events.slice(from).filter((e) => e.ev === ev && pred(e.data));

async function waitFor(c, ev, pred = () => true, { from = 0, timeout = 2500 } = {}) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const hit = matching(c, ev, pred, from)[0];
    if (hit) return hit.data;
    await sleep(15);
  }
  throw new Error(`timeout waiting for '${ev}' on ${c.label}`);
}

async function expectNone(c, ev, pred, from, ms = 300) {
  await sleep(ms);
  const hits = matching(c, ev, pred, from);
  assert.equal(hits.length, 0, `${c.label} unexpectedly received ${ev}: ${JSON.stringify(hits[0]?.data)}`);
}

const sent = []; // every user message the test stored: { room, id, username, text }

/** Join a room; returns the ack. */
async function join(c, room, username, extra = {}) {
  const ack = await emit(c, 'join', { room, username, ...extra });
  c.username = username;
  return ack;
}

/** Send a message, waiting out the rate limit when needed (for tests that are not about the rate limit). */
async function say(c, text) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const ack = await emit(c, 'sendMessage', { text });
    if (ack.ok) {
      sent.push({ room: ack.message.room, id: ack.message.id, username: ack.message.username, text });
      return ack.message;
    }
    if (ack.error !== 'RATE_LIMITED') throw new Error(`sendMessage failed: ${JSON.stringify(ack)}`);
    await sleep(ack.retryAfterMs + 30);
  }
  throw new Error('rate limited too often');
}

const userOf = (presence, username) => presence.users.find((u) => u.username === username);

// ---------- REST helpers ----------
const getJson = async (path) => {
  const res = await fetch(BASE + path);
  return { status: res.status, body: await res.json().catch(() => null), headers: res.headers };
};
const history = async (room, query = '') => (await getJson(`/rooms/${room}/messages?limit=200${query}`)).body;

// ---------- SSE helper ----------
function openSse(key) {
  const abort = new AbortController();
  const events = [];
  const startedAt = Date.now();
  const ready = (async () => {
    const res = await fetch(`${BASE}/stats/stream?key=${encodeURIComponent(key)}`, {
      signal: abort.signal,
      headers: { accept: 'text/event-stream' },
    });
    const sse = { status: res.status, contentType: res.headers.get('content-type') };
    if (res.status !== 200) return sse;
    (async () => {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
          let end;
          while ((end = buffer.indexOf('\n\n')) >= 0) {
            const block = buffer.slice(0, end);
            buffer = buffer.slice(end + 2);
            const data = block
              .split('\n')
              .filter((line) => line.startsWith('data:'))
              .map((line) => line.slice(5).trim())
              .join('\n');
            if (data) events.push({ t: Date.now(), data: JSON.parse(data) });
          }
        }
      } catch {
        // aborted
      }
    })();
    return sse;
  })();
  return { events, ready, startedAt, close: () => abort.abort() };
}

async function waitStats(sse, pred, timeout = 2500) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const hit = sse.events.find((e) => pred(e.data));
    if (hit) return hit;
    await sleep(20);
  }
  throw new Error(`no SSE snapshot matched; last = ${JSON.stringify(sse.events.at(-1)?.data)}`);
}

// =====================================================================================================
console.log(`chat-service e2e against ${BASE} (suffix ${sfx})\n`);

const roomA = R('room-a');
const roomB = R('room-b');
const roomC = R('room-c');
const roomR = R('rate');
const roomP = R('pres');
const roomM = R('mod');
const roomS1 = R('stats1');
const roomS2 = R('stats2');
const allRooms = [roomA, roomB, roomC, roomR, roomP, roomM, roomS1, roomS2];

// ---------- 9. health + rooms shape ----------
const baseline = (await getJson(`/stats?key=${ADMIN_KEY}`)).body;
const cleanInstance =
  baseline && baseline.connectedSockets === 0 && baseline.messagesPerMinute === 0 && baseline.mostActiveUser === null;
if (!cleanInstance) console.log('NOTE  target instance is not idle/empty: exact stats checks are relaxed to >=\n');

await check('9. GET /health -> { service:"chat-service", status:"ok" }', async () => {
  const { status, body } = await getJson('/health');
  assert.equal(status, 200);
  assert.deepEqual(body, { service: 'chat-service', status: 'ok' });
});

await check('9. GET /rooms -> array of { name, online, messageCount } incl. default rooms', async () => {
  const { status, body } = await getJson('/rooms');
  assert.equal(status, 200);
  assert.ok(Array.isArray(body));
  for (const r of body) {
    assert.equal(typeof r.name, 'string');
    assert.equal(typeof r.online, 'number');
    assert.equal(typeof r.messageCount, 'number');
  }
  for (const name of ['general', 'random', 'help']) assert.ok(body.some((r) => r.name === name), `missing ${name}`);
});

await check('9. REST validation: bad room name and limit=500 -> 400, unknown room -> []', async () => {
  assert.equal((await getJson('/rooms/BAD_ROOM/messages')).status, 400);
  assert.equal((await getJson(`/rooms/${roomA}/messages?limit=500`)).status, 400);
  const empty = await getJson(`/rooms/nobody-${sfx}/messages`);
  assert.equal(empty.status, 200);
  assert.deepEqual(empty.body, []);
});

// ---------- 2.1 rooms ----------
let alice, bob, carol;
await check('2.1 alice+bob join room-a, carol joins room-b (acks ok, history[], recovered:false, isAdmin:false)', async () => {
  [alice, bob, carol] = await Promise.all([connect('alice'), connect('bob'), connect('carol')]);
  const a = await join(alice, roomA, U('alice'));
  const b = await join(bob, roomA, U('bob'));
  const c = await join(carol, roomB, U('carol'));
  for (const [ack, room, user] of [[a, roomA, U('alice')], [b, roomA, U('bob')], [c, roomB, U('carol')]]) {
    assert.equal(ack.ok, true);
    assert.equal(ack.room, room);
    assert.equal(ack.username, user);
    assert.equal(ack.isAdmin, false);
    assert.equal(ack.muted, false);
    assert.equal(ack.recovered, false);
    assert.deepEqual(ack.history, []);
  }
});

await check('2.1 invalid join (bad username / bad room) -> INVALID; sendMessage before join -> NOT_JOINED', async () => {
  const x = await connect('anon');
  assert.equal((await emit(x, 'join', { room: roomA, username: 'x' })).error, 'INVALID');
  assert.equal((await emit(x, 'join', { room: 'Bad Room', username: U('xx') })).error, 'INVALID');
  // 'system' (any case) is reserved for the server's kick/mute/unban notices
  for (const name of ['system', 'System', 'SYSTEM']) {
    const reserved = await emit(x, 'join', { room: roomA, username: name });
    assert.equal(reserved.ok, false);
    assert.equal(reserved.error, 'INVALID');
    assert.match(reserved.message, /reserved/i);
  }
  assert.equal((await emit(x, 'sendMessage', { text: 'hi' })).error, 'NOT_JOINED');
  x.socket.close();
});

await check('2.1 alice message reaches bob (and alice), NOT carol in another room', async () => {
  const mb = mark(bob), mc = mark(carol), ma = mark(alice);
  const msg = await say(alice, 'hello room-a');
  assert.equal(msg.type, 'user');
  assert.equal(msg.room, roomA);
  assert.equal(msg.username, U('alice'));
  assert.equal(typeof msg.id, 'number');
  assert.ok(!Number.isNaN(Date.parse(msg.createdAt)));
  const got = await waitFor(bob, 'message', (m) => m.text === 'hello room-a', { from: mb });
  assert.deepEqual(got, msg);
  await waitFor(alice, 'message', (m) => m.id === msg.id, { from: ma });
  await expectNone(carol, 'message', () => true, mc, 300);
});

await check('2.1 switching rooms leaves the old room (bob -> room-c stops receiving room-a; /rooms online counts)', async () => {
  const ack = await join(bob, roomC, U('bob'));
  assert.equal(ack.ok, true);
  const mb = mark(bob);
  await say(alice, 'bob should not see this');
  await expectNone(bob, 'message', () => true, mb, 300);
  const rooms = (await getJson('/rooms')).body;
  assert.equal(rooms.find((r) => r.name === roomA).online, 1);
  assert.equal(rooms.find((r) => r.name === roomC).online, 1);
  // a message in room-c reaches bob, not alice
  const ma = mark(alice), mb2 = mark(bob);
  const carol2 = await connect('carol2');
  await join(carol2, roomC, U('carol2'));
  const m = await say(carol2, 'in room-c');
  await waitFor(bob, 'message', (x) => x.id === m.id, { from: mb2 });
  await expectNone(alice, 'message', () => true, ma, 250);
  const back = await join(bob, roomA, U('bob'));
  assert.equal(back.ok, true);
});

// ---------- 2.2 typing ----------
await check('2.2 alice typing:true -> bob gets it; carol (other room) and alice herself do not', async () => {
  const mb = mark(bob), mc = mark(carol), ma = mark(alice);
  alice.socket.emit('typing', { isTyping: true });
  const t = await waitFor(bob, 'typing', () => true, { from: mb });
  assert.deepEqual(t, { room: roomA, username: U('alice'), isTyping: true });
  await expectNone(carol, 'typing', () => true, mc, 300);
  assert.equal(matching(alice, 'typing', (x) => x.isTyping === true, ma).length, 0, 'alice received her own typing');
});

await check('2.2 alice sends a message -> bob receives isTyping:false', async () => {
  const mb = mark(bob);
  await say(alice, 'done typing');
  const t = await waitFor(bob, 'typing', (x) => x.isTyping === false && x.username === U('alice'), { from: mb });
  assert.equal(t.room, roomA);
});

// ---------- 2.3 state recovery ----------
await check('2.3 bob disconnects, alice sends 3, bob rejoins with lastMessageId -> exactly those 3, in order, recovered:true', async () => {
  const mb = mark(bob);
  const live = await say(alice, 'live before disconnect');
  await waitFor(bob, 'message', (m) => m.id === live.id, { from: mb });
  const lastMessageId = live.id;
  bob.socket.close();
  await sleep(250);

  const missed = [];
  for (const text of ['missed 1', 'missed 2', 'missed 3']) missed.push(await say(alice, text));

  const bob2 = await connect('bob2');
  const ack = await join(bob2, roomA, U('bob'), { lastMessageId });
  assert.equal(ack.ok, true);
  assert.equal(ack.recovered, true);
  assert.deepEqual(ack.history.map((m) => m.id), missed.map((m) => m.id));
  assert.deepEqual(ack.history.map((m) => m.text), ['missed 1', 'missed 2', 'missed 3']);
  assert.ok(ack.history.every((m) => m.id > lastMessageId), 'history contains an older message (duplicate)');
  bob = bob2;

  // caught up already -> empty; no cursor -> last 50 with recovered:false and includes older messages
  const x = await connect('bob3');
  const upToDate = await join(x, roomA, U('bob3'), { lastMessageId: missed[2].id });
  assert.equal(upToDate.recovered, true);
  assert.deepEqual(upToDate.history, []);
  const fresh = await join(x, roomA, U('bob3'));
  assert.equal(fresh.recovered, false);
  assert.ok(fresh.history.length >= 6);
  assert.deepEqual(fresh.history.map((m) => m.id), fresh.history.map((m) => m.id).sort((p, q) => p - q));
  x.socket.close();
});

// ---------- 2.4 rate limiting ----------
await check('2.4 five back-to-back messages -> exactly 2 ok, 3 RATE_LIMITED with retryAfterMs; rejected not stored', async () => {
  const dave = await connect('dave');
  await join(dave, roomR, U('dave'));
  const acks = await Promise.all([1, 2, 3, 4, 5].map((n) => emit(dave, 'sendMessage', { text: `rl-${n}` })));
  const ok = acks.filter((a) => a.ok);
  const limited = acks.filter((a) => !a.ok);
  assert.equal(ok.length, 2, JSON.stringify(acks));
  assert.equal(limited.length, 3);
  for (const a of limited) {
    assert.equal(a.error, 'RATE_LIMITED');
    assert.equal(typeof a.retryAfterMs, 'number');
    assert.ok(a.retryAfterMs > 0 && a.retryAfterMs <= 1000, `retryAfterMs=${a.retryAfterMs}`);
  }
  for (const a of ok) sent.push({ room: roomR, id: a.message.id, username: U('dave'), text: a.message.text });

  await sleep(1100);
  const later = await emit(dave, 'sendMessage', { text: 'rl-after-window' });
  assert.equal(later.ok, true, JSON.stringify(later));
  sent.push({ room: roomR, id: later.message.id, username: U('dave'), text: 'rl-after-window' });

  const stored = (await history(roomR)).map((m) => m.text);
  const accepted = acks.map((a, i) => (a.ok ? `rl-${i + 1}` : null)).filter(Boolean);
  assert.deepEqual(stored, [...accepted, 'rl-after-window']);
  for (const a of limited) assert.ok(!stored.includes(a.message ?? ''));
});

await check('2.4 limit is per user: a different user can send while dave is limited', async () => {
  const dave = clients.find((c) => c.label === 'dave');
  const eve = await connect('eve');
  await join(eve, roomR, U('eve'));
  await Promise.all([1, 2, 3].map((n) => emit(dave, 'sendMessage', { text: `burst-${n}` })));
  const ack = await emit(eve, 'sendMessage', { text: 'eve is fine' });
  assert.equal(ack.ok, true);
  sent.push({ room: roomR, id: ack.message.id, username: U('eve'), text: 'eve is fine' });
});

// ---------- 2.5 presence ----------
await check('2.5 presence: third client sees alice-like user online on join, offline after her only socket closes', async () => {
  const observer = await connect('observer'); // connected, never joined: presence goes to ALL sockets
  const m0 = mark(observer);
  const frank1 = await connect('frank1');
  await join(frank1, roomP, U('frank'));
  const online = await waitFor(observer, 'presence', (p) => userOf(p, U('frank'))?.status === 'online', { from: m0 });
  const entry = userOf(online, U('frank'));
  assert.equal(entry.room, roomP);
  assert.equal(entry.isAdmin, false);
  assert.deepEqual(entry.mutedIn, []);
  assert.ok(!Number.isNaN(Date.parse(entry.lastSeen)));
  assert.equal(typeof online.online, 'number');
  assert.ok(!Number.isNaN(Date.parse(online.at)));
  // sorted: online first
  const statuses = online.users.map((u) => u.status);
  assert.deepEqual(statuses, [...statuses].sort((a, b) => (a === b ? 0 : a === 'online' ? -1 : 1)));
  // carol (joined in another room) also got it
  await waitFor(carol, 'presence', (p) => userOf(p, U('frank'))?.status === 'online', { from: 0 });

  const m1 = mark(observer);
  frank1.socket.close();
  const off = await waitFor(observer, 'presence', (p) => userOf(p, U('frank'))?.status === 'offline', { from: m1 });
  assert.equal(userOf(off, U('frank')).room, null);
});

await check('2.5 presence: with two sockets for one username, closing one keeps the user online', async () => {
  const observer = clients.find((c) => c.label === 'observer');
  const g1 = await connect('gina1');
  const g2 = await connect('gina2');
  await join(g1, roomP, U('gina'));
  await join(g2, roomP, U('gina'));
  const m0 = mark(observer);
  g1.socket.close();
  const p = await waitFor(observer, 'presence', () => true, { from: m0 });
  assert.equal(userOf(p, U('gina')).status, 'online', 'gina went offline while a tab is still open');
  await sleep(250);
  const last = matching(observer, 'presence', () => true, m0).at(-1).data;
  assert.equal(userOf(last, U('gina')).status, 'online');
  const m1 = mark(observer);
  g2.socket.close();
  await waitFor(observer, 'presence', (q) => userOf(q, U('gina'))?.status === 'offline', { from: m1 });
});

// ---------- 2.7 admin ----------
let root, malSock, bobM, aliceM, observerM;
await check('2.7 join with adminKey -> isAdmin:true; wrong key -> isAdmin:false (not an error)', async () => {
  root = await connect('root');
  const ack = await join(root, roomM, U('root'), { adminKey: ADMIN_KEY });
  assert.equal(ack.ok, true);
  assert.equal(ack.isAdmin, true);
  const imposter = await connect('imposter');
  const bad = await join(imposter, roomM, U('imposter'), { adminKey: 'wrong-key' });
  assert.equal(bad.ok, true);
  assert.equal(bad.isAdmin, false);
  imposter.socket.close();
  [aliceM, bobM, malSock, observerM] = await Promise.all([connect('aliceM'), connect('bobM'), connect('mal'), connect('observerM')]);
  assert.equal((await join(aliceM, roomM, U('alice'))).ok, true);
  assert.equal((await join(bobM, roomM, U('bob'))).ok, true);
  assert.equal((await join(malSock, roomM, U('mal'))).ok, true);
  const ghost = await connect('ghost');
  assert.equal((await join(ghost, roomM, U('ghost'))).ok, true); // never sends a user message
});

await check('2.7 non-admin kick/mute/unban -> FORBIDDEN', async () => {
  assert.equal((await emit(aliceM, 'kick', { username: U('bob') })).error, 'FORBIDDEN');
  assert.equal((await emit(aliceM, 'mute', { username: U('bob'), muted: true })).error, 'FORBIDDEN');
  assert.equal((await emit(aliceM, 'unban', { username: U('bob') })).error, 'FORBIDDEN');
});

await check('2.7 admin cannot kick/mute self; unknown user -> NOT_FOUND; mute with non-boolean -> INVALID', async () => {
  assert.equal((await emit(root, 'kick', { username: U('root') })).error, 'FORBIDDEN');
  assert.equal((await emit(root, 'mute', { username: U('root'), muted: true })).error, 'FORBIDDEN');
  assert.equal((await emit(root, 'kick', { username: U('nobody') })).error, 'NOT_FOUND');
  assert.equal((await emit(root, 'mute', { username: U('bob'), muted: 'yes' })).error, 'INVALID');
});

await check('2.7 admin mutes bob -> bob sendMessage MUTED; room gets `muted` event + system message; presence mutedIn', async () => {
  const ma = mark(aliceM), mo = mark(observerM);
  const ack = await emit(root, 'mute', { username: U('bob'), muted: true });
  assert.equal(ack.ok, true, JSON.stringify(ack));
  const ev = await waitFor(aliceM, 'muted', () => true, { from: ma });
  assert.deepEqual(ev, { room: roomM, username: U('bob'), muted: true, by: U('root') });
  const sys = await waitFor(aliceM, 'message', (m) => m.type === 'system', { from: ma });
  assert.equal(sys.text, `${U('bob')} was muted by ${U('root')}`);
  assert.equal(sys.room, roomM);
  assert.equal(typeof sys.id, 'number');
  const pres = await waitFor(observerM, 'presence', (p) => userOf(p, U('bob'))?.mutedIn.includes(roomM), { from: mo });
  assert.ok(pres);
  const rejected = await emit(bobM, 'sendMessage', { text: 'can you hear me' });
  assert.equal(rejected.ok, false);
  assert.equal(rejected.error, 'MUTED');
  const stored = await history(roomM);
  assert.ok(stored.some((m) => m.type === 'system' && m.id === sys.id), 'system message not persisted');
  assert.ok(!stored.some((m) => m.text === 'can you hear me'), 'muted message was stored');
});

await check('2.7 admin unmutes bob -> room gets muted:false + system message; bob can send again', async () => {
  const ma = mark(aliceM);
  assert.equal((await emit(root, 'mute', { username: U('bob'), muted: false })).ok, true);
  const ev = await waitFor(aliceM, 'muted', (m) => m.muted === false, { from: ma });
  assert.equal(ev.username, U('bob'));
  await waitFor(aliceM, 'message', (m) => m.type === 'system' && m.text === `${U('bob')} was unmuted by ${U('root')}`, { from: ma });
  const msg = await say(bobM, 'thanks for unmuting');
  assert.equal(msg.username, U('bob'));
});

await check('2.7 mute mal and ghost-ban setup, then kick bob -> kicked event, system msg, presence update, re-join BANNED', async () => {
  assert.equal((await emit(root, 'mute', { username: U('mal'), muted: true })).ok, true); // stays muted across restart
  const ghost = clients.find((c) => c.label === 'ghost');
  assert.equal((await emit(root, 'kick', { username: U('ghost') })).ok, true); // never chatted; ban must survive restart
  ghost.socket.close();

  const mb = mark(bobM), ma = mark(aliceM), mo = mark(observerM);
  const ack = await emit(root, 'kick', { username: U('bob') });
  assert.equal(ack.ok, true, JSON.stringify(ack));
  const kicked = await waitFor(bobM, 'kicked', () => true, { from: mb });
  assert.deepEqual(kicked, { room: roomM, by: U('root') });
  await waitFor(aliceM, 'message', (m) => m.type === 'system' && m.text === `${U('bob')} was kicked by ${U('root')}`, { from: ma });
  const pres = await waitFor(observerM, 'presence', (p) => userOf(p, U('bob')) && userOf(p, U('bob')).room !== roomM, { from: mo });
  assert.notEqual(userOf(pres, U('bob')).room, roomM); // bob may still have another tab open in another room
  assert.deepEqual(userOf(pres, U('bob')).bannedIn, [roomM], 'presence must list the room bob is banned in');
  // kicked socket no longer receives room traffic
  const mb2 = mark(bobM);
  await say(aliceM, 'bob is gone');
  await expectNone(bobM, 'message', () => true, mb2, 250);
  assert.equal((await emit(bobM, 'sendMessage', { text: 'still here?' })).error, 'NOT_JOINED');
  const rejoin = await join(bobM, roomM, U('bob'));
  assert.equal(rejoin.ok, false);
  assert.equal(rejoin.error, 'BANNED');
  // another room is still fine
  const other = await connect('bobOther');
  assert.equal((await join(other, roomA, U('bob'))).ok, true);
  other.socket.close();
});

// ---------- 2.6 persistence across restart (+ bans/mutes survive) ----------
const before = {};
if (RESTART_CMD) {
  await check('2.6 messages are in MongoDB: REST history snapshot taken before restart', async () => {
    for (const room of allRooms) before[room] = await history(room);
    for (const s of sent) assert.ok(before[s.room].some((m) => m.id === s.id && m.text === s.text), `lost ${s.text}`);
    assert.ok(sent.length >= 10);
  });
  await closeAll();
  await check('2.6 restart service (kill + start, same env) and /health is back', async () => {
    execSync(RESTART_CMD, { stdio: 'inherit', timeout: 60000 });
    for (let i = 0; i < 40; i++) {
      try {
        if ((await fetch(`${BASE}/health`)).status === 200) return;
      } catch {
        // not up yet
      }
      await sleep(250);
    }
    throw new Error('service did not come back');
  });
  await check('2.6 after restart: REST history identical to before for every test room', async () => {
    for (const room of allRooms) assert.deepEqual(await history(room), before[room], `room ${room} differs`);
  });
  await check('2.6 after restart: GET /rooms/:room/messages?after=<id> returns only newer ones, ascending', async () => {
    const msgs = before[roomA];
    const pivot = msgs[2].id;
    const after = await history(roomA, `&after=${pivot}`);
    assert.deepEqual(after.map((m) => m.id), msgs.filter((m) => m.id > pivot).map((m) => m.id));
    assert.deepEqual(await history(roomA, `&after=${msgs.at(-1).id}`), []);
  });
  await check('2.6 after restart: a fresh join returns history containing the earlier messages', async () => {
    const z = await connect('zed');
    const ack = await join(z, roomA, U('zed'));
    assert.equal(ack.ok, true);
    const texts = ack.history.map((m) => m.text);
    for (const t of ['hello room-a', 'missed 1', 'missed 2', 'missed 3']) assert.ok(texts.includes(t), `missing "${t}"`);
    const rec = await join(z, roomA, U('zed'), { lastMessageId: before[roomA][1].id });
    assert.deepEqual(rec.history.map((m) => m.id), before[roomA].filter((m) => m.id > before[roomA][1].id).map((m) => m.id));
    z.socket.close();
  });
  await check('2.6 after restart: new message ids continue above the old maximum (counter persisted)', async () => {
    const maxBefore = Math.max(...allRooms.flatMap((r) => before[r].map((m) => m.id)));
    const z = await connect('zed2');
    await join(z, roomA, U('zed'));
    const msg = await say(z, 'post-restart');
    assert.ok(msg.id > maxBefore, `${msg.id} <= ${maxBefore}`);
    z.socket.close();
  });
  await check('2.7 after restart: bans and mutes survived (bob BANNED; mal muted; ghost BANNED)', async () => {
    const b = await connect('bobR');
    assert.equal((await join(b, roomM, U('bob'))).error, 'BANNED');
    const gh = await connect('ghostR');
    assert.equal((await join(gh, roomM, U('ghost'))).error, 'BANNED');
    const m = await connect('malR');
    const ack = await join(m, roomM, U('mal'));
    assert.equal(ack.ok, true);
    assert.equal(ack.muted, true);
    assert.equal((await emit(m, 'sendMessage', { text: 'muted after restart?' })).error, 'MUTED');
  });
} else {
  console.log('SKIP  2.6 restart checks (set CHAT_RESTART_CMD to enable)');
  await closeAll();
}

// ---------- 2.7 unban / unmute (works after restart too) ----------
await check('2.7 admin unbans bob (and never-chatted ghost) -> they can rejoin; unmute mal works', async () => {
  const adminAgain = await connect('rootAgain');
  assert.equal((await join(adminAgain, roomM, U('root'), { adminKey: ADMIN_KEY })).isAdmin, true);
  const mal = await connect('malAgain');
  assert.equal((await join(mal, roomM, U('mal'))).ok, true);
  const watcher = await connect('watcher');
  await join(watcher, roomM, U('watch'));
  const mw = mark(watcher);

  assert.equal((await emit(adminAgain, 'unban', { username: U('nobodyhere') })).error, 'NOT_FOUND');
  const unbanBob = await emit(adminAgain, 'unban', { username: U('bob') });
  assert.equal(unbanBob.ok, true, `unban bob: ${JSON.stringify(unbanBob)}`);
  await waitFor(watcher, 'message', (m) => m.type === 'system' && m.text === `${U('bob')} was unbanned by ${U('root')}`, { from: mw });
  const afterUnban = await waitFor(watcher, 'presence', (p) => userOf(p, U('bob')) && userOf(p, U('bob')).bannedIn.length === 0, { from: mw });
  assert.deepEqual(userOf(afterUnban, U('bob')).bannedIn, [], 'unban must broadcast presence with bannedIn cleared');
  const unbanGhost = await emit(adminAgain, 'unban', { username: U('ghost') });
  assert.equal(unbanGhost.ok, true, `unban of a user who never sent a message (after restart): ${JSON.stringify(unbanGhost)}`);
  assert.equal((await emit(adminAgain, 'mute', { username: U('mal'), muted: false })).ok, true);
  assert.equal((await emit(mal, 'sendMessage', { text: 'unmuted now' })).ok, true);

  const b = await connect('bobBack');
  assert.equal((await join(b, roomM, U('bob'))).ok, true);
  const g = await connect('ghostBack');
  assert.equal((await join(g, roomM, U('ghost'))).ok, true);
});

// ---------- Part 2: SSE ----------
await closeAll();
await check('SSE: GET /stats/stream without / with wrong key -> 401; GET /stats without key -> 401', async () => {
  const none = await fetch(`${BASE}/stats/stream`);
  assert.equal(none.status, 401);
  const wrong = await fetch(`${BASE}/stats/stream?key=nope`);
  assert.equal(wrong.status, 401);
  assert.equal((await fetch(`${BASE}/stats`)).status, 401);
  assert.equal((await fetch(`${BASE}/stats?key=${ADMIN_KEY}`)).status, 200);
});

let sse;
await check('SSE: stream with key is text/event-stream; first event < 1.5 s; events keep arriving ~1/s while idle', async () => {
  sse = openSse(ADMIN_KEY);
  const head = await sse.ready;
  assert.equal(head.status, 200);
  assert.match(head.contentType ?? '', /text\/event-stream/);
  await waitStats(sse, () => true, 1500);
  const firstAfter = sse.events[0].t - sse.startedAt;
  assert.ok(firstAfter < 1500, `first event after ${firstAfter} ms`);
  const idleFrom = Date.now();
  await sleep(3300);
  const idle = sse.events.filter((e) => e.t >= idleFrom);
  assert.ok(idle.length >= 3, `only ${idle.length} events in 3.3 s idle`);
  for (let i = 1; i < idle.length; i++) {
    const gap = idle[i].t - idle[i - 1].t;
    assert.ok(gap < 1500, `gap of ${gap} ms between SSE events`);
  }
  const snap = sse.events.at(-1).data;
  for (const key of ['at', 'messagesPerMinute', 'largestRoom', 'mostActiveUser', 'connectedUsers', 'connectedSockets', 'totalMessages', 'rooms']) {
    assert.ok(key in snap, `snapshot lacks ${key}`);
  }
});

await check('SSE: REST, Socket.IO and SSE are all served on the same port', async () => {
  const url = new URL(BASE);
  const poll = await fetch(`${BASE}/socket.io/?EIO=4&transport=polling`);
  assert.equal(poll.status, 200);
  assert.match(await poll.text(), /sid/);
  assert.equal((await fetch(`${BASE}/health`)).status, 200);
  assert.equal(new URL(sse ? `${BASE}/stats/stream` : BASE).port, url.port);
});

await check('SSE: stats reflect reality (messagesPerMinute, connectedUsers, largestRoom, mostActiveUser)', async () => {
  const s1 = await Promise.all(['s1a', 's1b', 's1c'].map((n) => connect(n)));
  const s2 = await connect('s2a');
  await join(s1[0], roomS1, U('s1a'));
  await join(s1[1], roomS1, U('s1b'));
  await join(s1[2], roomS1, U('s1c'));
  await join(s2, roomS2, U('s2a'));

  const t0 = Date.now();
  const lastTotal = sse.events.at(-1).data.totalMessages;
  const m = await say(s1[0], 'stats-1'); // first message: SSE must push a snapshot right away, not wait for the timer
  const pushed = await waitStats(sse, (s) => s.totalMessages > lastTotal && sse.events.length > 0, 1200);
  assert.ok(pushed.t - t0 < 800, `snapshot after a message took ${pushed.t - t0} ms`);
  assert.ok(m.id > 0);
  for (const text of ['stats-2', 'stats-3', 'stats-4']) await say(s1[0], text); // s1a = most active
  await say(s1[1], 'stats-b1');
  await say(s2, 'stats-s2-1');

  // ground truth from REST over every room this run touched
  const all = (await Promise.all(allRooms.map((r) => history(r)))).flat();
  const now = Date.now();
  const user = all.filter((x) => x.type === 'user');
  const perMinute = user.filter((x) => Date.parse(x.createdAt) > now - 60_000).length;
  const perUser = new Map();
  for (const x of user.filter((y) => Date.parse(y.createdAt) > now - 600_000)) perUser.set(x.username, (perUser.get(x.username) ?? 0) + 1);
  const top = [...perUser].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  const perRoomMinute = (room) => user.filter((x) => x.room === room && Date.parse(x.createdAt) > now - 60_000).length;

  await sleep(1200); // let a fresh snapshot arrive
  const snap = sse.events.at(-1).data;
  const exact = cleanInstance;
  const eq = (actual, expected, what) =>
    exact ? assert.equal(actual, expected, what) : assert.ok(actual >= expected, `${what}: ${actual} < ${expected}`);

  // the 60 s window may have dropped a message between our REST read and the snapshot; allow 0..2 of slack
  assert.ok(Math.abs(snap.messagesPerMinute - perMinute) <= (exact ? 2 : 1000) && snap.messagesPerMinute >= (exact ? 0 : perMinute), `messagesPerMinute ${snap.messagesPerMinute} vs REST ${perMinute}`);
  eq(snap.connectedUsers, 4, 'connectedUsers');
  eq(snap.connectedSockets, 4, 'connectedSockets');
  assert.ok(snap.totalMessages >= all.length, `totalMessages ${snap.totalMessages} < ${all.length}`);
  assert.ok(snap.largestRoom, 'largestRoom is null');
  if (exact) {
    assert.deepEqual(snap.largestRoom, { name: roomS1, online: 3 });
    assert.deepEqual(snap.mostActiveUser, { username: top[0], messages: top[1] });
  } else {
    assert.ok(snap.mostActiveUser);
  }
  const r1 = snap.rooms.find((r) => r.name === roomS1);
  const r2 = snap.rooms.find((r) => r.name === roomS2);
  assert.equal(r1.online, 3);
  assert.equal(r2.online, 1);
  assert.equal(r1.messagesLastMinute, perRoomMinute(roomS1));
  assert.equal(r2.messagesLastMinute, perRoomMinute(roomS2));
  assert.equal(r1.messagesLastMinute, 5); // stats-1..4 + stats-b1

  // user count drops when sockets leave
  const before = snap.connectedUsers;
  s1[2].socket.close();
  await waitStats(sse, (s) => s.connectedUsers === before - 1, 2500);
  const after = sse.events.at(-1).data;
  assert.equal(after.rooms.find((r) => r.name === roomS1).online, 2);
});

await check('SSE: /stats REST snapshot is consistent with the stream (same keys)', async () => {
  const { status, body } = await getJson(`/stats?key=${ADMIN_KEY}`);
  assert.equal(status, 200);
  assert.deepEqual(Object.keys(body).sort(), Object.keys(sse.events.at(-1).data).sort());
});

sse?.close();
await closeAll();

// ---------- stats re-seeded after restart (only meaningful when we can restart) ----------
if (RESTART_CMD) {
  await check('Part 2: after another restart the 60 s / 10 min windows are re-seeded from MongoDB', async () => {
    const pre = (await getJson(`/stats?key=${ADMIN_KEY}`)).body;
    assert.ok(pre.messagesPerMinute >= 0);
    execSync(RESTART_CMD, { stdio: 'inherit', timeout: 60000 });
    let post;
    for (let i = 0; i < 40; i++) {
      try {
        const res = await fetch(`${BASE}/stats?key=${ADMIN_KEY}`);
        if (res.status === 200) {
          post = await res.json();
          break;
        }
      } catch {
        // not up yet
      }
      await sleep(250);
    }
    assert.ok(post, 'service did not come back');
    const all = (await Promise.all(allRooms.map((r) => history(r)))).flat();
    const now = Date.now();
    const expectedMin = all.filter((x) => x.type === 'user' && Date.parse(x.createdAt) > now - 60_000).length;
    // total user messages in the last 10 min must still produce a mostActiveUser
    assert.ok(post.mostActiveUser, 'mostActiveUser lost after restart');
    assert.ok(post.messagesPerMinute >= expectedMin - 3 && post.messagesPerMinute <= Math.max(expectedMin, pre.messagesPerMinute) + 3, `mpm ${post.messagesPerMinute} vs expected ${expectedMin}`);
    assert.equal(post.connectedUsers, 0);
    assert.ok(post.totalMessages >= all.length);
  });
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) {
  console.log(`Failed checks:\n  - ${failures.join('\n  - ')}`);
  process.exit(1);
}
process.exit(0);

// End-to-end smoke test for the course platform. Run with: node smoke-test.mjs
// (or `npm run test:smoke`).
//
// WARNING: this script writes TEMPORARY test records (one user, one course and
// one enrollment) to the REAL databases the services are connected to, and
// removes them again in a cleanup step at the end. It must be run by you,
// manually, with ALL services up: user-service, course-service,
// enrollment-service and api-gateway (and their MongoDB connections).
//
// It talks ONLY to the API gateway (GATEWAY_URL, default http://localhost:4000)
// and needs Node 20+ (global fetch, no dependencies). Exit code is 1 if any
// step fails.
const base = (process.env.GATEWAY_URL || 'http://localhost:4000').replace(/\/+$/, '');

let failures = 0;

async function call(method, path, body) {
  const response = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    // Non-JSON body: leave json as null; assertions on it will fail clearly.
  }
  return { status: response.status, body: json, text };
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function expectStatus(res, status, label) {
  assert(res.status === status, `${label}: expected HTTP ${status}, got ${res.status} ${res.text}`);
}

// Nest validation errors may carry message as a string or an array of strings.
function messageOf(res) {
  const m = res.body && res.body.message;
  return Array.isArray(m) ? m.join('; ') : String(m ?? '');
}

async function step(name, fn) {
  try {
    await fn();
    console.log(`PASS: ${name}`);
  } catch (error) {
    failures++;
    console.log(`FAIL: ${name}\n      ${error.message}`);
  }
}

function need(value, what) {
  assert(value !== undefined && value !== null, `prerequisite missing: ${what} (an earlier step failed)`);
  return value;
}

async function run() {
  const stamp = Date.now();
  const email = `smoke${stamp}@example.com`;
  const password = 'smoke-pass-123';
  let userId;
  let courseId;
  let enrollmentId;

  try {
    // 1. Health
    await step('1. GET /health -> 200', async () => {
      const res = await call('GET', '/health');
      expectStatus(res, 200, 'GET /health');
    });

    // 2. Create user
    await step('2. POST /users -> 201, has id/name/email, no password', async () => {
      const res = await call('POST', '/users', { name: 'Smoke Test User', email, password });
      expectStatus(res, 201, 'POST /users');
      const user = res.body && res.body.data;
      assert(user && Number.isInteger(user.id), 'data.id missing');
      userId = user.id;
      assert(typeof user.name === 'string' && user.name, 'data.name missing');
      assert(user.email === email, 'data.email mismatch');
      assert(!('password' in user), 'password must not be returned');
    });

    // 3. Duplicate email
    await step('3. POST /users with the same email -> 409', async () => {
      const res = await call('POST', '/users', { name: 'Smoke Test User', email, password });
      expectStatus(res, 409, 'duplicate POST /users');
    });

    // 4. Login
    await step('4a. POST /users/login (correct) -> 200, no password', async () => {
      const res = await call('POST', '/users/login', { email, password });
      expectStatus(res, 200, 'login');
      const user = res.body && res.body.data;
      assert(user && user.email === email, 'data.email mismatch');
      assert(!('password' in user), 'password must not be returned');
    });
    await step('4b. POST /users/login (wrong password) -> 401', async () => {
      const res = await call('POST', '/users/login', { email, password: 'definitely-wrong' });
      expectStatus(res, 401, 'login with wrong password');
    });
    await step('4c. POST /users/login (password {"$ne":""}) -> 400', async () => {
      const res = await call('POST', '/users/login', { email, password: { $ne: '' } });
      expectStatus(res, 400, 'login with operator-object password');
    });

    // 5. Courses
    await step('5a. POST /courses -> 201', async () => {
      const res = await call('POST', '/courses', { name: `Smoke Course ${stamp}`, price: 100 });
      expectStatus(res, 201, 'POST /courses');
      const course = res.body && res.body.data;
      assert(course && Number.isInteger(course.id), 'data.id missing');
      courseId = course.id;
    });
    await step('5b. GET /courses/:id -> 200', async () => {
      const res = await call('GET', `/courses/${need(courseId, 'courseId')}`);
      expectStatus(res, 200, 'GET /courses/:id');
      assert(res.body.data.id === courseId, 'wrong course returned');
    });
    await step('5c. PATCH /courses/:id price -> 200 with new price', async () => {
      const res = await call('PATCH', `/courses/${need(courseId, 'courseId')}`, { price: 250 });
      expectStatus(res, 200, 'PATCH /courses/:id');
      assert(res.body.data.price === 250, `expected price 250, got ${res.body.data.price}`);
    });
    await step('5d. GET /courses/999999 -> 404', async () => {
      const res = await call('GET', '/courses/999999');
      expectStatus(res, 404, 'GET /courses/999999');
    });

    // 6. Enrollments
    await step('6a. POST /enrollments -> 201 with courseName and price', async () => {
      const res = await call('POST', '/enrollments', {
        userId: need(userId, 'userId'),
        courseId: need(courseId, 'courseId'),
      });
      expectStatus(res, 201, 'POST /enrollments');
      const enrollment = res.body && res.body.data;
      assert(enrollment && Number.isInteger(enrollment.id), 'data.id missing');
      enrollmentId = enrollment.id;
      assert(enrollment.userId === userId && enrollment.courseId === courseId, 'userId/courseId mismatch');
      assert(typeof enrollment.courseName === 'string' && enrollment.courseName, 'courseName missing');
      assert(enrollment.price === 250, `expected price 250, got ${enrollment.price}`);
    });
    await step('6b. POST /enrollments (repeat) -> 409', async () => {
      const res = await call('POST', '/enrollments', {
        userId: need(userId, 'userId'),
        courseId: need(courseId, 'courseId'),
      });
      expectStatus(res, 409, 'duplicate POST /enrollments');
    });
    await step('6c. POST /enrollments userId 999999 -> 400 "User does not exist"', async () => {
      const res = await call('POST', '/enrollments', { userId: 999999, courseId: need(courseId, 'courseId') });
      expectStatus(res, 400, 'unknown user');
      assert(messageOf(res).includes('User does not exist'), `unexpected message: ${messageOf(res)}`);
    });
    await step('6d. POST /enrollments courseId 999999 -> 400 "Course does not exist"', async () => {
      const res = await call('POST', '/enrollments', { userId: need(userId, 'userId'), courseId: 999999 });
      expectStatus(res, 400, 'unknown course');
      assert(messageOf(res).includes('Course does not exist'), `unexpected message: ${messageOf(res)}`);
    });
    await step('6e. POST /enrollments userId "abc" -> 400', async () => {
      const res = await call('POST', '/enrollments', { userId: 'abc', courseId: need(courseId, 'courseId') });
      expectStatus(res, 400, 'non-numeric userId');
    });
  } finally {
    // 7. Cleanup: enrollment first, then course and user. Errors are reported, not fatal.
    console.log('\nCleanup:');
    const cleanup = [
      ['enrollment', enrollmentId, '/enrollments'],
      ['course', courseId, '/courses'],
      ['user', userId, '/users'],
    ];
    for (const [label, id, path] of cleanup) {
      if (id === undefined) {
        console.log(`  skip: no ${label} was created`);
        continue;
      }
      try {
        const res = await call('DELETE', `${path}/${id}`);
        if (res.status === 200) console.log(`  deleted ${label} ${id}`);
        else console.log(`  WARNING: could not delete ${label} ${id}: HTTP ${res.status} ${res.text}`);
      } catch (error) {
        console.log(`  WARNING: could not delete ${label} ${id}: ${error.message}`);
      }
    }
  }
}

try {
  await run();
} catch (error) {
  failures++;
  console.error(`\nSmoke test aborted: ${error.message}`);
  console.error('Make sure all four services are running (gateway :4000, users :3000, courses :3001, enrollments :3003).');
}

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log('\nAll checks passed.');

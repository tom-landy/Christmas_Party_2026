'use strict';
// Starts the server on a spare port and checks pages, auth, curveball routing and leaks.
// Run with: npm test
const { spawn } = require('child_process');
const path = require('path');
const assert = require('assert');

const PORT = 3900 + Math.floor(Math.random() * 500);
const BASE = `http://localhost:${PORT}`;
const PASSWORD = 'test-password';

// Phrases that only appear in teacher notes or unreleased curveballs.
const TEACHER_ONLY = ['What strong teams spot', 'Against £5,400, 10% contingency', 'Option C (no staff contributions)', 'P11D'];
const CURVEBALL_TEXT = {
  wedding: 'A 60-room wedding has just been booked',
  coach: "The coach firm can't return after 11.30pm",
  caterer: 'The caterer has raised food prices by £2',
};
const PUBLIC_PAGES = ['/', '/client', '/previous', '/suppliers', '/tlevel', '/unit3', '/teacher'];

const server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
  env: { ...process.env, PORT: String(PORT), TEACHER_PASSWORD: PASSWORD },
  stdio: 'inherit',
});

async function waitForServer() {
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(BASE + '/healthz')).ok) return;
    } catch (e) {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('Server did not start');
}

async function text(p, opts) {
  const r = await fetch(BASE + p, opts);
  return { status: r.status, body: await r.text(), headers: r.headers };
}

async function publicLeakCheck(label) {
  for (const p of PUBLIC_PAGES.concat(['/api/curveballs', '/api/timer', '/api/curveballs?audience=tlevel', '/api/curveballs?audience=unit3'])) {
    const { body } = await text(p);
    for (const phrase of TEACHER_ONLY) {
      assert(!body.includes(phrase), `${label}: ${p} leaks teacher text "${phrase}"`);
    }
  }
}

async function curveballsFor(audience) {
  const r = await fetch(`${BASE}/api/curveballs?audience=${audience}`);
  return (await r.json()).map((c) => c.id).sort();
}

async function run() {
  await waitForServer();

  for (const p of PUBLIC_PAGES) {
    const { status } = await text(p);
    assert.strictEqual(status, 200, `${p} should load`);
  }
  for (const p of ['/content/content.json', '/content/teacher.md', '/server.js', '/package.json']) {
    assert.strictEqual((await text(p)).status, 404, `${p} must not be served`);
  }
  console.log('ok  all pages load, source and content files are not served');

  // No em-dashes or en-dashes in any page.
  for (const p of PUBLIC_PAGES) {
    const { body } = await text(p);
    assert(!/[—–]/.test(body), `${p} contains an em-dash or en-dash`);
  }
  console.log('ok  no em-dashes or en-dashes');

  await publicLeakCheck('before login');
  assert.deepStrictEqual(await curveballsFor('tlevel'), [], 'nothing released yet');
  console.log('ok  teacher notes not on any public route');

  // Teacher API refuses without a session.
  assert.strictEqual((await text('/teacher/api/state')).status, 401);
  const forged = await fetch(BASE + '/teacher/api/release', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: 'teacher=9999999999999.deadbeef' },
    body: JSON.stringify({ id: 'wedding' }),
  });
  assert.strictEqual(forged.status, 401, 'forged cookie must be refused');
  console.log('ok  teacher API refuses unauthenticated and forged requests');

  // Wrong password.
  const bad = await text('/teacher/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'password=wrong',
    redirect: 'manual',
  });
  assert.strictEqual(bad.status, 401);
  assert(!bad.body.includes(TEACHER_ONLY[0]));

  // Right password.
  const good = await fetch(BASE + '/teacher/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'password=' + encodeURIComponent(PASSWORD),
    redirect: 'manual',
  });
  assert.strictEqual(good.status, 303);
  const cookie = good.headers.get('set-cookie').split(';')[0];
  const teacherPage = await text('/teacher', { headers: { Cookie: cookie } });
  assert(teacherPage.body.includes('What strong teams spot'), 'teacher notes visible after login');
  console.log('ok  teacher login works and shows notes');

  const post = (p, body) =>
    fetch(BASE + '/teacher/api/' + p, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify(body),
    }).then((r) => r.json());

  // Release the T Level-only curveball.
  await post('release', { id: 'coach' });
  assert.deepStrictEqual(await curveballsFor('tlevel'), ['coach']);
  assert.deepStrictEqual(await curveballsFor('unit3'), []);
  assert.deepStrictEqual(await curveballsFor('both'), []);
  console.log('ok  tlevel curveball reaches /tlevel only');

  await post('release', { id: 'caterer' });
  assert.deepStrictEqual(await curveballsFor('tlevel'), ['coach']);
  assert.deepStrictEqual(await curveballsFor('unit3'), ['caterer']);
  assert.deepStrictEqual(await curveballsFor('both'), []);
  console.log('ok  unit3 curveball reaches /unit3 only');

  await post('release', { id: 'wedding' });
  assert.deepStrictEqual(await curveballsFor('tlevel'), ['coach', 'wedding']);
  assert.deepStrictEqual(await curveballsFor('unit3'), ['caterer', 'wedding']);
  assert.deepStrictEqual(await curveballsFor('both'), ['wedding']);
  console.log('ok  both curveball reaches every student page');

  // The API returns only id, audience and text.
  const raw = await (await fetch(BASE + '/api/curveballs')).json();
  raw.forEach((c) => assert.deepStrictEqual(Object.keys(c).sort(), ['audience', 'id', 'text']));
  await publicLeakCheck('after release');

  await post('clear', {});
  assert.deepStrictEqual(await curveballsFor('tlevel'), []);
  const afterClear = await text('/api/curveballs');
  for (const t of Object.values(CURVEBALL_TEXT)) assert(!afterClear.body.includes(t));
  console.log('ok  clear removes all curveballs');

  // Curveball text is not in server-rendered student pages (only arrives via the API).
  await post('release', { id: 'coach' });
  for (const p of ['/client', '/unit3', '/tlevel']) {
    const { body } = await text(p);
    assert(!body.includes(CURVEBALL_TEXT.coach), `${p} should not contain curveball text in its HTML`);
  }
  await post('clear', {});

  // Timer.
  assert.deepStrictEqual(await (await fetch(BASE + '/api/timer')).json(), { visible: false });
  let s = await post('timer', { action: 'start' });
  assert.strictEqual(s.timer.running, true);
  s = await post('timer', { visible: true });
  let t = await (await fetch(BASE + '/api/timer')).json();
  assert(t.visible && t.running && t.remainingMs <= 3600000 && t.remainingMs > 3590000);
  s = await post('timer', { action: 'pause' });
  assert.strictEqual(s.timer.running, false);
  s = await post('timer', { action: 'reset' });
  assert.strictEqual(s.timer.remainingMs, 3600000);
  await post('timer', { visible: false });
  assert.deepStrictEqual(await (await fetch(BASE + '/api/timer')).json(), { visible: false });
  console.log('ok  timer start, pause, reset and student visibility');

  console.log('\nAll checks passed.');
}

run()
  .then(() => {
    server.kill();
    process.exit(0);
  })
  .catch((e) => {
    console.error('FAIL', e.message);
    server.kill();
    process.exit(1);
  });

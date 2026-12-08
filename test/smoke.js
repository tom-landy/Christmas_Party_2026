'use strict';
// Starts the server on a spare port and checks pages, curveball routing and leaks.
// Run with: npm test
const { spawn } = require('child_process');
const path = require('path');
const assert = require('assert');

const PORT = 3900 + Math.floor(Math.random() * 500);
const BASE = `http://localhost:${PORT}`;

// Phrases that only appear in teacher notes or unreleased curveballs.
const TEACHER_ONLY = ['What strong teams spot', 'Against £5,400, 10% contingency', 'Option C (no staff contributions)', 'P11D'];
const CURVEBALL_TEXT = {
  wedding: 'A 60-room wedding has just been booked',
  coach: "The coach firm can't return after 11.30pm",
  caterer: 'The caterer has raised food prices by £2',
};
const STUDENT_PAGES = ['/', '/client', '/previous', '/suppliers', '/main', '/unit3'];
const PUBLIC_PAGES = STUDENT_PAGES.concat(['/teacher']);

const server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
  env: { ...process.env, PORT: String(PORT) },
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
  for (const p of STUDENT_PAGES.concat(['/api/curveballs', '/api/timer', '/api/curveballs?audience=main', '/api/curveballs?audience=unit3'])) {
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

  // Supplier data: unique IDs, required fields, and every category listed in content.json.
  const fs = require('fs');
  const content = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'content.json'), 'utf8'));
  const suppliers = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'suppliers.json'), 'utf8'));
  const catNames = (content.suppliers.categories || []).map((c) => c.name);
  const ids = new Set();
  for (const s of suppliers) {
    assert(!ids.has(s.id), `duplicate supplier ID ${s.id}`);
    ids.add(s.id);
    for (const f of ['id', 'category', 'supplier', 'price', 'price_type']) assert(s[f], `${s.id} is missing ${f}`);
    assert(catNames.includes(s.category), `${s.id} has category "${s.category}", which is not in content.json`);
  }
  console.log(`ok  ${suppliers.length} suppliers, unique IDs, all categories defined`);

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

  await publicLeakCheck('before release');
  assert.deepStrictEqual(await curveballsFor('main'), [], 'nothing released yet');
  console.log('ok  teacher notes not on any student page or API');

  // No student page links to the teacher page.
  for (const p of STUDENT_PAGES) {
    const { body } = await text(p);
    assert(!body.includes('href="/teacher'), `${p} should not link to /teacher`);
  }
  const old = await fetch(BASE + '/tlevel', { redirect: 'manual' });
  assert.strictEqual(old.headers.get('location'), '/main', 'old /tlevel link redirects');
  const teacherPage = await text('/teacher');
  assert(teacherPage.body.includes('What strong teams spot'), 'teacher page shows notes');
  assert(teacherPage.headers.get('x-robots-tag').includes('noindex'), 'teacher page asks search engines not to index it');
  console.log('ok  teacher page opens without a password, shows notes, is not linked or indexed');

  const post = (p, body) =>
    fetch(BASE + '/teacher/api/' + p, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => r.json());

  // Release the Main task-only curveball.
  await post('release', { id: 'coach' });
  assert.deepStrictEqual(await curveballsFor('main'), ['coach']);
  assert.deepStrictEqual(await curveballsFor('unit3'), []);
  assert.deepStrictEqual(await curveballsFor('both'), []);
  console.log('ok  main curveball reaches /main only');

  await post('release', { id: 'caterer' });
  assert.deepStrictEqual(await curveballsFor('main'), ['coach']);
  assert.deepStrictEqual(await curveballsFor('unit3'), ['caterer']);
  assert.deepStrictEqual(await curveballsFor('both'), []);
  console.log('ok  unit3 curveball reaches /unit3 only');

  await post('release', { id: 'wedding' });
  assert.deepStrictEqual(await curveballsFor('main'), ['coach', 'wedding']);
  assert.deepStrictEqual(await curveballsFor('unit3'), ['caterer', 'wedding']);
  assert.deepStrictEqual(await curveballsFor('both'), ['wedding']);
  console.log('ok  both curveball reaches every student page');

  // The API returns only id, audience and text.
  const raw = await (await fetch(BASE + '/api/curveballs')).json();
  raw.forEach((c) => assert.deepStrictEqual(Object.keys(c).sort(), ['audience', 'id', 'text']));
  await publicLeakCheck('after release');

  await post('clear', {});
  assert.deepStrictEqual(await curveballsFor('main'), []);
  const afterClear = await text('/api/curveballs');
  for (const t of Object.values(CURVEBALL_TEXT)) assert(!afterClear.body.includes(t));
  console.log('ok  clear removes all curveballs');

  // Curveball text is not in server-rendered student pages (only arrives via the API).
  await post('release', { id: 'coach' });
  for (const p of ['/client', '/unit3', '/main']) {
    const { body } = await text(p);
    assert(!body.includes(CURVEBALL_TEXT.coach), `${p} should not contain curveball text in its HTML`);
  }
  await post('clear', {});

  // Pack size: Core by default, Full shows everything, hidden items are not sent.
  const countCards = (body, cls) => (body.match(new RegExp(`<article class="card ${cls}`, 'g')) || []).length;
  const coreC = content.client.coreComments;
  const coreS = content.suppliers.core;
  const allNames = content.client.comments.map((x) => x.name);
  coreC.forEach((n) => assert(allNames.includes(n), `coreComments names "${n}", who has no comment`));
  coreS.forEach((id) => assert(ids.has(id), `suppliers.core lists ${id}, which does not exist`));
  assert.deepStrictEqual(await (await fetch(BASE + '/api/pack')).json(), { mode: 'core' });
  let client = (await text('/client')).body;
  let supp = (await text('/suppliers')).body;
  assert.strictEqual(countCards(client, 'comment'), coreC.length, 'core client pack comment count');
  assert.strictEqual(countCards(supp, 'supplier'), coreS.length, 'core supplier count');
  const hiddenName = allNames.find((n) => !coreC.includes(n));
  assert(!client.includes(hiddenName), 'comments outside the core are not sent');
  assert(!supp.includes('>' + suppliers.find((x) => !coreS.includes(x.id)).id + '<'), 'suppliers outside the core are not sent');
  assert(client.includes('data-pack="core"'));
  let st = await post('pack', { mode: 'full' });
  assert.strictEqual(st.pack, 'full');
  client = (await text('/client')).body;
  supp = (await text('/suppliers')).body;
  assert.strictEqual(countCards(client, 'comment'), allNames.length, 'full client pack comment count');
  assert.strictEqual(countCards(supp, 'supplier'), suppliers.length, 'full supplier count');
  assert(client.includes('data-pack="full"'));
  assert.strictEqual((await fetch(BASE + '/teacher/api/pack', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"mode":"x"}' })).status, 400);
  st = await post('pack', { mode: 'core' });
  assert.strictEqual(st.pack, 'core');
  console.log(`ok  pack size: core ${coreC.length} comments and ${coreS.length} suppliers, full ${allNames.length} and ${suppliers.length}`);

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

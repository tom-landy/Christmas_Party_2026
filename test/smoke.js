'use strict';
// Builds the static site into a temporary folder and checks it.
// Run with: npm test
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'crestwood-'));
execFileSync(process.execPath, [path.join(ROOT, 'build.js'), OUT], { stdio: 'inherit' });

const read = (rel) => fs.readFileSync(path.join(OUT, rel), 'utf8');
const content = JSON.parse(fs.readFileSync(path.join(ROOT, 'content', 'content.json'), 'utf8'));
const suppliers = JSON.parse(fs.readFileSync(path.join(ROOT, 'content', 'suppliers.json'), 'utf8'));

// Phrases that only appear in teacher notes or curveballs.
const TEACHER_ONLY = ['What strong teams spot', 'Against £1,800, 10% contingency', 'Option A still fits. B and C move further over', 'P11D']
  .concat(content.curveballs.map((c) => c.text.slice(0, 40)));
const PAGES = ['', 'client/', 'previous/', 'suppliers/', 'main/', 'unit3/'];
const STUDENT_FILES = PAGES.map((p) => p + 'index.html').concat(PAGES.map((p) => 'full/' + p + 'index.html'), ['404.html']);
const ALL_FILES = STUDENT_FILES.concat(['teacher/index.html']);
const countCards = (html, cls) => (html.match(new RegExp(`<article class="card ${cls}`, 'g')) || []).length;

try {
  // Supplier data: unique IDs, required fields, and every category listed in content.json.
  const catNames = (content.suppliers.categories || []).map((c) => c.name);
  const ids = new Set();
  for (const s of suppliers) {
    assert(!ids.has(s.id), `duplicate supplier ID ${s.id}`);
    ids.add(s.id);
    for (const f of ['id', 'category', 'supplier', 'price', 'price_type']) assert(s[f], `${s.id} is missing ${f}`);
    assert(catNames.includes(s.category), `${s.id} has category "${s.category}", which is not in content.json`);
  }
  console.log(`ok  ${suppliers.length} suppliers, unique IDs, all categories defined`);

  for (const f of ALL_FILES) assert(fs.existsSync(path.join(OUT, f)), `${f} was not built`);
  for (const f of ['css/style.css', 'js/filters.js', 'js/teacher.js', 'img/crestwood-mark.svg']) assert(fs.existsSync(path.join(OUT, f)), `${f} missing`);
  for (const f of ['content.json', 'teacher.md', 'content', 'build.js', 'package.json']) assert(!fs.existsSync(path.join(OUT, f)), `${f} must not be published`);
  console.log('ok  every page and asset built, content and source files not published');

  for (const f of ALL_FILES) assert(!/[—–]/.test(read(f)), `${f} contains an em-dash or en-dash`);
  console.log('ok  no em-dashes or en-dashes');

  for (const f of STUDENT_FILES) {
    const html = read(f);
    for (const phrase of TEACHER_ONLY) assert(!html.includes(phrase), `${f} leaks teacher text "${phrase}"`);
    assert(!html.includes('href="/teacher'), `${f} should not link to the teacher page`);
  }
  console.log('ok  teacher notes and curveballs not on any student page, no links to the teacher page');

  const teacher = read('teacher/index.html');
  assert(teacher.includes('What strong teams spot'), 'teacher page shows notes');
  assert(teacher.includes('name="robots" content="noindex'), 'teacher page asks search engines not to index it');
  content.curveballs.forEach((c) => assert(teacher.includes(`data-show="${c.id}"`), `teacher page has curveball ${c.id}`));
  console.log('ok  teacher page has notes, curveballs and projector view, and is not indexed');

  // Core and Full packs.
  const coreC = content.client.coreComments;
  const coreS = content.suppliers.core;
  const allNames = content.client.comments.map((x) => x.name);
  coreC.forEach((n) => assert(allNames.includes(n), `coreComments names "${n}", who has no comment`));
  coreS.forEach((id) => assert(ids.has(id), `suppliers.core lists ${id}, which does not exist`));
  assert.strictEqual(countCards(read('client/index.html'), 'comment'), coreC.length, 'core comment count');
  assert.strictEqual(countCards(read('suppliers/index.html'), 'supplier'), coreS.length, 'core supplier count');
  assert.strictEqual(countCards(read('full/client/index.html'), 'comment'), allNames.length, 'full comment count');
  assert.strictEqual(countCards(read('full/suppliers/index.html'), 'supplier'), suppliers.length, 'full supplier count');
  const hiddenName = allNames.find((n) => !coreC.includes(n));
  assert(!read('client/index.html').includes(hiddenName), 'comments outside the core are not in core pages');
  console.log(`ok  core pack ${coreC.length} comments and ${coreS.length} suppliers, full pack ${allNames.length} and ${suppliers.length}`);

  // Links: core pages link to core pages, full pages stay inside /full/.
  const pageLinks = (html) => (html.match(/href="\/[^"]*"/g) || []).map((h) => h.slice(6, -1)).filter((h) => !/^\/(css|js|img)\//.test(h));
  for (const p of PAGES) {
    for (const h of pageLinks(read(p + 'index.html'))) {
      assert(!h.startsWith('/full'), `${p || 'home'} links to the full pack (${h})`);
      assert(h.endsWith('/'), `${p || 'home'} has link ${h} without a trailing slash`);
      assert(fs.existsSync(path.join(OUT, h, 'index.html')), `${p || 'home'} links to ${h}, which does not exist`);
    }
    for (const h of pageLinks(read('full/' + p + 'index.html'))) {
      assert(h.startsWith('/full/'), `full/${p} links out of the full pack (${h})`);
      assert(fs.existsSync(path.join(OUT, h, 'index.html')), `full/${p} links to ${h}, which does not exist`);
    }
  }
  console.log('ok  every link goes to a page that exists, and the full pack links stay in the full pack');

  // Scoring tool: built, not linked from student pages, not indexed, and the rules behave.
  const scoringHtml = read('scoring/index.html');
  assert(scoringHtml.includes('name="robots" content="noindex'), 'scoring page is not indexed');
  for (const f of STUDENT_FILES) assert(!read(f).includes('/scoring'), `${f} links to the scoring tool`);
  for (const f of ['main/index.html', 'unit3/index.html', 'full/main/index.html', 'full/unit3/index.html']) {
    const h = read(f);
    assert(h.includes('/js/worksheet.js') && h.includes('id="plan"') && h.includes('data-check="under18"') && h.includes('data-check="wheelchair"') && h.includes('data-check="travel"'), `${f} has the Don't forget list and planning sheet`);
  }
  assert((read('unit3/index.html').match(/data-costs=/g) || []).length === 3, 'Unit 3 sheet has a costs table for each idea');
  const dashHtml = read('dashboard/index.html');
  assert(dashHtml.includes('name="robots" content="noindex'), 'dashboard is not indexed');
  assert(dashHtml.includes('/js/dashboard.js') && dashHtml.includes('id="board"'), 'dashboard page has its board and script');
  for (const f of STUDENT_FILES) assert(!read(f).includes('/dashboard'), `${f} links to the dashboard`);
  const resHtml = read('results/index.html');
  assert(resHtml.includes('id="results-data"') && resHtml.includes('/js/results.js'), 'results page has its data and script');
  const results = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'results.json'), 'utf8'));
  for (const g of results.groups) {
    const names = new Set();
    for (const tm of g.teams) {
      assert(!names.has(tm.team), `results: duplicate team ${tm.team}`);
      names.add(tm.team);
      for (const cr of g.criteria) {
        const v = tm.scores[cr.key];
        assert(Number.isInteger(v) && v >= 0 && v <= cr.max, `results: ${tm.team} ${cr.key} must be 0 to ${cr.max}`);
      }
      assert(tm.pitch == null || (Number.isInteger(tm.pitch) && tm.pitch >= 0 && tm.pitch <= 10), `results: ${tm.team} pitch must be 0 to 10`);
    }
  }
  for (const f of STUDENT_FILES) assert(!read(f).includes('/results'), `${f} links to the results page`);
  console.log('ok  results page builds, scores are valid, not linked from student pages');
  assert(scoringHtml.includes('id="save-dash"') && scoringHtml.includes('id="reset-all"') && scoringHtml.includes('id="add-teams"') && scoringHtml.includes('id="team-tabs"') && scoringHtml.includes('data-pick-where="brighton"'), 'scoring page has save, reset all and location buttons');
  const dataJson = JSON.parse(scoringHtml.match(/<script type="application\/json" id="scoring-data">([\s\S]*?)<\/script>/)[1]);
  assert.strictEqual(dataJson.suppliers.length, suppliers.length);
  assert.strictEqual(dataJson.comments.length, content.client.comments.length);
  const Scoring = require(path.join(ROOT, 'public', 'js', 'scoring.js'));
  const line = (id, extra = {}) => {
    const s = dataJson.suppliers.find((x) => x.id === id);
    return { ...Scoring.newLine(s), ...extra };
  };
  const names = (r, k) => r.lists[k].map((x) => x.name);
  // Every comment lands in exactly one list.
  const empty = Scoring.compute({ lines: [] }, dataJson);
  assert.strictEqual(['listened', 'ignored', 'lost', 'out'].reduce((a, k) => a + empty.lists[k].length, 0), content.client.comments.length);

  // A careless London trip on a Friday in December, with a staff contribution.
  const bad = Scoring.compute({
    months: ['Dec'], days: ['Fri'], times: ['late'], contribution: 25,
    lines: [line('S38'), line('S26'), line('S13')], policies: {},
  }, dataJson);
  ['Grace Okafor', 'Gary Mills', 'Callum Reid', 'Sam Turner', 'Kwame Asante', 'Elena Petrova'].forEach((n) => assert(names(bad, 'lost').includes(n), `bad plan should lose ${n}`));
  assert(names(bad, 'listened').includes('Bogdan Ionescu'), 'London listens to Bogdan');
  assert(names(bad, 'lost').includes('Chloe Bennett'), 'a December Friday loses restaurant staff');
  assert(bad.warnings.some((w) => /Friday and Saturday/.test(w)), 'warns about Friday');
  assert(bad.warnings.some((w) => /late-return/.test(w)), 'warns about the late return');

  // A careful local plan on a Sunday lunchtime in January.
  const good = Scoring.compute({
    months: ['Jan'], days: ['Mon'], times: ['daytime'], contribution: 0, ownWay: 10,
    lines: [line('S04', { perPerson: true }), line('S27'), line('S37'), line('S45'), line('S124'), line('S126'), line('S127'), line('S90', { perPerson: false, qty: 10 })],
    policies: { dateEarly: true, agencyCover: true, alcoholPolicy: true, namedManager: true, mixedTables: true, toil: true, partners: true },
  }, dataJson);
  assert(good.transportOk, `good plan has transport (${good.seats} seats, ${good.attendance} attending)`);
  assert(good.attendance > bad.attendance, 'good plan gets more people');
  assert(good.score > bad.score + 600, `good plan scores well above bad (${good.score} vs ${bad.score})`);
  ['Joanne Pitt', 'Kofi Mensah', 'Tomasz Nowak'].forEach((n) => assert(good.lists.listened.some((x) => x.name === n && x.won), `${n} is won back`));

  // Taxis: number of cars times people each.
  const taxi = Scoring.compute({ lines: [line('S146', { qty: 3, each: 6 })], times: ['evening'] }, dataJson);
  assert.strictEqual(taxi.seats, 18, 'three taxis carrying 6 each = 18 places');
  // Budget matches the answer key's Option A: fixed £580 (agency £180 + DJ £400), variable £25 a head.
  const optA = Scoring.compute({
    lines: [line('S01'), line('S86', { qty: 10 }), line('S57', { price: 400 }), line('S54'), line('S68')], times: ['evening'], days: ['Mon'], months: ['Jan'],
  }, dataJson);
  assert.strictEqual(optA.fixed, 580, `Option A fixed costs £580, got £${optA.fixed}`);
  assert.strictEqual(optA.variable, 25 * optA.attendance, 'Option A variable costs £25 a head');
  assert.strictEqual(optA.net, optA.total, 'no contribution, so Crestwood pays it all');
  const paying = Scoring.compute({ lines: [line('S38'), line('S26')], contribution: 10, times: ['daytime'] }, dataJson);
  assert.strictEqual(paying.income, 10 * paying.attendance, 'contributions are £10 times attendance');
  assert.strictEqual(paying.net, paying.total - paying.income, 'contributions come off the cost to Crestwood');
  // Two-part prices: S26 is £35 a head plus £500 room hire; S115 is £12 entry plus £20 lunch a head.
  const s26 = Scoring.newLine(dataJson.suppliers.find((x) => x.id === 'S26'));
  assert.deepStrictEqual([s26.price, s26.extra, s26.perPerson], [35, 500, true], 'S26 splits into £35 a head plus £500 fixed');
  const s115 = Scoring.newLine(dataJson.suppliers.find((x) => x.id === 'S115'));
  assert.deepStrictEqual([s115.price, s115.perPerson], [32, true], 'S115 adds up to £32 a head');
  const london = Scoring.compute({ lines: [s26], times: ['daytime'] }, dataJson);
  assert.strictEqual(london.fixed, 500, 'room hire is fixed');
  assert.strictEqual(london.variable, 35 * london.attendance, 'menu is variable');
  console.log(`ok  scoring budget: Option A fixed £${optA.fixed}, variable £${optA.variable} for ${optA.attendance}; contributions reduce Crestwood's cost`);

  console.log(`ok  scoring tool: weak plan ${bad.score}/2000 (${bad.attendance} coming), strong plan ${good.score}/2000 (${good.attendance} coming)`);

  console.log('\nAll checks passed.');
} catch (e) {
  console.error('FAIL', e.message);
  process.exitCode = 1;
} finally {
  fs.rmSync(OUT, { recursive: true, force: true });
}

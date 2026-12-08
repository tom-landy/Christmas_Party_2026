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

  console.log('\nAll checks passed.');
} catch (e) {
  console.error('FAIL', e.message);
  process.exitCode = 1;
} finally {
  fs.rmSync(OUT, { recursive: true, force: true });
}

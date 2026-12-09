'use strict';
// Builds the whole site as static HTML into dist/. Run with: npm run build
// Core pack pages are at the normal URLs. The Full pack is a copy of the site under /full/.
const fs = require('fs');
const path = require('path');
const { marked } = require('marked');

const ROOT = __dirname;
const CONTENT_DIR = path.join(ROOT, 'content');
const OUT = process.argv[2] ? path.resolve(process.argv[2]) : path.join(ROOT, 'dist');

function readContent() {
  return JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, 'content.json'), 'utf8'));
}
function readSuppliers() {
  return JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, 'suppliers.json'), 'utf8'));
}
function readMarkdown(name) {
  const html = marked.parse(fs.readFileSync(path.join(CONTENT_DIR, name), 'utf8'));
  return html.replace(/<table>/g, '<div class="table-wrap"><table>').replace(/<\/table>/g, '</table></div>');
}

// Core shows the shorter lists set in content.json; full shows every comment and supplier.
function packComments(c, pack) {
  const all = c.client.comments;
  const core = c.client.coreComments;
  if (pack === 'full' || !Array.isArray(core)) return all;
  return all.filter((x) => core.includes(x.name));
}
function packSuppliers(c, all, pack) {
  const core = c.suppliers.core;
  if (pack === 'full' || !Array.isArray(core)) return all;
  return all.filter((s) => core.includes(s.id));
}

// ---------- HTML helpers ----------

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Escapes text, then allows **bold** and [label](url) in content strings.
function inline(s) {
  return esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, label, href) => {
      const external = /^https?:/i.test(href);
      return `<a href="${href}"${external ? ' target="_blank" rel="noopener"' : ''}>${label}</a>`;
    });
}

function renderTable(b) {
  const num = new Set(b.numeric || []);
  const cell = (tag, v, i) => `<${tag}${num.has(i) ? ' class="num"' : ''}>${inline(v)}</${tag}>`;
  return `<div class="table-wrap"><table>
<thead><tr>${b.headers.map((h, i) => cell('th', h, i)).join('')}</tr></thead>
<tbody>${b.rows.map((r) => `<tr>${r.map((v, i) => cell('td', v, i)).join('')}</tr>`).join('\n')}</tbody>
${b.foot ? `<tfoot><tr>${b.foot.map((v, i) => cell(i === 0 ? 'th' : 'td', v, i)).join('')}</tr></tfoot>` : ''}
</table></div>`;
}

// Nine colours, cat-1 to cat-9 in style.css, given out in list order.
const colourClass = (i) => (i >= 0 ? `cat-${(i % 9) + 1}` : '');

function chip(group, value, label, active, cls = '') {
  return `<button type="button" class="chip${cls ? ' ' + cls : ''}" data-group="${group}" data-value="${esc(value)}" aria-pressed="${active}">${esc(label)}</button>`;
}

// One filter row: label, then "All" on its own, then equal-width option chips.
// classFor(value, index) gives an optional colour class for each option chip.
function chipRow(label, group, values, classFor = null) {
  return `<div class="filter-row" role="group" aria-label="Filter by ${esc(label.toLowerCase())}">
    <span class="filter-label">${esc(label)}</span>
    <div class="chip-all">${chip(group, '', 'All', true)}</div>
    <div class="chip-set">${values.map((v, i) => chip(group, v, v, false, classFor ? classFor(v, i) : '')).join('')}</div>
  </div>`;
}

function renderComments(client) {
  const cards = client.comments
    .map(
      (c) => `<article class="card comment ${colourClass(client.departments.indexOf(c.department))}" data-department="${esc(c.department)}" data-status="${esc(c.status)}">
  <header class="comment-head">
    <div><h3 class="comment-name">${esc(c.name)}</h3><p class="meta">${esc(c.role)}</p><p class="dept">${esc(c.department)}</p></div>
    <span class="badge status-${esc(c.status.replace(/\s+/g, '-'))}">${esc(c.status)}</span>
  </header>
  <blockquote>"${esc(c.comment)}"</blockquote>
</article>`
    )
    .join('\n');
  return `<div class="filters" data-filter-root="comments">
  ${chipRow('Department', 'department', client.departments, (v, i) => colourClass(i))}
  ${chipRow('Status', 'status', client.statuses)}
  <p class="count" aria-live="polite"><span data-count>${client.comments.length}</span> of ${client.comments.length} comments shown</p>
</div>
<div class="card-grid" data-list="comments">
${cards}
</div>
<p class="empty" data-empty hidden>No comments match these filters.</p>`;
}

function renderBlocks(blocks, ctx) {
  return blocks
    .map((b) => {
      switch (b.type) {
        case 'p':
          return `<p>${inline(b.text)}</p>`;
        case 'h3':
          return `<h3>${inline(b.text)}</h3>`;
        case 'quote':
          return `<blockquote class="brief-quote"><p>"${inline(b.text)}"</p></blockquote>`;
        case 'list':
          return `<ul>${b.items.map((i) => `<li>${inline(i)}</li>`).join('')}</ul>`;
        case 'roles':
          return `<ul class="roles">${b.items
            .map((r) => `<li><strong>${esc(r.role)}:</strong> ${inline(r.text)}</li>`)
            .join('')}</ul>`;
        case 'task':
          return `<div class="task"><p><strong>${esc(b.label)}</strong> ${inline(b.text)}</p>${
            b.items ? `<ol>${b.items.map((i) => `<li>${inline(i)}</li>`).join('')}</ol>` : ''
          }</div>`;
        case 'table':
          return renderTable(b);
        case 'comments':
          return renderComments(ctx.client);
        case 'checks':
          return renderChecks(b);
        case 'worksheet':
          return renderWorksheet(b);
        default:
          return '';
      }
    })
    .join('\n');
}

// "Don't forget" list: each item is a tick box the team ticks once their plan covers it.
function renderChecks(b) {
  return `<div class="checks" data-sheet="${esc(b.sheet)}">
<p class="checks-intro">${inline(b.intro)}</p>
<ul class="checks-list">${b.items
    .map((i) => `<li><label><input type="checkbox" data-check="${esc(i.id)}"> <span>${inline(i.text)}</span></label></li>`)
    .join('')}</ul>
</div>`;
}

// Planning sheet: text boxes and a costs table the team fills in. public/js/worksheet.js saves
// everything in the browser as they type, and prints or copies it.
function renderWorksheet(b) {
  const field = (f) => {
    const id = `ws-${f.id}`;
    const hintId = `${id}-hint`;
    const hint = f.hint ? `<span class="ws-hint" id="${hintId}">${inline(f.hint)}</span>` : '';
    const described = f.hint ? ` aria-describedby="${hintId}"` : '';
    if (f.kind === 'costs') {
      return `<div class="ws-field"><p class="ws-label" id="${id}-label">${inline(f.label)}</p>${hint}
<div class="table-wrap"><table class="ws-costs" data-costs="${esc(f.id)}" aria-labelledby="${id}-label"><thead><tr><th>Supplier ID</th><th>What it is</th><th>Fixed or per person?</th><th>Cost £ (show your working)</th></tr></thead><tbody></tbody></table></div>
<button type="button" class="button secondary small" data-add-row="${esc(f.id)}">Add a row</button></div>`;
    }
    if (f.kind === 'line') {
      return `<div class="ws-field ws-short"><label for="${id}">${inline(f.label)}</label>${hint}<input id="${id}" type="text" data-save="${esc(f.id)}" autocomplete="off"${described}></div>`;
    }
    return `<div class="ws-field"><label for="${id}">${inline(f.label)}</label>${hint}<textarea id="${id}" rows="${f.rows || 3}" data-save="${esc(f.id)}"${described}></textarea></div>`;
  };
  // Short one-line fields that sit next to each other share a row.
  const fields = (list) => {
    const out = [];
    let row = [];
    const flush = () => { if (row.length) out.push(`<div class="ws-row">${row.join('')}</div>`); row = []; };
    list.forEach((f) => { if (f.kind === 'line') row.push(field(f)); else { flush(); out.push(field(f)); } });
    flush();
    return out.join('\n');
  };
  return `<div class="worksheet" data-sheet="${esc(b.sheet)}">
<p class="ws-intro">${inline(b.intro)}</p>
${b.parts.map((part) => `<fieldset class="ws-part"><legend>${esc(part.heading)}</legend>\n${fields(part.fields)}\n</fieldset>`).join('\n')}
<div class="button-row ws-actions">
  <button type="button" class="button" data-ws="print">Print or save as PDF</button>
  <button type="button" class="button secondary" data-ws="copy">Copy everything</button>
  <button type="button" class="button secondary" data-ws="clear">Clear our answers</button>
</div>
<p class="status" id="ws-status" aria-live="polite"></p>
</div>`;
}

function renderSections(sections, ctx) {
  return sections
    .map(
      (s) => `<section${s.id ? ` id="${esc(s.id)}"` : ''}${s.heading === "Don't forget" ? ' class="dont-forget"' : ''}>
${s.heading ? `<h2>${esc(s.heading)}</h2>` : ''}
${renderBlocks(s.blocks, ctx)}
</section>`
    )
    .join('\n');
}


const slug = (href) => href.replace(/^\//, '') || 'home';
const STUDENT_PATHS = ['/client', '/previous', '/suppliers', '/main', '/unit3'];

// Page links are written as "/client" in content and nav. This turns them into real
// folder URLs ("/client/"), and keeps Full pack pages linking to other Full pack pages.
function fixLinks(html, prefix) {
  return html.replace(/href="(\/[a-z0-9]*)"/g, (m, p) => {
    if (p === '/') return `href="${prefix}/"`;
    if (STUDENT_PATHS.includes(p)) return `href="${prefix}${p}/"`;
    return m;
  });
}

function layout(c, { title, active, body, hero = '', scripts = [], bodyClass = '', pack = 'core' }) {
  const nav = c.nav
    .map(
      (n) =>
        `<li class="nav-${slug(n.href)}"><a href="${n.href}"${n.href === active ? ' aria-current="page"' : ''}>${esc(n.label)}</a></li>`
    )
    .join('');
  const section = active ? `section-${slug(active)}` : '';
  const html = `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#0F2A3D">
${/\bteacher\b/.test(bodyClass) ? '<meta name="robots" content="noindex, nofollow">\n' : ''}<title>${esc(title)}${title === c.site.title ? '' : ` | ${esc(c.site.title)}`}</title>
<link rel="icon" href="/img/crestwood-mark.svg" type="image/svg+xml">
<link rel="stylesheet" href="/css/style.css">
</head>
<body class="${[section, bodyClass].filter(Boolean).join(' ')}" data-pack="${pack}">
<header class="site-header">
  <a class="brand" href="/">
    <img class="brand-mark" src="/img/crestwood-mark.svg" alt="" width="48" height="48">
    <span class="brand-text"><span class="brand-name">${esc(c.site.hotelName)}</span><span class="brand-sub">${esc(c.site.eventName)}</span></span>
  </a>
  <nav aria-label="Main"><ul>${nav}</ul></nav>
</header>
${hero}
<main>
${body}
</main>
${scripts.map((s) => `<script src="${s}" defer></script>`).join('\n')}
</body>
</html>`;
  return fixLinks(html, pack === 'full' ? '/full' : '');
}

// ---------- pages ----------

function homePage(c, pack) {
  const buttons = c.nav
    .map((n) => `<a class="big-button btn-${slug(n.href)}" href="${n.href}"><span>${esc(n.label)}</span><span class="arrow" aria-hidden="true">&rarr;</span></a>`)
    .join('\n');
  return layout(c, {
    pack,
    title: c.site.title,
    active: '/',
    bodyClass: 'home',
    scripts: ['/js/snow.js'],
    hero: `<section class="hero">
  <div class="hero-inner">
    <img class="hero-mark" src="/img/crestwood-mark.svg" alt="" width="120" height="120">
    <p class="hero-kicker">${esc(c.site.hotelName)}, ${esc(c.site.hotelPlace)}</p>
    <h1>${esc(c.site.title)}</h1>
    <p class="lead">${inline(c.site.tagline)}</p>
  </div>
</section>`,
    body: `<div class="big-buttons">${buttons}</div>`,
  });
}

function clientPage(c, pack) {
  return layout(c, {
    pack,
    title: c.client.title,
    active: '/client',
    scripts: ['/js/filters.js'],
    body: `<h1>${esc(c.client.title)}</h1>\n${renderSections(c.client.sections, { client: { ...c.client, comments: packComments(c, pack) } })}`,
  });
}

function previousPage(c, pack) {
  return layout(c, { pack, title: c.previous.title, active: '/previous', body: `<div class="prose">${readMarkdown('previous.md')}</div>` });
}

function formatPrice(p) {
  if (typeof p === 'number') return `£${p.toLocaleString('en-GB', { minimumFractionDigits: p % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
  return p == null ? '' : String(p);
}

function suppliersPage(c, pack) {
  const suppliers = packSuppliers(c, readSuppliers(), pack);
  // Category order, colours and descriptions come from content.json. A category used in
  // suppliers.json but missing there still shows, in grey, at the end.
  const catDefs = c.suppliers.categories || [];
  const used = new Set(suppliers.map((s) => s.category).filter(Boolean));
  const categories = [
    ...catDefs.map((d) => d.name).filter((n) => used.has(n)),
    ...[...used].filter((n) => !catDefs.some((d) => d.name === n)),
  ];
  const catDef = (name) => catDefs.find((d) => d.name === name) || {};
  const catClass = (name) => `scat-${categories.indexOf(name) + 1}`;
  const hex = (v, fallback) => (/^#[0-9a-f]{3,8}$/i.test(v || '') ? v : fallback);
  const catStyle = `<style>${categories
    .map((n, i) => `.scat-${i + 1}{--cat:${hex(catDef(n).colour, '#4B5D6B')};--cat-soft:${hex(catDef(n).soft, '#E7ECEF')}}`)
    .join('')}</style>`;
  // Group detailed price types ("Published 2026", "Published (2025 season)") under the filter names in content.json.
  const known = c.suppliers.priceTypes;
  const groupOf = (t) => known.find((k) => String(t || '').startsWith(k)) || String(t || '');
  const priceTypes = [...known, ...new Set(suppliers.map((s) => groupOf(s.price_type)).filter((t) => t && !known.includes(t)))];

  // Venues and activities belong to Local, Brighton or London by their category name. Everything else
  // (transport, food, drinks, entertainment, staff) is needed either way, so shows under both.
  const whereOf = (cat) => (cat.match(/^(local|brighton|london)\b/i) || [null, 'any'])[1].toLowerCase();

  const card = (s) => {
      const name = s.url
        ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.supplier)}</a>`
        : esc(s.supplier);
      const search = [s.supplier, s.location, s.included].join(' ').toLowerCase();
      const group = groupOf(s.price_type);
      const dash = '<span class="none">None listed</span>';
      // Every card has the same six sections in the same order so rows line up across the grid.
      return `<article class="card supplier ${catClass(s.category)}" data-category="${esc(s.category)}" data-where="${whereOf(s.category)}" data-price-type="${esc(group)}" data-search="${esc(search)}">
  <div class="supplier-top"><span class="supplier-id">${esc(s.id)}</span></div>
  <h3 class="supplier-name">${name}</h3>
  <p class="supplier-field"><span class="field">Location</span>${s.location ? esc(s.location) : dash}</p>
  <p class="supplier-field"><span class="field">Included</span>${s.included ? esc(s.included) : dash}</p>
  <div class="supplier-price"><span class="price">${esc(formatPrice(s.price)) || dash}</span><span class="price-type">${esc(s.price_type || '')}</span></div>
  <p class="supplier-field notes"><span class="field">Notes</span>${s.notes ? esc(s.notes) : dash}</p>
</article>`;
  };

  // One section per category, in the order categories first appear, cards in ID order.
  const sections = categories
    .map((cat, i) => {
      const items = suppliers.filter((s) => s.category === cat);
      return `<section class="supplier-section ${catClass(cat)}" data-section aria-labelledby="cat-${i + 1}">
  <header class="section-head">
    <h2 id="cat-${i + 1}">${esc(cat)}</h2>
    <span class="section-count"><span data-section-count>${items.length}</span> suppliers</span>
  </header>
  ${catDef(cat).description ? `<p class="section-desc">${esc(catDef(cat).description)}</p>` : ''}
  <div class="card-grid supplier-grid">
${items.map(card).join('\n')}
  </div>
</section>`;
    })
    .join('\n');

  return layout(c, {
      pack,
      title: c.suppliers.title,
      active: '/suppliers',
      scripts: ['/js/filters.js'],
      body: `${catStyle}
<h1>${esc(c.suppliers.title)}</h1>
<p class="note">${esc(c.suppliers.note)}</p>
<div data-filter-root="suppliers">
<div class="filters">
  ${chipRow('Category', 'category', categories, (v) => catClass(v))}
  ${chipRow('Price type', 'price-type', priceTypes)}
  <div class="filter-row filter-search">
    <label class="filter-label" for="supplier-search">Search</label>
    <input id="supplier-search" type="search" placeholder="Supplier, location or what's included" autocomplete="off">
  </div>
  <p class="count" aria-live="polite"><span data-count>${suppliers.length}</span> of ${suppliers.length} suppliers shown</p>
</div>
<div class="where-bar" role="group" aria-labelledby="where-label">
  <span class="where-label" id="where-label">Location</span>
  <div class="where-options">
    ${chip('where', '', 'All', true, 'where-all')}
    ${chip('where', 'local', 'Local (Bexhill area)', false, 'where-local')}
    ${chip('where', 'brighton', 'Brighton', false, 'where-brighton')}
    ${chip('where', 'london', 'London', false, 'where-london')}
  </div>
  <p class="where-hint">Transport, food, drinks, entertainment and staff show under every location.</p>
</div>
</div>
<div data-list="suppliers">
${sections}
</div>
<p class="empty" data-empty hidden>No suppliers match. Try a different filter or search.</p>`,
    });
}

function taskPage(c, key, active, pack) {
  return layout(c, { pack, title: c[key].title, active, scripts: ['/js/worksheet.js'], body: `<h1>${esc(c[key].title)}</h1>\n${renderSections(c[key].sections, {})}` });
}

function teacherPage(c) {
  const nComments = c.client.comments.length;
  const nSuppliers = readSuppliers().length;
  const nCoreComments = (c.client.coreComments || []).length || nComments;
  const nCoreSuppliers = (c.suppliers.core || []).length || nSuppliers;
  const audienceLabel = { both: 'Both classes', main: 'Main task class', unit3: 'Unit 3 class' };
  const curveballs = c.curveballs
    .map(
      (cb) => `<li class="card curveball" data-id="${esc(cb.id)}">
  <div class="curveball-head"><strong>${esc(cb.id)}</strong> <span class="badge">${esc(audienceLabel[cb.audience] || cb.audience)}</span> <span class="badge state" data-state>Not shown yet</span></div>
  <p data-text>${esc(cb.text)}</p>
  <button type="button" class="button" data-show="${esc(cb.id)}">Show on projector</button>
</li>`
    )
    .join('\n');
  const link = (p) => `<a href="${p}" target="_blank" rel="noopener"><code>${p}</code></a>`;
  return layout(c, {
    title: 'Teacher',
    active: '/teacher',
    bodyClass: 'teacher',
    scripts: ['/js/teacher.js'],
    body: `<h1>Teacher</h1>

<section class="panel">
<h2>Score a team's plan</h2>
<p>Enter a team's choices and see their projected attendance, cost, which staff were listened to, and a score out of 2,000.</p>
<div class="button-row"><a class="button" href="/scoring/" target="_blank" rel="noopener">Open the scoring tool</a> <a class="button secondary" href="/dashboard/" target="_blank" rel="noopener">Open the dashboard</a> <a class="button secondary" href="/results/" target="_blank" rel="noopener">Open the results page</a></div>
<p class="note">The results page shows the podium, leaderboard and feedback from marked PDFs. It isn't linked from any student page: share <code>/results/</code> when you're ready. Put the dashboard on the projector in one window and score teams in another. The dashboard updates as soon as a team is saved or changed.</p>
</section>

<section class="panel">
<h2>Projector</h2>
<p>Put this page on the projector and press <strong>Projector view</strong>. It shows the timer large, and any update you show from the list below. Press Esc or the close button to come back here.</p>
<div class="button-row">
  <button type="button" class="button" data-present>Projector view</button>
</div>
</section>

<section class="panel">
<h2>Timer</h2>
<p class="big-timer" data-teacher-timer>60:00</p>
<div class="button-row">
  <button type="button" class="button" data-timer="start">Start</button>
  <button type="button" class="button secondary" data-timer="pause">Pause</button>
  <button type="button" class="button secondary" data-timer="reset">Reset</button>
</div>
<div class="button-row timer-presets">
  <span class="filter-label">Set to</span>
  <button type="button" class="button secondary" data-length="60">60 min</button>
  <button type="button" class="button secondary" data-length="25">25 min</button>
  <button type="button" class="button secondary" data-length="3">3 min</button>
</div>
<p class="note">Both tasks: 60 minutes to plan, 25 minutes to finish and practise, then 3 minutes for each pitch. Reset goes back to the last length you set. The timer keeps going if you refresh this page or close it and open it again on the same computer.</p>
</section>

<section class="panel">
<h2>Updates from the client (curveballs)</h2>
<p>Read one out, or press <strong>Show on projector</strong> to put it on screen. The badge says which class it is for.</p>
<ul class="curveball-list">
${curveballs}
</ul>
<button type="button" class="button secondary" data-clear>Take all updates off the projector</button>
</section>

<section class="panel">
<h2>Pack size</h2>
<p>Students get the Core pack at the normal links. Give them the Full pack link only if you want them to have everything.</p>
<div class="table-wrap"><table>
<thead><tr><th>Pack</th><th>What students see</th><th>Start page</th><th>Client pack</th><th>Supplier pack</th></tr></thead>
<tbody>
<tr><td><strong>Core</strong></td><td>${nCoreComments} staff comments, ${nCoreSuppliers} suppliers</td><td>${link('/')}</td><td>${link('/client/')}</td><td>${link('/suppliers/')}</td></tr>
<tr><td><strong>Full</strong></td><td>${nComments} staff comments, ${nSuppliers} suppliers</td><td>${link('/full/')}</td><td>${link('/full/client/')}</td><td>${link('/full/suppliers/')}</td></tr>
</tbody>
</table></div>
<p>Supplier IDs are the same in both packs. Every page in the Full pack links to other Full pack pages.</p>
</section>

<div class="present" data-present-view hidden>
  <button type="button" class="present-close" data-present-close aria-label="Close projector view">Close</button>
  <p class="present-label">${esc(c.site.timerLabel)}</p>
  <p class="present-timer" data-present-timer>60:00</p>
  <div class="present-updates" data-present-updates data-label="${esc(c.site.curveballLabel)}"></div>
</div>

<section class="prose teacher-notes">
${readMarkdown('teacher.md')}
</section>`,
  });
}

function scoringData(c) {
  const suppliers = readSuppliers();
  return {
    suppliers: suppliers.map((s) => ({ id: s.id, category: s.category, supplier: s.supplier, location: s.location, included: s.included, notes: s.notes, price: String(s.price) })),
    comments: c.client.comments.map((x) => ({ name: x.name, role: x.role, department: x.department })),
    departments: c.client.departments,
    categories: (c.suppliers.categories || []).map((d) => ({ name: d.name, colour: d.colour })),
  };
}

function scoringPage(c) {
  const suppliers = readSuppliers();
  const data = scoringData(c);
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  const box = (attr, value, label) => `<label class="tick"><input type="checkbox" ${attr}="${value}"> ${esc(label)}</label>`;
  const listBox = (field, value, label) => `<label class="tick"><input type="checkbox" data-list-field="${field}" value="${value}"> ${esc(label)}</label>`;
  const policies = [
    ['dateEarly', 'Date announced by mid-December'],
    ['agencyCover', 'Agency cover booked for staff who would be on shift'],
    ['shiftStaff', 'Something for staff who are working (lunch, voucher)'],
    ['nightTeam', 'Something for the night team'],
    ['nightCover', 'Night cover booked so night staff can come'],
    ['lateStart', 'Later start the morning after for housekeeping'],
    ['toil', 'Day off in lieu for whoever is on call'],
    ['alcoholPolicy', 'Clear alcohol policy'],
    ['namedManager', 'Named manager in charge on the night'],
    ['mixedTables', 'Departments mixed at tables'],
    ['partners', 'Partners can come'],
    ['freeBar', 'Free bar'],
    ['halal', 'Labelled halal food'],
    ['vegan', 'Proper vegan option'],
    ['healthy', 'Healthy food option'],
    ['allergen', 'Caterer meets staff with allergies'],
    ['accessible', 'Wheelchair-accessible transport sorted'],
    ['inHouse', 'Held at the Crestwood'],
    ['under18Sorted', 'Over-18 rule sorted (e.g. visit before the cut-off time)'],
  ];
  const group = (title, inner, hint = '') => `<fieldset class="score-group"><legend>${title}</legend>${hint ? `<p class="hint">${hint}</p>` : ''}<div class="ticks">${inner}</div></fieldset>`;
  const resultList = (key, title, cls) => `<section class="who-list ${cls}"><h3>${title} <span class="who-count" id="count-${key}">0</span></h3><ul id="list-${key}"></ul></section>`;
  return layout(c, {
    title: 'Score a party plan',
    active: '/scoring',
    bodyClass: 'teacher scoring',
    scripts: ['/js/scoring.js'],
    body: `<h1>Score a party plan</h1>
<p>Enter one team's choices. Tick more than one option in any group if the team has. The results update as you go and are saved in this browser. Add all the team names at once, then click a team to score it. Every change goes straight to the dashboard.</p>
<div class="score-layout">
<div class="score-inputs">
  <div class="score-teams">
    <div class="score-team">
      <label for="add-teams">Add teams</label>
      <input id="add-teams" type="text" placeholder="All names at once: Reindeer, Elves, Snowmen" autocomplete="off">
      <button type="button" class="button secondary small" id="add-teams-btn">Add</button>
      <button type="button" class="button secondary small" id="reset-all">Reset all</button>
    </div>
    <div class="team-tabs" id="team-tabs" role="group" aria-label="Teams: click one to score it" hidden></div>
    <div class="score-team">
      <label for="team">Team</label>
      <input id="team" type="text" placeholder="Team name" autocomplete="off">
    </div>
  </div>
  ${group('When', `${listBox('months', 'Dec', 'December')}${listBox('months', 'Jan', 'January')}
  <span class="tick-break"></span>${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => listBox('days', d, d)).join('')}
  <span class="tick-break"></span>${listBox('times', 'daytime', 'Daytime or lunch')}${listBox('times', 'evening', 'Evening, home by 11.30pm')}${listBox('times', 'late', 'Late, after 11.30pm')}`)}
  ${group('Where', `${box('data-where', 'local', 'Local')}${box('data-where', 'brighton', 'Brighton')}${box('data-where', 'london', 'London')}`, 'Picked up from the suppliers too. Tick here if the team named a place without a supplier.')}
  <fieldset class="score-group">
    <legend>Suppliers</legend>
    <p class="hint">Add everything the team chose. Prices fill in from the pack and can be changed. Where the pack gives a range, the lowest figure is used. Per-person prices follow attendance; a room hire on top shows as a separate fixed amount. For transport, enter how many vehicles or tickets, and how many people each one carries.</p>
    <div class="pick-where" role="group" aria-label="Location">
      <button type="button" data-pick-where="" aria-pressed="true">All</button>
      <button type="button" data-pick-where="local" aria-pressed="false">Local</button>
      <button type="button" data-pick-where="brighton" aria-pressed="false">Brighton</button>
      <button type="button" data-pick-where="london" aria-pressed="false">London</button>
    </div>
    <div class="pick-cats" id="pick-cats" role="group" aria-label="Category"></div>
    <input id="pick-search" class="pick-search" type="search" placeholder="Search by ID or name, e.g. S54 or coach" autocomplete="off" aria-label="Search suppliers">
    <ul class="pick-list" id="pick-list"></ul>
    <div class="table-wrap"><table class="lines-table">
      <thead><tr><th>Chosen</th><th class="num">Unit £</th><th class="num">How many</th><th class="num">Cost</th><th><span class="visually-hidden">Remove</span></th></tr></thead>
      <tbody id="lines"></tbody>
    </table></div>
    <p class="hint" id="lines-empty">Nothing added yet.</p>
    <div class="score-team">
      <label for="own-way">Making their own way (driving, lifts)</label>
      <input id="own-way" type="number" min="0" step="1" placeholder="0">
    </div>
  </fieldset>
  ${group('Plans and policies', policies.map(([k, l]) => box('data-policy', k, l)).join(''), 'Halal, vegan, allergy, accessible transport and shift staff tick themselves if the team chose a matching supplier.')}
  <fieldset class="score-group">
    <legend>Staff contribution</legend>
    <div class="score-team"><label for="contribution">Each member of staff pays £</label><input id="contribution" type="number" min="0" step="0.01" placeholder="0"></div>
  </fieldset>
  <div class="button-row">
    <button type="button" class="button" id="save-dash">Save to dashboard</button>
    <a class="button secondary" href="/dashboard/" target="_blank" rel="noopener">Open dashboard</a>
    <button type="button" class="button secondary" id="reset">Clear this team's choices</button>
    <button type="button" class="button secondary" id="print">Print results</button>
  </div>
  <p class="status" id="save-status" aria-live="polite"></p>
</div>
<aside class="score-results" aria-live="polite">
  <div class="score-card">
    <p class="score-big"><span id="score">0</span><span class="score-of">/2,000</span></p>
    <p class="score-verdict" id="verdict"></p>
    <div class="meter"><div class="meter-fill" id="score-meter"></div></div>
    <ul class="parts" id="parts"></ul>
  </div>
  <dl class="score-facts">
    <dt>Projected attendance</dt><dd id="r-attendance"></dd>
    <dt>Transport</dt><dd id="r-transport"></dd>
  </dl>
  <div class="budget-box">
    <h3>Budget</h3>
    <table class="budget-table">
      <tbody>
        <tr><th>Fixed costs</th><td class="num" id="b-fixed"></td></tr>
        <tr><th>Variable costs <span class="sub" id="b-variable-note"></span></th><td class="num" id="b-variable"></td></tr>
        <tr class="sum"><th>Total cost</th><td class="num" id="b-total"></td></tr>
        <tr id="b-income-row" hidden><th>Staff contributions <span class="sub" id="b-income-note"></span></th><td class="num" id="b-income"></td></tr>
        <tr class="sum"><th>Cost to Crestwood</th><td class="num" id="b-net"></td></tr>
        <tr><th>Against £2,000</th><td id="b-left"></td></tr>
        <tr><th>£200 contingency kept?</th><td id="b-contingency"></td></tr>
        <tr><th>Cost per head <span class="sub">HMRC limit £150</span></th><td id="b-perhead"></td></tr>
      </tbody>
    </table>
  </div>
  <div class="score-warnings" id="warnings-box"><h3>Problems</h3><ul id="warnings"></ul></div>
</aside>
</div>
<h2>Staff</h2>
<p class="hint">Judged on what each person said in the Client pack. Attendance starts at the 40 who said yes, loses everyone the plan puts off and gains anyone it wins back.</p>
<div class="who-grid">
${resultList('listened', 'Listened to', 'who-listened')}
${resultList('ignored', 'Not listened to', 'who-ignored')}
${resultList('lost', 'Not coming because of these choices', 'who-lost')}
${resultList('out', 'Not coming anyway', 'who-out')}
</div>
<script type="application/json" id="scoring-data">${json}</script>`,
  });
}

function dashboardPage(c) {
  return layout(c, {
    title: 'Party dashboard',
    active: '/dashboard',
    bodyClass: 'teacher dashboard',
    scripts: ['/js/dashboard.js'],
    body: `<div class="dash-head">
  <div>
    <h1>Party dashboard</h1>
    <p class="dash-sub"><span id="team-count">0 teams</span>. Updates as you score teams in the other window.</p>
  </div>
  <div class="button-row">
    <button type="button" class="button secondary" id="fullscreen">Full screen</button>
    <button type="button" class="button secondary" id="clear-all">Clear all</button>
  </div>
</div>
<div class="awards" id="awards"></div>
<ol class="board" id="board"></ol>
<p class="dash-empty" id="empty">No teams yet. In the <a href="/scoring/">scoring tool</a>, enter a team and press <strong>Save to dashboard</strong>.</p>`,
  });
}

function resultsPage(c) {
  const data = JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, 'results.json'), 'utf8'));
  // Projected attendance: each team's chosen plan goes through the same model as the scoring tool.
  const Scoring = require(path.join(ROOT, 'public', 'js', 'scoring.js'));
  const sdata = scoringData(c);
  const byId = Object.fromEntries(sdata.suppliers.map((s) => [s.id, s]));
  for (const g of data.groups) {
    for (const t of g.teams) {
      if (!t.plan) continue;
      const lines = t.plan.lines.filter((l) => byId[l.id]).map((l) => ({ ...Scoring.newLine(byId[l.id]), ...l }));
      const r = Scoring.compute({ ...t.plan, lines }, sdata);
      const pick = (k) => r.lists[k].map((x) => ({ name: x.name, department: x.department, reason: x.reason }));
      t.attendance = r.attendance;
      t.staff = sdata.comments.length ? 50 : 50;
      t.won = pick('listened');
      t.lost = pick('lost');
      delete t.plan;
    }
  }
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  const updated = data.updated
    ? new Date(data.updated).toLocaleString('en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' })
    : '';
  return layout(c, {
    title: 'Results',
    active: '/results',
    bodyClass: 'results',
    scripts: ['/js/snow.js', '/js/results.js'],
    body: `<section class="stage" id="stage">
  <div class="beams" aria-hidden="true"><span></span><span></span><span></span></div>
  <div class="stage-top">
    <div>
      <p class="stage-kicker">The Crestwood Christmas Party Challenge</p>
      <h1>And the winners are&hellip;</h1>
      ${updated ? `<p class="stage-updated">Updated ${esc(updated)}</p>` : ''}
    </div>
    <div class="stage-controls">
      <div class="group-switch" role="group" aria-label="Class">
        ${data.groups.map((g) => `<button type="button" class="chip" data-group="${esc(g.id)}" aria-pressed="false">${esc(g.label)}</button>`).join('')}
      </div>
      <button type="button" class="button" id="replay">Reveal again</button>
      <button type="button" class="button secondary" id="fullscreen">Full screen</button>
    </div>
  </div>
  <p class="announce" id="announce" aria-live="polite"></p>
  <div class="podium"><div class="steps" id="steps"></div><div class="podium-base"></div></div>
  <div class="awards" id="awards"></div>
  <canvas class="confetti" id="confetti" aria-hidden="true"></canvas>
</section>
<section class="panel board-panel">
<h2>Leaderboard</h2>
<ol class="lb" id="lb"></ol>
</section>
<section>
<h2>Feedback by team</h2>
<div id="feedback"></div>
</section>
<script type="application/json" id="results-data">${json}</script>`,
  });
}

function notFoundPage(c) {
  return layout(c, { title: 'Page not found', body: '<h1>Page not found</h1><p><a href="/">Back to the start</a></p>' });
}

// ---------- write files ----------

function write(rel, html) {
  const file = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html);
}

function build() {
  const c = readContent();
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.cpSync(path.join(ROOT, 'public'), OUT, { recursive: true });
  for (const pack of ['core', 'full']) {
    const base = pack === 'full' ? 'full/' : '';
    write(`${base}index.html`, homePage(c, pack));
    write(`${base}client/index.html`, clientPage(c, pack));
    write(`${base}previous/index.html`, previousPage(c, pack));
    write(`${base}suppliers/index.html`, suppliersPage(c, pack));
    write(`${base}main/index.html`, taskPage(c, 'main', '/main', pack));
    write(`${base}unit3/index.html`, taskPage(c, 'unit3', '/unit3', pack));
  }
  write('teacher/index.html', teacherPage(c));
  write('scoring/index.html', scoringPage(c));
  write('dashboard/index.html', dashboardPage(c));
  write('results/index.html', resultsPage(c));
  write('404.html', notFoundPage(c));
  console.log(`Built site in ${path.relative(process.cwd(), OUT) || '.'}`);
}

if (require.main === module) build();
module.exports = { build };

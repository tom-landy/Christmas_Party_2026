'use strict';

const express = require('express');
const fs = require('fs');
const path = require('path');
const { marked } = require('marked');

const PORT = process.env.PORT || 3000;
const CONTENT_DIR = path.join(__dirname, 'content');

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

// ---------- content (read on every request so edits show without a restart) ----------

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

// ---------- live state (in memory) ----------

const released = new Set();
// 'core' shows the shorter lists set in content.json; 'full' shows every comment and supplier.
let packMode = 'core';
const TIMER_DEFAULT_MS = 60 * 60 * 1000;
const timer = { remaining: TIMER_DEFAULT_MS, running: false, startedAt: 0, visible: false };

function timerSnapshot() {
  if (timer.running) {
    const left = timer.remaining - (Date.now() - timer.startedAt);
    if (left <= 0) {
      timer.running = false;
      timer.remaining = 0;
    }
    return { remainingMs: Math.max(0, left), running: timer.running, visible: timer.visible };
  }
  return { remainingMs: timer.remaining, running: false, visible: timer.visible };
}

function packComments(c) {
  const all = c.client.comments;
  const core = c.client.coreComments;
  if (packMode === 'full' || !Array.isArray(core)) return all;
  return all.filter((x) => core.includes(x.name));
}
function packSuppliers(c, all) {
  const core = c.suppliers.core;
  if (packMode === 'full' || !Array.isArray(core)) return all;
  return all.filter((s) => core.includes(s.id));
}

function releasedCurveballs(audience) {
  const allowed = {
    both: ['both'],
    main: ['both', 'main'],
    unit3: ['both', 'unit3'],
  }[audience];
  return readContent()
    .curveballs.filter((c) => released.has(c.id))
    .filter((c) => !allowed || allowed.includes(c.audience))
    .map((c) => ({ id: c.id, audience: c.audience, text: c.text }));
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
          return `<div class="task"><p><strong>${esc(b.label)}</strong> ${inline(b.text)}</p></div>`;
        case 'table':
          return renderTable(b);
        case 'comments':
          return renderComments(ctx.client);
        default:
          return '';
      }
    })
    .join('\n');
}

function renderSections(sections, ctx) {
  return sections
    .map(
      (s) => `<section>
${s.heading ? `<h2>${esc(s.heading)}</h2>` : ''}
${renderBlocks(s.blocks, ctx)}
</section>`
    )
    .join('\n');
}

const slug = (href) => href.replace(/^\//, '') || 'home';

function layout(c, { title, active, audience, body, hero = '', scripts = [], bodyClass = '' }) {
  const nav = c.nav
    .map(
      (n) =>
        `<li class="nav-${slug(n.href)}"><a href="${n.href}"${n.href === active ? ' aria-current="page"' : ''}>${esc(n.label)}</a></li>`
    )
    .join('');
  const live = audience
    ? `<div class="live" aria-live="polite">
  <div id="timer" class="timer-bar" hidden><span class="timer-label">${esc(c.site.timerLabel)}</span> <span class="timer-value" data-timer-value>60:00</span></div>
  <div id="banners" data-label="${esc(c.site.curveballLabel)}"></div>
</div>`
    : '';
  const section = active ? `section-${slug(active)}` : '';
  return `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#0F2A3D">
<title>${esc(title)}${title === c.site.title ? '' : ` | ${esc(c.site.title)}`}</title>
<link rel="icon" href="/img/crestwood-mark.svg" type="image/svg+xml">
<link rel="stylesheet" href="/css/style.css">
</head>
<body class="${[section, bodyClass].filter(Boolean).join(' ')}"${audience ? ` data-audience="${audience}" data-pack="${packMode}"` : ''}>
<header class="site-header">
  <a class="brand" href="/">
    <img class="brand-mark" src="/img/crestwood-mark.svg" alt="" width="48" height="48">
    <span class="brand-text"><span class="brand-name">${esc(c.site.hotelName)}</span><span class="brand-sub">${esc(c.site.eventName)}</span></span>
  </a>
  <nav aria-label="Main"><ul>${nav}</ul></nav>
</header>
${live}
${hero}
<main>
${body}
</main>
${audience ? '<script src="/js/live.js" defer></script>' : ''}
${scripts.map((s) => `<script src="${s}" defer></script>`).join('\n')}
</body>
</html>`;
}

// ---------- routes ----------

app.use(express.static(path.join(__dirname, 'public'), { maxAge: '5m' }));

app.get('/healthz', (req, res) => res.send('ok'));

app.get('/', (req, res) => {
  const c = readContent();
  const buttons = c.nav
    .map((n) => `<a class="big-button btn-${slug(n.href)}" href="${n.href}"><span>${esc(n.label)}</span><span class="arrow" aria-hidden="true">&rarr;</span></a>`)
    .join('\n');
  res.send(
    layout(c, {
      title: c.site.title,
      active: '/',
      bodyClass: 'home',
      hero: `<section class="hero">
  <div class="hero-inner">
    <img class="hero-mark" src="/img/crestwood-mark.svg" alt="" width="120" height="120">
    <p class="hero-kicker">${esc(c.site.hotelName)}, ${esc(c.site.hotelPlace)}</p>
    <h1>${esc(c.site.title)}</h1>
    <p class="lead">${inline(c.site.tagline)}</p>
  </div>
</section>`,
      body: `<div class="big-buttons">${buttons}</div>`,
    })
  );
});

app.get('/client', (req, res) => {
  const c = readContent();
  res.send(
    layout(c, {
      title: c.client.title,
      active: '/client',
      audience: 'both',
      scripts: ['/js/filters.js'],
      body: `<h1>${esc(c.client.title)}</h1>\n${renderSections(c.client.sections, { client: { ...c.client, comments: packComments(c) } })}`,
    })
  );
});

app.get('/previous', (req, res) => {
  const c = readContent();
  res.send(
    layout(c, {
      title: c.previous.title,
      active: '/previous',
      audience: 'both',
      body: `<div class="prose">${readMarkdown('previous.md')}</div>`,
    })
  );
});

function formatPrice(p) {
  if (typeof p === 'number') return `£${p.toLocaleString('en-GB', { minimumFractionDigits: p % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
  return p == null ? '' : String(p);
}

app.get('/suppliers', (req, res) => {
  const c = readContent();
  const suppliers = packSuppliers(c, readSuppliers());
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

  const card = (s) => {
      const name = s.url
        ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.supplier)}</a>`
        : esc(s.supplier);
      const search = [s.supplier, s.location, s.included].join(' ').toLowerCase();
      const group = groupOf(s.price_type);
      const dash = '<span class="none">None listed</span>';
      // Every card has the same six sections in the same order so rows line up across the grid.
      return `<article class="card supplier ${catClass(s.category)}" data-category="${esc(s.category)}" data-price-type="${esc(group)}" data-search="${esc(search)}">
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

  res.send(
    layout(c, {
      title: c.suppliers.title,
      active: '/suppliers',
      audience: 'both',
      scripts: ['/js/filters.js'],
      body: `${catStyle}
<h1>${esc(c.suppliers.title)}</h1>
<p class="note">${esc(c.suppliers.note)}</p>
<div class="filters" data-filter-root="suppliers">
  ${chipRow('Category', 'category', categories, (v) => catClass(v))}
  ${chipRow('Price type', 'price-type', priceTypes)}
  <div class="filter-row filter-search">
    <label class="filter-label" for="supplier-search">Search</label>
    <input id="supplier-search" type="search" placeholder="Supplier, location or what's included" autocomplete="off">
  </div>
  <p class="count" aria-live="polite"><span data-count>${suppliers.length}</span> of ${suppliers.length} suppliers shown</p>
</div>
<div data-list="suppliers">
${sections}
</div>
<p class="empty" data-empty hidden>No suppliers match. Try a different filter or search.</p>`,
    })
  );
});

app.get('/tlevel', (req, res) => res.redirect(301, '/main'));

app.get('/main', (req, res) => {
  const c = readContent();
  res.send(
    layout(c, {
      title: c.main.title,
      active: '/main',
      audience: 'main',
      body: `<h1>${esc(c.main.title)}</h1>\n${renderSections(c.main.sections, {})}`,
    })
  );
});

app.get('/unit3', (req, res) => {
  const c = readContent();
  res.send(
    layout(c, {
      title: c.unit3.title,
      active: '/unit3',
      audience: 'unit3',
      body: `<h1>${esc(c.unit3.title)}</h1>\n${renderSections(c.unit3.sections, {})}`,
    })
  );
});

// ---------- public live API ----------

app.get('/api/curveballs', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(releasedCurveballs(req.query.audience));
});

app.get('/api/pack', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ mode: packMode });
});

app.get('/api/timer', (req, res) => {
  res.set('Cache-Control', 'no-store');
  const t = timerSnapshot();
  res.json(t.visible ? t : { visible: false });
});

// ---------- teacher ----------

app.get('/teacher', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.set('X-Robots-Tag', 'noindex, nofollow');
  const c = readContent();

  const allSuppliers = readSuppliers();
  const nComments = c.client.comments.length;
  const nSuppliers = allSuppliers.length;
  const nCoreComments = (c.client.coreComments || []).length || nComments;
  const nCoreSuppliers = (c.suppliers.core || []).length || nSuppliers;
  const audienceLabel = { both: 'All student pages', main: 'Main task page only', unit3: 'Unit 3 task page only' };
  const curveballs = c.curveballs
    .map(
      (cb) => `<li class="card curveball" data-id="${esc(cb.id)}">
  <div class="curveball-head"><strong>${esc(cb.id)}</strong> <span class="badge">${esc(audienceLabel[cb.audience] || cb.audience)}</span> <span class="badge state" data-state>Not released</span></div>
  <p>${esc(cb.text)}</p>
  <button type="button" class="button" data-release="${esc(cb.id)}">Release</button>
</li>`
    )
    .join('\n');

  res.send(
    layout(c, {
      title: 'Teacher',
      active: '/teacher',
      bodyClass: 'teacher',
      scripts: ['/js/teacher.js'],
      body: `<h1>Teacher</h1>

<section class="panel">
<h2>Timer</h2>
<p class="big-timer" data-teacher-timer>60:00</p>
<div class="button-row">
  <button type="button" class="button" data-timer="start">Start</button>
  <button type="button" class="button secondary" data-timer="pause">Pause</button>
  <button type="button" class="button secondary" data-timer="reset">Reset</button>
</div>
<label class="check"><input type="checkbox" data-timer-visible> Show timer on student pages</label>
</section>

<section class="panel">
<h2>Pack size</h2>
<p>Choose how much students see on the client pack and supplier pack. Open student pages update within about 10 seconds. Restarting the server sets it back to Core.</p>
<div class="pack-options" role="radiogroup" aria-label="Pack size">
  <label class="pack-option"><input type="radio" name="pack" value="core" data-pack-mode> <span><strong>Core pack</strong> ${nCoreComments} staff comments, ${nCoreSuppliers} suppliers</span></label>
  <label class="pack-option"><input type="radio" name="pack" value="full" data-pack-mode> <span><strong>Full pack</strong> ${nComments} staff comments, ${nSuppliers} suppliers</span></label>
</div>
</section>

<section class="panel">
<h2>Curveballs</h2>
<p>Released curveballs appear on student pages within about 10 seconds. Restarting the server clears them.</p>
<ul class="curveball-list">
${curveballs}
</ul>
<button type="button" class="button secondary" data-clear>Clear all curveballs</button>
<p class="status" data-status aria-live="polite"></p>
</section>

<section class="prose teacher-notes">
${readMarkdown('teacher.md')}
</section>`,
    })
  );
});

const teacherApi = express.Router();
teacherApi.use(express.json({ limit: '2kb' }), (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

function teacherState() {
  return { released: [...released], timer: timerSnapshot(), pack: packMode };
}

teacherApi.get('/state', (req, res) => res.json(teacherState()));

teacherApi.post('/release', (req, res) => {
  const id = req.body && req.body.id;
  if (!readContent().curveballs.some((c) => c.id === id)) return res.status(400).json({ error: 'Unknown curveball' });
  released.add(id);
  res.json(teacherState());
});

teacherApi.post('/clear', (req, res) => {
  released.clear();
  res.json(teacherState());
});

teacherApi.post('/pack', (req, res) => {
  const mode = req.body && req.body.mode;
  if (mode !== 'core' && mode !== 'full') return res.status(400).json({ error: 'Unknown pack' });
  packMode = mode;
  res.json(teacherState());
});

teacherApi.post('/timer', (req, res) => {
  const { action, visible } = req.body || {};
  const snap = timerSnapshot();
  if (action === 'start' && !timer.running && snap.remainingMs > 0) {
    timer.running = true;
    timer.startedAt = Date.now();
  } else if (action === 'pause' && timer.running) {
    timer.remaining = snap.remainingMs;
    timer.running = false;
  } else if (action === 'reset') {
    timer.remaining = TIMER_DEFAULT_MS;
    timer.running = false;
  }
  if (typeof visible === 'boolean') timer.visible = visible;
  res.json(teacherState());
});

app.use('/teacher/api', teacherApi);

app.use((req, res) => {
  const c = readContent();
  res.status(404).send(layout(c, { title: 'Page not found', body: '<h1>Page not found</h1><p><a href="/">Back to the start</a></p>' }));
});

app.listen(PORT, () => {
  console.log(`Listening on port ${PORT}`);
});

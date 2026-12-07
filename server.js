'use strict';

const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { marked } = require('marked');

const PORT = process.env.PORT || 3000;
const TEACHER_PASSWORD = process.env.TEACHER_PASSWORD || '';
const CONTENT_DIR = path.join(__dirname, 'content');
const SESSION_SECRET = crypto.randomBytes(32); // new on every restart, so restarts log the teacher out
const COOKIE_NAME = 'teacher';
const SESSION_HOURS = 12;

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

function releasedCurveballs(audience) {
  const allowed = {
    both: ['both'],
    tlevel: ['both', 'tlevel'],
    unit3: ['both', 'unit3'],
  }[audience];
  return readContent()
    .curveballs.filter((c) => released.has(c.id))
    .filter((c) => !allowed || allowed.includes(c.audience))
    .map((c) => ({ id: c.id, audience: c.audience, text: c.text }));
}

// ---------- auth ----------

function sign(value) {
  return crypto.createHmac('sha256', SESSION_SECRET).update(value).digest('hex');
}
function makeToken() {
  const expires = String(Date.now() + SESSION_HOURS * 3600 * 1000);
  return `${expires}.${sign(expires)}`;
}
function parseCookies(header) {
  const out = {};
  (header || '').split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  });
  return out;
}
function safeEqual(a, b) {
  const ab = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}
function isTeacher(req) {
  const token = parseCookies(req.headers.cookie)[COOKIE_NAME];
  if (!token) return false;
  const [expires, sig] = token.split('.');
  if (!expires || !sig || !safeEqual(sig, sign(expires))) return false;
  return Number(expires) > Date.now();
}
function cookieFlags(req) {
  return `Path=/; HttpOnly; SameSite=Lax${req.secure ? '; Secure' : ''}`;
}
function requireTeacher(req, res, next) {
  if (!isTeacher(req)) return res.status(401).json({ error: 'Not signed in' });
  next();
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

function renderComments(client) {
  const chip = (group, value, label, active) =>
    `<button type="button" class="chip" data-group="${group}" data-value="${esc(value)}" aria-pressed="${active}">${esc(label)}</button>`;
  const cards = client.comments
    .map(
      (c) => `<article class="card comment" data-department="${esc(c.department)}" data-status="${esc(c.status)}">
  <header class="comment-head">
    <div><h3 class="comment-name">${esc(c.name)}</h3><p class="meta">${esc(c.role)}, ${esc(c.department)}</p></div>
    <span class="badge status-${esc(c.status.replace(/\s+/g, '-'))}">${esc(c.status)}</span>
  </header>
  <blockquote>"${esc(c.comment)}"</blockquote>
</article>`
    )
    .join('\n');
  return `<div class="filters" data-filter-root="comments">
  <div class="filter-row" role="group" aria-label="Filter by department">
    <span class="filter-label">Department</span>
    ${chip('department', '', 'All', true)}
    ${client.departments.map((d) => chip('department', d, d, false)).join('')}
  </div>
  <div class="filter-row" role="group" aria-label="Filter by status">
    <span class="filter-label">Status</span>
    ${chip('status', '', 'All', true)}
    ${client.statuses.map((s) => chip('status', s, s, false)).join('')}
  </div>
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

function layout(c, { title, active, audience, body, scripts = [], bodyClass = '' }) {
  const nav = c.nav
    .map((n) => `<li><a href="${n.href}"${n.href === active ? ' aria-current="page"' : ''}>${esc(n.label)}</a></li>`)
    .join('');
  const live = audience
    ? `<div class="live" aria-live="polite">
  <div id="timer" class="timer-bar" hidden><span class="timer-label">${esc(c.site.timerLabel)}</span> <span class="timer-value" data-timer-value>60:00</span></div>
  <div id="banners" data-label="${esc(c.site.curveballLabel)}"></div>
</div>`
    : '';
  return `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}${title === c.site.title ? '' : ` | ${esc(c.site.title)}`}</title>
<link rel="stylesheet" href="/css/style.css">
</head>
<body class="${bodyClass}"${audience ? ` data-audience="${audience}"` : ''}>
<header class="site-header">
  <a class="site-title" href="/">${esc(c.site.title)}</a>
  <nav aria-label="Main"><ul>${nav}</ul></nav>
</header>
${live}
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
  const buttons = c.nav.map((n) => `<a class="big-button" href="${n.href}">${esc(n.label)}</a>`).join('\n');
  res.send(
    layout(c, {
      title: c.site.title,
      active: '/',
      bodyClass: 'home',
      body: `<section class="hero">
<h1>${esc(c.site.title)}</h1>
<p class="lead">${inline(c.site.tagline)}</p>
<div class="big-buttons">${buttons}</div>
</section>`,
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
      body: `<h1>${esc(c.client.title)}</h1>\n${renderSections(c.client.sections, { client: c.client })}`,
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
  const suppliers = readSuppliers();
  const categories = [...new Set(suppliers.map((s) => s.category).filter(Boolean))];
  // Group detailed price types ("Published 2026", "Published (2025 season)") under the filter names in content.json.
  const known = c.suppliers.priceTypes;
  const groupOf = (t) => known.find((k) => String(t || '').startsWith(k)) || String(t || '');
  const priceTypes = [...known, ...new Set(suppliers.map((s) => groupOf(s.price_type)).filter((t) => t && !known.includes(t)))];
  const chip = (group, value, label, active) =>
    `<button type="button" class="chip" data-group="${group}" data-value="${esc(value)}" aria-pressed="${active}">${esc(label)}</button>`;

  const cards = suppliers
    .map((s) => {
      const name = s.url
        ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.supplier)}</a>`
        : esc(s.supplier);
      const search = [s.supplier, s.location, s.included].join(' ').toLowerCase();
      const group = groupOf(s.price_type);
      const typeClass = 'type-' + group.toLowerCase().replace(/[^a-z]+/g, '-');
      return `<article class="card supplier" data-category="${esc(s.category)}" data-price-type="${esc(group)}" data-search="${esc(search)}">
  <div class="supplier-top"><span class="supplier-id">${esc(s.id)}</span><span class="supplier-cat">${esc(s.category)}</span></div>
  <h2 class="supplier-name">${name}</h2>
  ${s.location ? `<p class="meta">${esc(s.location)}</p>` : ''}
  ${s.included ? `<p><span class="field">Included:</span> ${esc(s.included)}</p>` : ''}
  <p class="price-line"><span class="price">${esc(formatPrice(s.price))}</span>${s.price_type ? ` <span class="badge ${typeClass}">${esc(s.price_type)}</span>` : ''}</p>
  ${s.notes ? `<p class="notes">${esc(s.notes)}</p>` : ''}
</article>`;
    })
    .join('\n');

  res.send(
    layout(c, {
      title: c.suppliers.title,
      active: '/suppliers',
      audience: 'both',
      scripts: ['/js/filters.js'],
      body: `<h1>${esc(c.suppliers.title)}</h1>
<p class="note">${esc(c.suppliers.note)}</p>
<div class="filters" data-filter-root="suppliers">
  <div class="filter-row" role="group" aria-label="Filter by category">
    <span class="filter-label">Category</span>
    ${chip('category', '', 'All', true)}
    ${categories.map((x) => chip('category', x, x, false)).join('')}
  </div>
  <div class="filter-row" role="group" aria-label="Filter by price type">
    <span class="filter-label">Price type</span>
    ${chip('price-type', '', 'All', true)}
    ${priceTypes.map((x) => chip('price-type', x, x, false)).join('')}
  </div>
  <div class="filter-row">
    <label class="filter-label" for="supplier-search">Search</label>
    <input id="supplier-search" type="search" placeholder="Supplier, location or what's included" autocomplete="off">
  </div>
  <p class="count" aria-live="polite"><span data-count>${suppliers.length}</span> of ${suppliers.length} suppliers shown</p>
</div>
<div class="card-grid" data-list="suppliers">
${cards}
</div>
<p class="empty" data-empty hidden>No suppliers match. Try a different filter or search.</p>`,
    })
  );
});

app.get('/tlevel', (req, res) => {
  const c = readContent();
  res.send(
    layout(c, {
      title: c.tlevel.title,
      active: '/tlevel',
      audience: 'tlevel',
      body: `<h1>${esc(c.tlevel.title)}</h1>\n${renderSections(c.tlevel.sections, {})}`,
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

app.get('/api/timer', (req, res) => {
  res.set('Cache-Control', 'no-store');
  const t = timerSnapshot();
  res.json(t.visible ? t : { visible: false });
});

// ---------- teacher ----------

function teacherLogin(c, message) {
  const body = TEACHER_PASSWORD
    ? `<form class="login" method="post" action="/teacher/login">
  <label for="password">Teacher password</label>
  <input id="password" name="password" type="password" autocomplete="current-password" required autofocus>
  <button type="submit" class="button">Sign in</button>
  ${message ? `<p class="error" role="alert">${esc(message)}</p>` : ''}
</form>`
    : `<p class="error">Teacher sign-in is turned off because TEACHER_PASSWORD is not set.</p>`;
  return layout(c, { title: 'Teacher', active: '/teacher', body: `<h1>Teacher</h1>\n${body}` });
}

app.get('/teacher', (req, res) => {
  res.set('Cache-Control', 'no-store');
  const c = readContent();
  if (!isTeacher(req)) return res.send(teacherLogin(c));

  const audienceLabel = { both: 'Both classes', tlevel: 'T Level only', unit3: 'Unit 3 only' };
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
      body: `<div class="teacher-top"><h1>Teacher</h1>
<form method="post" action="/teacher/logout"><button type="submit" class="button secondary">Sign out</button></form></div>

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

const loginAttempts = new Map();
app.post('/teacher/login', express.urlencoded({ extended: false, limit: '2kb' }), (req, res) => {
  const c = readContent();
  if (!TEACHER_PASSWORD) return res.status(503).send(teacherLogin(c));
  const ip = req.ip;
  const now = Date.now();
  const recent = (loginAttempts.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
  if (recent.length >= 10) {
    return res.status(429).send(teacherLogin(c, 'Too many attempts. Wait ten minutes and try again.'));
  }
  if (!safeEqual(req.body.password || '', TEACHER_PASSWORD)) {
    recent.push(now);
    loginAttempts.set(ip, recent);
    return res.status(401).send(teacherLogin(c, 'Wrong password.'));
  }
  loginAttempts.delete(ip);
  res.set('Set-Cookie', `${COOKIE_NAME}=${makeToken()}; Max-Age=${SESSION_HOURS * 3600}; ${cookieFlags(req)}`);
  res.redirect(303, '/teacher');
});

app.post('/teacher/logout', (req, res) => {
  res.set('Set-Cookie', `${COOKIE_NAME}=; Max-Age=0; ${cookieFlags(req)}`);
  res.redirect(303, '/teacher');
});

const teacherApi = express.Router();
teacherApi.use(requireTeacher, express.json({ limit: '2kb' }), (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

function teacherState() {
  return { released: [...released], timer: timerSnapshot() };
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
  if (!TEACHER_PASSWORD) console.warn('TEACHER_PASSWORD is not set. The teacher page is locked.');
});

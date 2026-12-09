'use strict';
// Results page: ranks teams from content/results.json (embedded at build time) and runs a
// podium reveal: 3rd, 2nd, a drumroll, then 1st with confetti. The leaderboard below shows
// every team with a bar split by criterion, and a feedback card each.
// The reveal runs even with reduced motion switched on, because many school PCs have it on
// centrally; it is a short, one-off sequence and "Reveal again" replays it.
(function () {
  const D = JSON.parse(document.getElementById('results-data').textContent);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const timers = [];
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  let current = null;

  function rank(g) {
    const rows = g.teams.map((t) => ({ t, total: g.criteria.reduce((a, c) => a + (Number(t.scores[c.key]) || 0), 0) }));
    const cmp = (a, b) => {
      if (b.total !== a.total) return b.total - a.total;
      for (const c of g.criteria) {
        const d = (b.t.scores[c.key] || 0) - (a.t.scores[c.key] || 0);
        if (d) return d;
      }
      return 0;
    };
    rows.sort(cmp);
    rows.forEach((r, i) => { r.rank = i && cmp(rows[i - 1], r) === 0 ? rows[i - 1].rank : i + 1; });
    return rows;
  }

  const medal = (n) => {
    const fill = ['#E9B44C', '#C9CED3', '#D49A6A'][n - 1];
    const dark = ['#B07F1E', '#8D949B', '#93572C'][n - 1];
    return `<svg class="medal" viewBox="0 0 64 80" aria-hidden="true">
      <path d="M18 0h12l6 22h-12z" fill="#C2412D"/><path d="M34 0h12l-6 22h-12z" fill="#0B6E78"/>
      <circle cx="32" cy="50" r="26" fill="${dark}"/><circle cx="32" cy="50" r="21" fill="${fill}"/>
      <path d="M22 40a14 14 0 0 1 14-6" stroke="#fff" stroke-opacity=".7" stroke-width="4" fill="none" stroke-linecap="round"/>
      <text x="32" y="59" text-anchor="middle" font-family="Georgia, serif" font-size="24" font-weight="700" fill="#0F2A3D">${n}</text></svg>`;
  };

  // ---------- confetti ----------
  const canvas = document.getElementById('confetti');
  const ctx = canvas.getContext('2d');
  let bits = [];
  let raf = 0;
  function confetti() {
    const r = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = r.width * dpr;
    canvas.height = r.height * dpr;
    const cols = ['#E9B44C', '#FFE08A', '#C2412D', '#3FA7AE', '#FFFFFF', '#7A3E6E'];
    for (let i = 0; i < 220; i++) {
      bits.push({
        x: canvas.width * (0.5 + (Math.random() - 0.5) * 0.3),
        y: canvas.height * 0.55,
        vx: (Math.random() - 0.5) * 22 * dpr,
        vy: (-12 - Math.random() * 16) * dpr,
        g: 0.45 * dpr,
        w: (6 + Math.random() * 8) * dpr,
        h: (3 + Math.random() * 5) * dpr,
        a: Math.random() * 6.28,
        va: (Math.random() - 0.5) * 0.4,
        c: cols[(Math.random() * cols.length) | 0],
        life: 0,
      });
    }
    if (!raf) raf = requestAnimationFrame(tick);
  }
  function tick() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    bits = bits.filter((b) => b.y < canvas.height + 40 && b.life < 400);
    for (const b of bits) {
      b.life++;
      b.vy += b.g;
      b.vx *= 0.985;
      b.x += b.vx;
      b.y += b.vy;
      b.a += b.va;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.a);
      ctx.fillStyle = b.c;
      ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h * Math.abs(Math.cos(b.a * 2)) + 1);
      ctx.restore();
    }
    raf = bits.length ? requestAnimationFrame(tick) : 0;
  }

  // ---------- podium reveal ----------
  function podium(g, rows, outOf) {
    timers.splice(0).forEach(clearTimeout);
    bits = [];
    const steps = document.getElementById('steps');
    const announce = document.getElementById('announce');
    steps.innerHTML = [[2, 'p2'], [1, 'p1'], [3, 'p3']].map(([n, cls]) => {
      const r = rows[n - 1];
      return `<div class="step ${cls}${r ? '' : ' empty'}" data-n="${n}">
        ${r ? medal(n) : ''}
        <div class="who">${r ? esc(r.t.team) : 'Awaiting results'}</div>
        <div class="pts">${r ? `<b>${r.total}</b> / ${outOf}` : '&nbsp;'}</div>
        ${r && r.t.attendance != null ? `<div class="coming">${r.t.attendance} of ${r.t.staff || 50} staff coming</div>` : ''}
        <div class="block">${n}</div></div>`;
    }).join('');
    const on = (n) => { const s = steps.querySelector(`[data-n="${n}"]`); if (s) s.classList.add('on'); };
    const say = (t, pulse) => { announce.textContent = t; announce.classList.toggle('pulse', !!pulse); };
    if (!rows.length) { say(`No ${g.label} results yet`); [3, 2, 1].forEach(on); return; }
    const name = (n) => (rows[n - 1] ? rows[n - 1].t.team : '');
    say('In third place…', true);
    later(() => { on(3); say(name(3) ? `Third: ${name(3)}` : 'Third: nobody yet'); }, 1400);
    later(() => say('In second place…', true), 3200);
    later(() => { on(2); say(name(2) ? `Second: ${name(2)}` : 'Second: nobody yet'); }, 4600);
    later(() => say('And the winner is…', true), 6400);
    later(() => { on(1); say(`Winner: ${name(1)}`); confetti(); }, 8800);
    later(confetti, 9600);
  }

  // ---------- awards: most staff coming, most staff won over ----------
  function awards(rows) {
    const box = document.getElementById('awards');
    const withAtt = rows.filter((r) => r.t.attendance != null);
    if (!withAtt.length) { box.innerHTML = ''; return; }
    const best = (fn) => { const top = Math.max(...withAtt.map(fn)); return { top, who: withAtt.filter((r) => fn(r) === top).map((r) => r.t.team) }; };
    const att = best((r) => r.t.attendance);
    const won = best((r) => (r.t.won || []).length);
    const card = (title, value, who) => `<div class="award"><span class="award-title">${esc(title)}</span><span class="award-value">${esc(value)}</span><span class="award-who">${who.map(esc).join(' and ')}</span></div>`;
    box.innerHTML = card('Most staff coming', `${att.top} of ${withAtt[0].t.staff || 50}`, att.who) + card('Most staff won over', `${won.top} staff`, won.who);
  }

  // ---------- leaderboard and feedback ----------
  function board(g, rows, outOf) {
    const cls = (i) => `c${(i % 5) + 1}`;
    document.getElementById('lb').innerHTML = rows.length
      ? rows.map((r, i) => `<li class="r${r.rank}" style="animation-delay:${0.08 * i}s">
          <span class="rank">${r.rank}</span>
          <span class="name">${esc(r.t.team)}<small>${[r.t.chosen, r.t.attendance != null ? `${r.t.attendance} of ${r.t.staff || 50} coming` : ''].filter(Boolean).map(esc).join(' · ')}</small></span>
          <span class="total">${r.total}<small> / ${outOf}</small></span>
          <span class="bar">${g.criteria.map((c, j) => `<span class="${cls(j)}" data-w="${((Number(r.t.scores[c.key]) || 0) / outOf) * 100}" title="${esc(c.label)}: ${esc(r.t.scores[c.key])} / ${c.max}"></span>`).join('')}</span>
          <span class="crit">${g.criteria.map((c, j) => `<span><i class="${cls(j)}"></i>${esc(c.label)} ${esc(r.t.scores[c.key])}/${c.max}</span>`).join('')}</span>
        </li>`).join('')
      : `<li>No results yet for ${esc(g.label)}.</li>`;
    setTimeout(() => {
      document.querySelectorAll('.lb .bar span').forEach((s) => { s.style.width = s.dataset.w + '%'; });
    }, 300);

    document.getElementById('feedback').innerHTML = rows.length
      ? rows.map((r) => `<details class="card fb-card"><summary>${r.rank}. ${esc(r.t.team)} <span>${r.total} / ${outOf}</span></summary>
        <h3>Chosen idea</h3><p>${r.t.chosen ? esc(r.t.chosen) : '<span class="pend">not given</span>'}</p>
        ${r.t.attendance != null ? `<h3>Projected attendance</h3><p><strong>${r.t.attendance} of ${r.t.staff || 50}</strong> staff would come to this plan.</p>
        ${r.t.won && r.t.won.length ? `<h3>Staff won over (${r.t.won.length})</h3><p>${r.t.won.map((x) => esc(x.name)).join(', ')}</p>` : ''}
        ${r.t.lost && r.t.lost.length ? `<h3>Staff lost (${r.t.lost.length})</h3><ul>${r.t.lost.map((x) => `<li><strong>${esc(x.name)}</strong>, ${esc(x.department)}: ${esc(x.reason)}</li>`).join('')}</ul>` : ''}` : ''}
        <h3>Strongest point</h3><p>${esc(r.t.strongest)}</p>
        <h3>The change that would have gained most</h3><p>${esc(r.t.improve)}</p>
        ${r.t.errors && r.t.errors.length ? `<h3>Errors found</h3><ul>${r.t.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}
        </details>`).join('')
      : `<p class="note">Feedback appears here once ${esc(g.label)} work is marked.</p>`;
  }

  function show(id) {
    const g = D.groups.find((x) => x.id === id) || D.groups[0];
    current = g.id;
    document.querySelectorAll('[data-group]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.group === g.id)));
    const rows = rank(g);
    const outOf = g.criteria.reduce((a, c) => a + c.max, 0);
    podium(g, rows, outOf);
    awards(rows);
    board(g, rows, outOf);
  }

  document.querySelectorAll('[data-group]').forEach((b) => b.addEventListener('click', () => { location.hash = b.dataset.group; }));
  document.getElementById('replay').addEventListener('click', () => show(current));
  document.getElementById('fullscreen').addEventListener('click', () => {
    const st = document.getElementById('stage');
    if (document.fullscreenElement) document.exitFullscreen();
    else if (st.requestFullscreen) st.requestFullscreen().catch(() => {});
  });
  window.addEventListener('hashchange', () => show(location.hash.slice(1)));
  const first = D.groups.find((g) => g.id === location.hash.slice(1)) || D.groups.find((g) => g.teams.length) || D.groups[0];
  show(first.id);
})();

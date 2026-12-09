'use strict';
// Results page: ranks teams from content/results.json (embedded at build time),
// draws the podium, leaderboard and feedback cards. Ranking: criteria total plus pitch,
// ties broken by the first criterion, then the next. Equal on everything shares a rank.
(function () {
  const D = JSON.parse(document.getElementById('results-data').textContent);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const timers = [];

  function rank(g) {
    const rows = g.teams.map((t) => {
      const sub = g.criteria.reduce((a, c) => a + (Number(t.scores[c.key]) || 0), 0);
      const pitch = t.pitch == null ? null : Number(t.pitch);
      return { t, total: sub + (pitch || 0), pitch };
    });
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

  function show(id) {
    const g = D.groups.find((x) => x.id === id) || D.groups[0];
    document.querySelectorAll('[data-group]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.group === g.id)));
    timers.splice(0).forEach(clearTimeout);
    const rows = rank(g);
    const allPitch = rows.length > 0 && rows.every((r) => r.pitch != null);
    const outOf = allPitch ? 100 : 90;

    const steps = document.getElementById('steps');
    steps.innerHTML = [[2, 'p2'], [1, 'p1'], [3, 'p3']].map(([n, cls]) => {
      const r = rows[n - 1];
      return `<div class="step ${cls}${r ? '' : ' empty'}" data-n="${n}">
        <div class="who">${r ? esc(r.t.team) : 'Awaiting results'}</div>
        <div class="pts">${r ? `${r.total} / ${outOf}` : '&nbsp;'}</div>
        <div class="block">${n}</div></div>`;
    }).join('');
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    [3, 2, 1].forEach((n, i) => timers.push(setTimeout(() => {
      const s = steps.querySelector(`[data-n="${n}"]`);
      if (s) s.classList.add('on');
    }, reduce ? 0 : 300 + i * 1800)));

    const head = `<thead><tr><th>Rank</th><th>Team</th>${g.criteria.map((c) => `<th class="num">${esc(c.label)}<br>/${c.max}</th>`).join('')}<th class="num">Pitch<br>/10</th><th class="num">Total<br>/${outOf}</th></tr></thead>`;
    const body = rows.length
      ? rows.map((r) => `<tr><td class="rk">${r.rank}</td><td>${esc(r.t.team)}</td>${g.criteria.map((c) => `<td class="num">${esc(r.t.scores[c.key])}</td>`).join('')}<td class="num">${r.pitch == null ? '<span class="pend">pending</span>' : esc(r.pitch)}</td><td class="num tot">${r.total}</td></tr>`).join('')
      : `<tr><td colspan="${g.criteria.length + 4}">No results yet for ${esc(g.label)}.</td></tr>`;
    document.getElementById('board-table').innerHTML = head + `<tbody>${body}</tbody>`;
    document.getElementById('board-note').textContent = rows.length
      ? `${allPitch ? 'Totals include pitch marks.' : 'Totals are out of 90 until pitch marks are added.'} Ties go to the higher score on the first criterion, then the next.`
      : '';

    document.getElementById('feedback').innerHTML = rows.length
      ? rows.map((r) => `<details class="card fb-card"><summary>${r.rank}. ${esc(r.t.team)} <span>${r.total} / ${outOf}</span></summary>
        <h3>Strongest point</h3><p>${esc(r.t.strongest)}</p>
        <h3>The change that would have gained most</h3><p>${esc(r.t.improve)}</p>
        ${r.t.errors && r.t.errors.length ? `<h3>Errors found</h3><ul>${r.t.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}
        </details>`).join('')
      : `<p class="note">Feedback appears here once ${esc(g.label)} work is marked.</p>`;
  }

  document.querySelectorAll('[data-group]').forEach((b) => b.addEventListener('click', () => { location.hash = b.dataset.group; }));
  window.addEventListener('hashchange', () => show(location.hash.slice(1)));
  const first = D.groups.find((g) => g.id === location.hash.slice(1)) || D.groups.find((g) => g.teams.length) || D.groups[0];
  show(first.id);
})();

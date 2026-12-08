// Leaderboard for /dashboard/. Reads the teams saved by the scoring tool in this browser and
// redraws as soon as they change in another window (the browser's "storage" event), with a
// 3-second check as a backup.
(function () {
  'use strict';
  var KEY = 'crestwood-dashboard-v1';
  var board = document.getElementById('board');
  var awards = document.getElementById('awards');
  var empty = document.getElementById('empty');
  var countEl = document.getElementById('team-count');
  var last = '';

  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function money(n) { return '£' + Number(n).toLocaleString('en-GB', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }); }
  function read() { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } }
  function write(teams) { try { localStorage.setItem(KEY, JSON.stringify(teams)); } catch (e) {} render(true); }
  var PLACE = { local: 'Local', brighton: 'Brighton', london: 'London' };
  var TIME = { daytime: 'Daytime', evening: 'Evening', late: 'Late' };
  var MONTH = { Dec: 'December', Jan: 'January' };

  function award(title, team, value) {
    var d = el('div', 'award');
    d.appendChild(el('p', 'award-title', title));
    d.appendChild(el('p', 'award-team', team ? team.team : 'No one yet'));
    if (team) d.appendChild(el('p', 'award-value', value));
    return d;
  }
  function best(teams, fn, filter) {
    var pool = teams.filter(filter || function () { return true; });
    if (!pool.length) return null;
    return pool.reduce(function (a, b) { return fn(b) > fn(a) ? b : a; });
  }

  function render(force) {
    var raw = localStorage.getItem(KEY) || '';
    if (!force && raw === last) return;
    last = raw;
    var all = read();
    var isScored = function (t) { return t.scored !== false; };
    var scored = all.filter(isScored).sort(function (a, b) { return b.score - a.score; });
    var waiting = all.filter(function (t) { return !isScored(t); });
    countEl.textContent = all.length + (all.length === 1 ? ' team' : ' teams') + (waiting.length ? ', ' + scored.length + ' scored so far' : '');
    empty.hidden = all.length > 0;

    awards.textContent = '';
    var teams = scored;
    if (teams.length) {
      var t;
      t = best(teams, function (x) { return x.attendance; });
      awards.appendChild(award('Most staff coming', t, t && t.attendance + ' of 50'));
      t = best(teams, function (x) { return x.listened; });
      awards.appendChild(award('Listened to most staff', t, t && t.listened + ' staff'));
      t = best(teams, function (x) { return -x.perHead; }, function (x) { return x.net <= 2000 && x.attendance > 0; });
      awards.appendChild(award('Best value in budget', t, t && money(t.perHead) + ' a head'));
      t = best(teams, function (x) { return -x.lost; });
      awards.appendChild(award('Fewest staff lost', t, t && (t.lost === 0 ? 'No one' : t.lost + ' staff')));
    }

    board.textContent = '';
    teams.forEach(function (t, i) {
      var li = el('li', 'team' + (i === 0 ? ' first' : ''));
      li.appendChild(el('span', 'rank', String(i + 1)));

      var main = el('div', 'team-main');
      var head = el('div', 'team-head');
      head.appendChild(el('h2', 'team-name', t.team));
      head.appendChild(el('span', 'team-verdict', t.verdict));
      main.appendChild(head);
      var bar = el('div', 'team-bar');
      var fill = el('div', 'team-fill ' + (t.score >= 1400 ? 'good' : t.score >= 1000 ? 'mid' : 'bad'));
      fill.style.width = Math.max(0, Math.min(100, t.score / 20)) + '%';
      bar.appendChild(fill);
      main.appendChild(bar);
      var tags = el('div', 'team-tags');
      (t.places || []).forEach(function (p) { tags.appendChild(el('span', 'tag tag-' + p, PLACE[p] || p)); });
      (t.months || []).forEach(function (m) { tags.appendChild(el('span', 'tag', MONTH[m] || m)); });
      if ((t.days || []).length) tags.appendChild(el('span', 'tag', t.days.join(', ')));
      (t.times || []).forEach(function (x) { tags.appendChild(el('span', 'tag', TIME[x] || x)); });
      main.appendChild(tags);
      li.appendChild(main);

      var stats = el('dl', 'team-stats');
      function stat(label, value, cls) { stats.appendChild(el('dt', null, label)); stats.appendChild(el('dd', cls || null, value)); }
      stat('Coming', t.attendance + ' / 50');
      stat('Cost to Crestwood', money(t.net), t.net <= 2000 ? 'ok' : 'bad');
      stat('Per head', money(t.perHead), t.perHead <= 150 ? null : 'bad');
      stat('Listened to', t.listened + ' staff');
      stat('Lost', t.lost + ' staff', t.lost ? 'bad' : 'ok');
      li.appendChild(stats);

      var score = el('div', 'team-score');
      score.appendChild(el('span', 'team-points', t.score.toLocaleString('en-GB')));
      score.appendChild(el('span', 'team-of', '/ 2,000'));
      var rm = el('button', 'team-remove', 'Remove');
      rm.type = 'button';
      rm.setAttribute('aria-label', 'Remove ' + t.team);
      rm.addEventListener('click', function () {
        if (!confirm('Remove ' + t.team + ' from the dashboard?')) return;
        write(read().filter(function (x) { return x.team !== t.team; }));
      });
      score.appendChild(rm);
      li.appendChild(score);
      board.appendChild(li);
    });
    waiting.forEach(function (t) {
      var li = el('li', 'team waiting');
      li.appendChild(el('span', 'rank', ''));
      var main = el('div', 'team-main');
      var head = el('div', 'team-head');
      head.appendChild(el('h2', 'team-name', t.team));
      head.appendChild(el('span', 'team-verdict', 'Waiting to be scored'));
      main.appendChild(head);
      li.appendChild(main);
      board.appendChild(li);
    });
  }

  document.getElementById('clear-all').addEventListener('click', function () {
    if (!confirm('Remove every team from the dashboard?')) return;
    write([]);
  });
  document.getElementById('fullscreen').addEventListener('click', function () {
    var d = document.documentElement;
    if (document.fullscreenElement) document.exitFullscreen();
    else if (d.requestFullscreen) d.requestFullscreen().catch(function () {});
  });
  window.addEventListener('storage', function (e) { if (e.key === KEY || e.key === null) render(); });
  setInterval(render, 3000);
  render(true);
})();

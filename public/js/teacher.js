// Teacher controls: pack size, release and clear curveballs, run the timer.
(function () {
  var timerEl = document.querySelector('[data-teacher-timer]');
  var visibleBox = document.querySelector('[data-timer-visible]');
  var statusEl = document.querySelector('[data-status]');
  var packInputs = Array.prototype.slice.call(document.querySelectorAll('[data-pack-mode]'));
  var state = null;
  var received = 0;

  function fmt(ms) {
    var s = Math.ceil(ms / 1000);
    var m = Math.floor(s / 60);
    s = s % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  function render(s) {
    state = s;
    received = Date.now();
    document.querySelectorAll('.curveball').forEach(function (li) {
      var on = s.released.indexOf(li.dataset.id) !== -1;
      li.classList.toggle('is-released', on);
      li.querySelector('[data-state]').textContent = on ? 'Released' : 'Not released';
      li.querySelector('[data-release]').disabled = on;
    });
    visibleBox.checked = s.timer.visible;
    packInputs.forEach(function (r) { r.checked = r.value === s.pack; });
    tick();
  }

  function tick() {
    if (!state) return;
    var t = state.timer;
    var left = t.remainingMs - (t.running ? Date.now() - received : 0);
    left = Math.max(0, left);
    timerEl.textContent = left === 0 ? "Time's up" : fmt(left);
    timerEl.classList.toggle('running', t.running && left > 0);
  }

  function call(path, body) {
    statusEl.textContent = '';
    return fetch('/teacher/api/' + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
      credentials: 'same-origin'
    }).then(function (r) {
      if (!r.ok) throw new Error('Request failed');
      return r.json();
    }).then(render).catch(function (e) {
      statusEl.textContent = 'Could not reach the server. Try again.';
    });
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.release) call('release', { id: b.dataset.release });
    else if (b.hasAttribute('data-clear')) {
      if (confirm('Clear all released curveballs from student pages?')) call('clear', {});
    } else if (b.dataset.timer) call('timer', { action: b.dataset.timer });
  });

  packInputs.forEach(function (r) {
    r.addEventListener('change', function () { if (r.checked) call('pack', { mode: r.value }); });
  });

  visibleBox.addEventListener('change', function () {
    call('timer', { visible: visibleBox.checked });
  });

  call('state');
  setInterval(function () { call('state'); }, 10000);
  setInterval(tick, 500);
})();

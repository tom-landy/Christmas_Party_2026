// Teacher page: timer (60, 25 or 3 minutes), curveballs shown on the projector, and a full-screen projector view.
// Everything runs in this browser. The timer and shown updates are saved in localStorage,
// so a refresh or reopening the page on the same computer carries on where it was.
(function () {
  var KEY = 'crestwood-teacher-v1';
  var DEFAULT_MS = 60 * 60 * 1000;
  var timerEl = document.querySelector('[data-teacher-timer]');
  var view = document.querySelector('[data-present-view]');
  var viewTimer = document.querySelector('[data-present-timer]');
  var viewUpdates = document.querySelector('[data-present-updates]');
  var label = viewUpdates.dataset.label;

  var state = load();

  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY));
      if (s && typeof s.remaining === 'number') return s;
    } catch (e) {}
    return { remaining: DEFAULT_MS, length: DEFAULT_MS, running: false, startedAt: 0, shown: [] };
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
  }

  function left() {
    var ms = state.remaining - (state.running ? Date.now() - state.startedAt : 0);
    return Math.max(0, ms);
  }

  function fmt(ms) {
    var s = Math.ceil(ms / 1000);
    var m = Math.floor(s / 60);
    s = s % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  function tick() {
    var ms = left();
    if (state.running && ms === 0) {
      state.running = false;
      state.remaining = 0;
      save();
    }
    var text = ms === 0 ? "Time's up" : fmt(ms);
    timerEl.textContent = text;
    viewTimer.textContent = text;
    var running = state.running && ms > 0;
    timerEl.classList.toggle('running', running);
    view.classList.toggle('done', ms === 0);
  }

  function renderCurveballs() {
    document.querySelectorAll('.curveball').forEach(function (li) {
      var on = state.shown.indexOf(li.dataset.id) !== -1;
      li.classList.toggle('is-released', on);
      li.querySelector('[data-state]').textContent = on ? 'On the projector' : 'Not shown yet';
      li.querySelector('[data-show]').textContent = on ? 'Take off the projector' : 'Show on projector';
    });
    viewUpdates.textContent = '';
    state.shown.forEach(function (id) {
      var li = document.querySelector('.curveball[data-id="' + id + '"]');
      if (!li) return;
      var div = document.createElement('div');
      div.className = 'banner';
      var strong = document.createElement('strong');
      strong.textContent = label;
      var p = document.createElement('p');
      p.textContent = li.querySelector('[data-text]').textContent;
      div.appendChild(strong);
      div.appendChild(p);
      viewUpdates.appendChild(div);
    });
  }

  function openView() {
    view.hidden = false;
    document.body.classList.add('presenting');
    if (view.requestFullscreen) view.requestFullscreen().catch(function () {});
  }
  function closeView() {
    view.hidden = true;
    document.body.classList.remove('presenting');
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {});
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.timer === 'start' && !state.running && left() > 0) {
      state.running = true;
      state.startedAt = Date.now();
    } else if (b.dataset.timer === 'pause' && state.running) {
      state.remaining = left();
      state.running = false;
    } else if (b.dataset.timer === 'reset') {
      state.remaining = state.length || DEFAULT_MS;
      state.running = false;
    } else if (b.dataset.length) {
      state.length = Number(b.dataset.length) * 60 * 1000;
      state.remaining = state.length;
      state.running = false;
    } else if (b.dataset.show) {
      var i = state.shown.indexOf(b.dataset.show);
      if (i === -1) {
        state.shown.push(b.dataset.show);
        renderCurveballs();
        save();
        openView();
        return;
      }
      state.shown.splice(i, 1);
      renderCurveballs();
    } else if (b.hasAttribute('data-clear')) {
      state.shown = [];
      renderCurveballs();
    } else if (b.hasAttribute('data-present')) {
      openView();
    } else if (b.hasAttribute('data-present-close')) {
      closeView();
    } else {
      return;
    }
    save();
    tick();
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !view.hidden) closeView();
  });
  // Leaving full screen with the browser's own controls also closes the view.
  document.addEventListener('fullscreenchange', function () {
    if (!document.fullscreenElement && !view.hidden) closeView();
  });

  renderCurveballs();
  tick();
  setInterval(tick, 250);
})();

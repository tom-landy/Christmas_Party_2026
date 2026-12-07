// Polls for released curveballs and the shared timer every 10 seconds.
(function () {
  var audience = document.body.dataset.audience;
  if (!audience) return;
  var bannersEl = document.getElementById('banners');
  var timerEl = document.getElementById('timer');
  var timerValue = timerEl.querySelector('[data-timer-value]');
  var label = bannersEl.dataset.label;
  var lastKey = '';
  var timerState = null;
  var timerReceived = 0;

  function fmt(ms) {
    var s = Math.ceil(ms / 1000);
    var m = Math.floor(s / 60);
    s = s % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  function renderBanners(items) {
    var key = items.map(function (c) { return c.id; }).join(',');
    if (key === lastKey) return;
    lastKey = key;
    bannersEl.textContent = '';
    items.forEach(function (c) {
      var div = document.createElement('div');
      div.className = 'banner';
      div.setAttribute('role', 'alert');
      var strong = document.createElement('strong');
      strong.textContent = label;
      var p = document.createElement('p');
      p.textContent = c.text;
      div.appendChild(strong);
      div.appendChild(p);
      bannersEl.appendChild(div);
    });
  }

  function tick() {
    if (!timerState || !timerState.visible) {
      timerEl.hidden = true;
      return;
    }
    var left = timerState.remainingMs;
    if (timerState.running) left -= Date.now() - timerReceived;
    left = Math.max(0, left);
    timerEl.hidden = false;
    timerEl.classList.toggle('done', left === 0);
    timerValue.textContent = left === 0 ? "Time's up" : fmt(left);
  }

  function poll() {
    fetch('/api/curveballs?audience=' + encodeURIComponent(audience), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(renderBanners)
      .catch(function () {});
    fetch('/api/timer', { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (t) { timerState = t; timerReceived = Date.now(); tick(); })
      .catch(function () {});
  }

  poll();
  setInterval(poll, 10000);
  setInterval(tick, 1000);
})();

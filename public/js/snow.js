// Gentle falling snow on the home page. Purely decorative: it ignores clicks and is hidden
// from screen readers. A "Stop snow" button turns it off, and the choice is remembered.
// It runs even when the computer asks for reduced motion, because many school PCs have
// animations switched off centrally; the button is the way to stop it.
(function () {
  var KEY = 'crestwood-snow';
  var layer = null;

  function start() {
    layer = document.createElement('div');
    layer.className = 'snow';
    layer.setAttribute('aria-hidden', 'true');
    var count = window.innerWidth < 600 ? 35 : 70;
    for (var i = 0; i < count; i++) {
      var f = document.createElement('span');
      var size = 3 + Math.random() * 6;
      var fall = 9 + Math.random() * 12;
      f.style.left = Math.random() * 100 + '%';
      f.style.width = f.style.height = size + 'px';
      f.style.opacity = (0.45 + Math.random() * 0.5).toFixed(2);
      f.style.animationDuration = fall.toFixed(1) + 's, ' + (3 + Math.random() * 4).toFixed(1) + 's';
      // Negative delays so it is already snowing when the page opens.
      f.style.animationDelay = (-Math.random() * fall).toFixed(1) + 's, ' + (-Math.random() * 4).toFixed(1) + 's';
      layer.appendChild(f);
    }
    document.body.appendChild(layer);
  }

  function stop() {
    if (layer) layer.remove();
    layer = null;
  }

  var on = true;
  try { on = localStorage.getItem(KEY) !== 'off'; } catch (e) {}

  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'snow-toggle';
  function label() {
    btn.textContent = on ? 'Stop snow' : 'Let it snow';
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  btn.addEventListener('click', function () {
    on = !on;
    if (on) start(); else stop();
    try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch (e) {}
    label();
  });
  label();
  document.body.appendChild(btn);
  if (on) start();
})();

// Gentle falling snow on the home page. Purely decorative: it ignores clicks,
// is hidden from screen readers, and does nothing if the device asks for reduced motion.
(function () {
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var layer = document.createElement('div');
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
    // Negative delays so the screen is already snowing when the page opens.
    f.style.animationDelay = (-Math.random() * fall).toFixed(1) + 's, ' + (-Math.random() * 4).toFixed(1) + 's';
    layer.appendChild(f);
  }
  document.body.appendChild(layer);
})();

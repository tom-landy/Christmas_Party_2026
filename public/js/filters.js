// Chip filters and text search for comment and supplier cards (suppliers are grouped in category sections).
// Each chip group is single-select. Cards carry data-<group> attributes; a card marked "any" matches every choice.
(function () {
  var root = document.querySelector('[data-filter-root]');
  if (!root) return;
  var list = document.querySelector('[data-list]');
  var cards = Array.prototype.slice.call(list.querySelectorAll('.card'));
  var sections = Array.prototype.slice.call(list.querySelectorAll('[data-section]'));
  var countEl = root.querySelector('[data-count]');
  var emptyEl = document.querySelector('[data-empty]');
  var search = root.querySelector('input[type="search"]');
  var active = {};

  function toCamel(s) {
    return s.replace(/-([a-z])/g, function (m, c) { return c.toUpperCase(); });
  }

  function apply() {
    var q = search ? search.value.trim().toLowerCase() : '';
    var shown = 0;
    cards.forEach(function (card) {
      var ok = Object.keys(active).every(function (g) {
        var v = card.dataset[toCamel(g)];
        return !active[g] || v === active[g] || v === 'any';
      });
      if (ok && q) ok = (card.dataset.search || '').indexOf(q) !== -1;
      card.hidden = !ok;
      if (ok) shown++;
    });
    countEl.textContent = shown;
    // Hide a category section when none of its cards match, and update its count.
    sections.forEach(function (sec) {
      var n = sec.querySelectorAll('.card:not([hidden])').length;
      sec.hidden = n === 0;
      var c = sec.querySelector('[data-section-count]');
      if (c) c.textContent = n;
    });
    if (emptyEl) emptyEl.hidden = shown !== 0;
  }

  root.addEventListener('click', function (e) {
    var chip = e.target.closest('.chip');
    if (!chip) return;
    var group = chip.dataset.group;
    active[group] = chip.dataset.value;
    root.querySelectorAll('.chip[data-group="' + group + '"]').forEach(function (c) {
      c.setAttribute('aria-pressed', c === chip ? 'true' : 'false');
    });
    apply();
  });

  if (search) search.addEventListener('input', apply);
})();

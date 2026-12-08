// Planning sheet and "Don't forget" ticks on the task pages. Everything a team types is saved in
// this browser as they go, so a refresh or a closed tab loses nothing. On a shared computer the
// next class sees it until someone presses "Clear our answers".
(function () {
  'use strict';
  var sheet = document.querySelector('[data-sheet]');
  if (!sheet) return;
  var KEY = 'crestwood-sheet-' + sheet.dataset.sheet;
  var ROWS = 6;
  var status = document.getElementById('ws-status');
  var $$ = function (sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); };
  var data;

  function load() {
    try { data = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { data = {}; }
    data.f = data.f || {};
    data.c = data.c || {};
    data.k = data.k || {};
  }
  function save() {
    data.saved = Date.now();
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
      if (status) status.textContent = 'Saved on this computer.';
    } catch (e) {
      if (status) status.textContent = 'Could not save on this computer. Print or copy your work before you leave.';
    }
  }
  function grow(t) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 4 + 'px'; }

  function costRows(id) {
    var rows = data.c[id] || [];
    for (var i = 0; i < rows.length; i++) rows[i] = rows[i] || ['', '', '', ''];
    data.c[id] = rows;
    return rows;
  }
  function renderCosts(table) {
    var id = table.dataset.costs;
    var rows = costRows(id);
    while (rows.length < ROWS) rows.push(['', '', '', '']);
    var body = table.tBodies[0];
    body.textContent = '';
    rows.forEach(function (row, r) {
      var tr = document.createElement('tr');
      ['Supplier ID', 'What it is', 'Fixed or per person', 'Cost'].forEach(function (name, c) {
        var td = document.createElement('td');
        var input;
        if (c === 2) {
          input = document.createElement('select');
          ['', 'Fixed', 'Per person'].forEach(function (v) {
            var o = document.createElement('option');
            o.value = v;
            o.textContent = v || 'Choose';
            input.appendChild(o);
          });
        } else {
          input = document.createElement('input');
          input.type = 'text';
          input.autocomplete = 'off';
        }
        input.value = row[c] || '';
        input.setAttribute('aria-label', name + ', row ' + (r + 1));
        input.addEventListener(c === 2 ? 'change' : 'input', function () { row[c] = input.value; save(); });
        td.appendChild(input);
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
  }

  function fill() {
    $$('[data-save]').forEach(function (el) {
      el.value = data.f[el.dataset.save] || '';
      if (el.tagName === 'TEXTAREA') grow(el);
    });
    $$('[data-check]').forEach(function (cb) { cb.checked = !!data.k[cb.dataset.check]; });
    $$('[data-costs]').forEach(renderCosts);
  }

  // Plain text of the whole sheet, for pasting into slides or a document.
  function asText() {
    var out = [document.title.split('|')[0].trim(), ''];
    $$('.ws-part').forEach(function (part) {
      out.push(part.querySelector('legend').textContent.toUpperCase());
      part.querySelectorAll('.ws-field').forEach(function (f) {
        var label = f.querySelector('label, .ws-label').textContent;
        var table = f.querySelector('[data-costs]');
        if (table) {
          out.push(label + ':');
          var rows = costRows(table.dataset.costs).filter(function (r) { return r.join('').trim(); });
          if (!rows.length) out.push('  (none yet)');
          rows.forEach(function (r) {
            out.push('  ' + [r[0], r[1], r[2], r[3] ? '£' + r[3].replace(/^£/, '') : ''].filter(Boolean).join(' | '));
          });
        } else {
          var v = f.querySelector('[data-save]').value.trim();
          out.push(label);
          out.push((v || '(blank)').replace(/^/gm, '  '));
        }
      });
      out.push('');
    });
    return out.join('\n');
  }

  load();
  fill();

  $$('[data-save]').forEach(function (el) {
    el.addEventListener('input', function () {
      data.f[el.dataset.save] = el.value;
      if (el.tagName === 'TEXTAREA') grow(el);
      save();
    });
  });
  $$('[data-check]').forEach(function (cb) {
    cb.addEventListener('change', function () { data.k[cb.dataset.check] = cb.checked; save(); });
  });
  $$('[data-add-row]').forEach(function (b) {
    b.addEventListener('click', function () {
      var id = b.dataset.addRow;
      costRows(id).push(['', '', '', '']);
      var table = document.querySelector('[data-costs="' + id + '"]');
      renderCosts(table);
      save();
      var last = table.tBodies[0].lastElementChild;
      if (last) last.querySelector('input').focus();
    });
  });
  $$('[data-ws]').forEach(function (b) {
    b.addEventListener('click', function () {
      var what = b.dataset.ws;
      if (what === 'print') window.print();
      if (what === 'clear') {
        if (!confirm('Clear everything your team has written on this page, ticks included? This cannot be undone.')) return;
        data = { f: {}, c: {}, k: {} };
        save();
        fill();
        status.textContent = 'Cleared.';
      }
      if (what === 'copy') {
        var text = asText();
        var done = function () { status.textContent = 'Copied. Paste it into your slides or a document.'; };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text); done(); });
        } else { fallbackCopy(text); done(); }
      }
    });
  });
  function fallbackCopy(text) {
    var t = document.createElement('textarea');
    t.value = text;
    t.setAttribute('readonly', '');
    t.style.position = 'fixed';
    t.style.opacity = '0';
    document.body.appendChild(t);
    t.select();
    try { document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(t);
  }
  // Textareas only know their height once the page has laid out.
  window.addEventListener('load', function () { $$('textarea[data-save]').forEach(grow); });
})();

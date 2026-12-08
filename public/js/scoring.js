// Party scoring tool for the teacher (/scoring/).
// compute() is a pure function so it can be tested in Node; the rest wires up the page.
(function () {
  'use strict';

  var BUDGET = 2000;
  var CONTINGENCY_BUDGET = 1800;
  var HMRC_LIMIT = 150;
  var SURVEY_YES = 40;
  var STAFF = 50;
  var DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  // ---------- supplier helpers ----------

  function where(s) {
    var m = /^(Local|Brighton|London)\b/i.exec(s.category || '');
    return m ? m[1].toLowerCase() : '';
  }
  function isTransport(s) { return /^(Coaches|Trains)/i.test(s.category || ''); }
  function isFood(s) { return /^Food/i.test(s.category || ''); }
  function isActivity(s) {
    if (/activities/i.test(s.category || '')) return true;
    return /^Entertainment/i.test(s.category || '') && !/\b(DJ|disco|band)\b/i.test(s.supplier);
  }
  function text(s) { return [s.supplier, s.included, s.notes, s.price].join(' '); }

  // First £ figure in the price, e.g. "About £45 per person" -> 45. Editable on the page.
  function unitPrice(s) {
    var m = /£\s?([\d,]+(?:\.\d+)?)/.exec(s.price || '');
    return m ? Number(m[1].replace(/,/g, '')) : 0;
  }
  // A second price after "plus": a room hire is a fixed extra; anything else (e.g. "£12 entry plus £20 lunch") is per person.
  function plusPart(s) {
    var m = /plus (?:about )?£([\d,]+(?:\.\d+)?)\s*(room hire|hire)?/i.exec(s.price || '');
    if (!m) return null;
    return { amount: Number(m[1].replace(/,/g, '')), fixed: !!m[2] };
  }
  // Prices per person follow the attendance figure unless the teacher unticks it.
  function perPerson(s) {
    var plus = plusPart(s);
    return !isTransport(s) && (/per (person|adult|head)\b/i.test(s.price || '') || !!(plus && !plus.fixed));
  }
  // Starting values for a new line on the page.
  function newLine(s) {
    var plus = plusPart(s);
    var price = unitPrice(s);
    var line = { id: s.id, price: price, qty: 1, perPerson: perPerson(s), each: isTransport(s) ? seatsEach(s) : 0 };
    if (plus && plus.fixed) line.extra = plus.amount;
    else if (plus) line.price = price + plus.amount;
    return line;
  }
  // How many people one unit of a transport line carries.
  function seatsEach(s) {
    if (/extra/i.test(s.price || '')) return 0; // add-ons such as the wheelchair lift or late return
    var m = /(\d+)(?:-plus)?[- ]seat/i.exec(s.supplier + ' ' + s.included);
    if (m) return Number(m[1]);
    m = /up to (\d+) people per car/i.exec(s.notes || '');
    if (m) return Number(m[1]);
    if (/taxi/i.test(s.supplier) && !/per (person|journey)/i.test(s.price || '')) return 4;
    return 1;
  }
  function isTaxi(s) { return /taxi/i.test(s.supplier); }

  // ---------- the model ----------

  function compute(state, data) {
    var byId = {};
    data.suppliers.forEach(function (s) { byId[s.id] = s; });
    var lines = (state.lines || []).filter(function (l) { return byId[l.id]; });
    var chosen = lines.map(function (l) { return byId[l.id]; });
    var has = function (fn) { return chosen.some(fn); };
    var hasId = function (id) { return lines.some(function (l) { return l.id === id; }); };
    var p = state.policies || {};
    var days = state.days || [];
    var times = state.times || [];
    var months = state.months || [];

    var f = {};
    f.local = !!(state.where || {}).local || has(function (s) { return where(s) === 'local'; });
    f.brighton = !!(state.where || {}).brighton || has(function (s) { return where(s) === 'brighton'; });
    f.london = !!(state.where || {}).london || has(function (s) { return where(s) === 'london'; });
    f.inHouse = !!p.inHouse || has(function (s) { return /The Crestwood/.test(s.supplier); });
    f.caterer = has(isFood);
    f.ownKitchenCooks = f.inHouse && !f.caterer;
    f.daytime = times.indexOf('daytime') !== -1;
    f.evening = times.indexOf('evening') !== -1 || times.indexOf('late') !== -1;
    f.late = times.indexOf('late') !== -1;
    f.friSat = days.indexOf('Fri') !== -1 || days.indexOf('Sat') !== -1;
    f.thursday = days.indexOf('Thu') !== -1;
    f.weekend = days.indexOf('Sat') !== -1 || days.indexOf('Sun') !== -1;
    f.weeknightEvening = f.evening && (days.length === 0 || days.some(function (d) { return d !== 'Fri' && d !== 'Sat'; }));
    f.december = months.indexOf('Dec') !== -1;
    f.january = months.indexOf('Jan') !== -1;
    f.activity = has(isActivity);
    f.disco = has(function (s) { return /\b(DJ|disco)\b/i.test(text(s)); });
    f.shared = has(function (s) { return /\bshared\b/i.test(s.included + ' ' + s.notes); });
    f.over18 = !p.under18Sorted && has(function (s) { return /over[- ]?18|18\+/i.test(text(s)); });
    f.accessible = !!p.accessible || hasId('S45') || hasId('S81') || has(function (s) { return /wheelchair/i.test(s.supplier); });
    f.halal = !!p.halal || has(function (s) { return /halal/i.test(s.supplier); });
    f.vegan = !!p.vegan || has(function (s) { return /vegan/i.test(s.supplier); });
    f.allergen = !!p.allergen || has(function (s) { return /allergen/i.test(s.supplier); });
    f.healthy = !!p.healthy || f.vegan;
    f.freeBar = !!p.freeBar;
    f.tokens = has(function (s) { return /token/i.test(s.supplier); });
    f.partners = !!p.partners;
    f.contribution = Math.max(0, Number(state.contribution) || 0);
    f.dateEarly = !!p.dateEarly;
    f.agencyCover = !!p.agencyCover;
    f.shiftStaff = !!p.shiftStaff || has(function (s) { return /staff lunch|gift voucher|night team breakfast/i.test(s.supplier); });
    f.nightTeam = !!p.nightTeam || f.daytime || has(function (s) { return /night team breakfast/i.test(s.supplier); });
    f.nightCover = !!p.nightCover || has(function (s) { return /night cover/i.test(s.supplier); });
    f.voucher = has(function (s) { return /gift voucher/i.test(s.supplier); });
    f.mixedTables = !!p.mixedTables;
    f.alcoholPolicy = !!p.alcoholPolicy;
    f.namedManager = !!p.namedManager;
    f.toil = !!p.toil;
    f.lateStart = !!p.lateStart;

    // Comments are judged in two passes: attendance first (it drives transport), then the rest.
    var verdicts = {};
    function set(name, result, reason) { verdicts[name] = { result: result, reason: reason }; }

    // ---------- each staff comment, judged against the choices ----------
    // result: listened | ignored | lost (going, now won't come) | won (wasn't going, now will) | out (not coming anyway)

    function judge(transportOk) {
      verdicts = {};
      // Housekeeping
      if (f.daytime && !f.evening) set('Maria Kowalska', 'listened', 'Daytime event, so her team aren\'t up late before a 7am start.');
      else if (f.weeknightEvening && !f.lateStart) set('Maria Kowalska', 'ignored', 'Weeknight evening with no later start next morning. Half her team will leave by 9.');
      else set('Maria Kowalska', 'listened', 'Later start the morning after is sorted.');

      if (transportOk) set('Ana Ferreira', 'listened', 'There\'s transport home for everyone who needs it.');
      else set('Ana Ferreira', 'lost', 'Not enough transport home, and she doesn\'t drive.');

      if (f.london) set('Grace Okafor', 'lost', 'London means a whole day on a coach. She has two kids.');
      else if (f.late) set('Grace Okafor', 'ignored', 'Finishes after 11.30pm. She asked for a finish by 11.');
      else if (f.brighton && !f.local) set('Grace Okafor', 'ignored', 'Brighton, not local, though it finishes in time.');
      else set('Grace Okafor', 'listened', 'Local and finishing by 11.');

      if (f.dateEarly) set('Joanne Pitt', 'won', 'Date announced early enough to fit the rota, so she comes.');
      else set('Joanne Pitt', 'out', 'No early date announcement, so the rota is done and she passes again.');

      if (f.halal) set('Fatima Rahman', 'listened', 'Labelled halal food.');
      else set('Fatima Rahman', 'ignored', 'No labelled halal food. Crisps again.');

      if (f.london) set('Bogdan Ionescu', 'listened', 'London.');
      else set('Bogdan Ionescu', 'ignored', 'Not London.');

      if (f.dateEarly && f.agencyCover) set('Sue Hennessey', 'listened', 'Date by mid-December and agency cover booked.');
      else set('Sue Hennessey', 'ignored', (f.dateEarly ? '' : 'No date by mid-December. ') + (f.agencyCover ? '' : 'No agency cover booked.'));

      // Kitchen
      if (f.friSat) set('Callum Reid', 'lost', 'Friday or Saturday. The kitchen is cooking for other parties.');
      else if (f.ownKitchenCooks) set('Callum Reid', 'ignored', 'At the hotel with no outside caterer, so the kitchen cooks its own party.');
      else set('Callum Reid', 'listened', 'Not a Friday or Saturday, and someone else cooks.');

      if (f.inHouse) set('Priya Nair', 'ignored', 'At the hotel. The kitchen team won\'t switch off.');
      else set('Priya Nair', 'listened', 'Somewhere other than the hotel.');

      if (f.activity) set('Liam Doherty', 'listened', 'There\'s an activity, not just food and a DJ.');
      else set('Liam Doherty', 'ignored', 'No activity. A buffet and a DJ isn\'t a party.');

      if (f.over18) set('Jayden Morris', 'lost', 'Something chosen has an over-18 rule. He\'s 17.');
      else set('Jayden Morris', 'listened', 'Nothing he can\'t get into.');

      if (f.thursday) set('Tomasz Nowak', 'out', 'Thursday. He works his other job.');
      else if (days.length) set('Tomasz Nowak', 'won', 'Not a Thursday, so he can come.');
      else set('Tomasz Nowak', 'out', 'No day chosen yet.');

      if (f.allergen) set('Elena Petrova', 'listened', 'The caterer will meet her about her nut allergy.');
      else set('Elena Petrova', 'lost', 'Nobody will talk to her about her severe nut allergy. She won\'t risk it.');

      // Restaurant and Bar
      if (f.freeBar) set('Danny Clarke', 'ignored', 'Free bar. He said it\'s not worth the hassle.');
      else set('Danny Clarke', 'listened', f.tokens ? 'Drink tokens, no free bar.' : 'No free bar.');

      if (f.london) set('Chloe Bennett', 'listened', 'London.');
      else set('Chloe Bennett', 'ignored', 'Not London.');

      if (f.activity && !f.freeBar) set('Ahmed Hassan', 'listened', 'The activity is the main thing, not the bar.');
      else set('Ahmed Hassan', 'ignored', f.freeBar ? 'Free bar puts drinking at the centre.' : 'No activity, so the bar is the main thing.');

      if (f.partners) set('Megan Holt', 'listened', 'Partners can come.');
      else set('Megan Holt', 'ignored', 'No partners again.');

      if (f.contribution > 0) set('Sam Turner', 'lost', 'Staff pay £' + f.contribution.toFixed(2) + '. He\'s on 16 hours and won\'t pay.');
      else set('Sam Turner', 'listened', 'Free to attend.');

      if (f.shiftStaff) set('Rosa Martinez', 'listened', 'Staff working that night are looked after.');
      else set('Rosa Martinez', 'ignored', 'Nothing for the restaurant team working that night.');

      // Front of House
      if (f.shiftStaff) set('Oliver Grant', 'listened', 'Something for the staff on the desk.');
      else set('Oliver Grant', 'ignored', 'Nothing for the people covering reception.');

      if (f.january && !f.weekend) set('Hannah Liu', 'listened', 'A weekday in January.');
      else set('Hannah Liu', 'ignored', f.january ? 'January, but at a weekend.' : 'December, when everyone is skint.');

      if (f.accessible) set('Kwame Asante', 'listened', 'Wheelchair-accessible transport.');
      else set('Kwame Asante', 'lost', 'No lift on the coach and no accessible taxi.');

      if (f.mixedTables) set('Beth Collins', 'listened', 'Mixed departments at tables.');
      else set('Beth Collins', 'lost', 'No mixed seating, so she won\'t know anyone.');

      // Events and Conference
      if (f.shared || (f.inHouse && !f.activity)) set('Ravi Patel', 'ignored', f.shared ? 'A shared party night: what they sell to clients.' : 'Dinner at the hotel: what they sell to clients.');
      else set('Ravi Patel', 'listened', 'Something different from what they sell.');

      if (f.december && f.weekend) set('Lucy Shaw', 'lost', 'A December weekend. She\'s working a wedding.');
      else if (f.january) set('Lucy Shaw', 'listened', 'January.');
      else set('Lucy Shaw', 'ignored', 'December, their busiest month.');

      if (f.inHouse) set('Mark Fenwick', 'ignored', 'At the hotel, so the events team end up running it.');
      else set('Mark Fenwick', 'listened', 'Off-site, so he can be a guest.');

      // Night team
      if (f.nightTeam) set('Dariusz Zielinski', 'listened', f.daytime ? 'Daytime, so the night team can come.' : 'Something for the night team.');
      else set('Dariusz Zielinski', 'ignored', 'Evening only and nothing for the night team.');

      if (f.daytime) set('Kofi Mensah', 'won', 'A daytime event he can come to.');
      else set('Kofi Mensah', 'out', 'Evening only. He\'s working or asleep.');

      if (f.nightCover || f.daytime) set('Irene Walsh', 'listened', f.daytime ? 'Daytime, so no shift to swap.' : 'Night cover booked.');
      else set('Irene Walsh', 'lost', 'No night cover, so she can\'t swap her shift.');

      if (f.voucher) set('Paul Ricketts', 'out', 'Gets a voucher instead. Listened to, but not coming.');
      else set('Paul Ricketts', 'out', 'Not coming, and nothing offered instead.');

      // Maintenance
      if (f.toil) set('Steve Barker', 'listened', 'Day off in lieu for being on call.');
      else set('Steve Barker', 'ignored', 'On call with no day off in lieu.');

      if (f.london) set('Gary Mills', 'lost', 'London. Two hours each way on a coach.');
      else if (f.brighton && !f.local) set('Gary Mills', 'ignored', 'Brighton, over an hour on a coach.');
      else set('Gary Mills', 'listened', 'Local.');

      // Spa and Leisure
      if (f.healthy && f.activity) set('Jess Ward', 'listened', 'Healthy food and an activity.');
      else set('Jess Ward', 'ignored', (f.healthy ? '' : 'No healthy food option. ') + (f.activity ? '' : 'No activity.'));

      if (f.vegan) set('Nadia Karimi', 'listened', 'A proper vegan option.');
      else set('Nadia Karimi', 'ignored', 'No proper vegan option.');

      if (f.london) set('Tyler Brooks', 'listened', 'London.');
      else set('Tyler Brooks', 'ignored', 'Not London.');

      // Management and Admin
      // Fridays and Saturdays in December are fully booked: kitchen, restaurant and events staff are working.
      if (f.friSat && (f.december || !months.length)) {
        data.comments.forEach(function (c) {
          var v = verdicts[c.name];
          if (/^(Kitchen|Restaurant and Bar|Events and Conference)$/.test(c.department) && v && v.result !== 'out') {
            set(c.name, 'lost', 'A December Friday or Saturday: working the hotel\'s own weddings and parties.');
          }
        });
      }

      if (f.inHouse) set('James Whitfield', 'ignored', 'In the function room, losing a paying booking.');
      else set('James Whitfield', 'listened', 'The function room stays free to sell.');

      if (f.contribution > 0 && !f.dateEarly) set('Amira Haddad', 'ignored', 'Staff pay, but no early date. Payroll needs a month\'s notice and consent.');
      else set('Amira Haddad', 'listened', f.contribution > 0 ? 'Staff pay, with enough notice for payroll.' : 'Nobody pays, so nothing for payroll.');
    }

    // ---------- money ----------
    // Variable costs rise with each person (per-person prices and per-person tickets); everything else is fixed.
    function costs(attendance) {
      var total = 0, fixed = 0, variable = 0;
      var rows = lines.map(function (l) {
        var s = byId[l.id];
        var qty = l.perPerson ? attendance : Math.max(0, Number(l.qty) || 0);
        var price = Math.max(0, Number(l.price) || 0);
        var isVariable = !!l.perPerson || (isTransport(s) && /per (person|adult|head)/i.test(s.price || ''));
        var extra = Math.max(0, Number(l.extra) || 0); // fixed part of a two-part price, e.g. room hire
        var cost = price * qty + extra;
        total += cost;
        if (isVariable) { variable += price * qty; fixed += extra; } else fixed += cost;
        return { id: l.id, qty: qty, cost: cost, variable: isVariable, seats: isTransport(s) ? (Math.max(0, Number(l.qty) || 0) * Math.max(0, Number(l.each) || 0)) : 0 };
      });
      return { rows: rows, total: total, fixed: fixed, variable: variable };
    }

    function attendanceFrom() {
      var lost = 0, won = 0;
      Object.keys(verdicts).forEach(function (k) {
        if (verdicts[k].result === 'lost') lost++;
        if (verdicts[k].result === 'won') won++;
      });
      return Math.max(0, SURVEY_YES - lost + won);
    }

    // Pass 1: assume transport is fine, get attendance. Pass 2: check transport for that many.
    judge(true);
    var attendance = attendanceFrom();
    var seats = costs(attendance).rows.reduce(function (a, r) { return a + r.seats; }, 0);
    var ownWay = Math.max(0, Number(state.ownWay) || 0);
    var transportOk = seats + ownWay >= attendance && attendance > 0;
    judge(transportOk);
    attendance = attendanceFrom();
    seats = costs(attendance).rows.reduce(function (a, r) { return a + r.seats; }, 0);
    transportOk = seats + ownWay >= attendance && attendance > 0;
    var money = costs(attendance);
    var perHead = attendance ? money.total / attendance : 0;
    // Staff contributions come off what Crestwood pays. The HMRC test uses the full cost per head.
    var income = f.contribution * attendance;
    var net = money.total - income;

    // Helen and David judge the plan as a whole.
    var depts = {};
    data.comments.forEach(function (c) {
      var v = verdicts[c.name];
      if (v && (v.result === 'listened' || v.result === 'won')) depts[c.department] = true;
    });
    var deptCount = data.departments.filter(function (d) { return depts[d]; }).length;
    if (deptCount === data.departments.length) set('Helen Marsh', 'listened', 'Every department has at least one request met.');
    else set('Helen Marsh', 'ignored', 'Only ' + deptCount + ' of ' + data.departments.length + ' departments have a request met.');

    if (perHead > HMRC_LIMIT) set('David Okoye', 'ignored', 'Over the HMRC £150 per head limit.');
    else if (net > BUDGET) set('David Okoye', 'ignored', 'Over the £2,000 budget.');
    else if (net > CONTINGENCY_BUDGET) set('David Okoye', 'ignored', 'In budget, but less than £200 left as contingency.');
    else set('David Okoye', 'listened', 'In budget with a contingency, and under the HMRC limit.');

    if (f.alcoholPolicy && f.namedManager && transportOk) set('Claire Simmons', 'listened', 'Alcohol policy, named manager and transport home for all.');
    else set('Claire Simmons', 'ignored', [f.alcoholPolicy ? '' : 'No alcohol policy.', f.namedManager ? '' : 'No named manager.', transportOk ? '' : 'Not everyone has transport home.'].join(' ').trim());

    // ---------- lists ----------
    var lists = { listened: [], ignored: [], lost: [], out: [] };
    data.comments.forEach(function (c) {
      var v = verdicts[c.name];
      var entry = { name: c.name, role: c.role, department: c.department, reason: v ? v.reason : 'Not judged.' };
      if (!v) lists.ignored.push(entry);
      else if (v.result === 'won') { entry.won = true; lists.listened.push(entry); }
      else lists[v.result].push(entry);
    });

    // ---------- warnings ----------
    var warnings = [];
    if (!lines.length) warnings.push('No suppliers chosen yet.');
    if (f.friSat) warnings.push('Every Friday and Saturday in December is fully booked. Most kitchen, restaurant and events staff will be working.');
    if (perHead > HMRC_LIMIT) warnings.push('Over £150 per head: the whole cost becomes a taxable benefit for every attendee.');
    if (net > BUDGET) warnings.push('£' + fmt(net - BUDGET) + ' over the £2,000 budget' + (income ? ', even after staff contributions.' : '.'));
    if (!transportOk) warnings.push('Transport: ' + (seats + ownWay) + ' places for ' + attendance + ' people. ' + Math.max(0, attendance - seats - ownWay) + ' have no way there and back.');
    if (f.over18) warnings.push('Something chosen has an over-18 rule. Two kitchen apprentices are 17.');
    if (f.late && !hasId('S46') && has(function (s) { return /coach/i.test(s.supplier); })) warnings.push('Finishes after 11.30pm but no late-return supplement (S46) for the coach.');
    if (lines.some(function (l) { return byId[l.id] && isTaxi(byId[l.id]) && Number(l.each) > 8; })) warnings.push('A taxi is set to carry more than 8 people.');

    // ---------- score out of 2,000 ----------
    // Every part slides, so each extra person, pound and stakeholder moves the score.
    var judged = lists.listened.length + lists.ignored.length + lists.lost.length;
    var parts = [];
    var clamp = function (x) { return Math.max(0, Math.min(1, x)); };
    // Attendance: 20 or fewer scores nothing; 44 or more (the 40 who said yes plus a few won back) scores the lot.
    var attPts = Math.round(700 * clamp((attendance - 20) / 24));
    parts.push({ label: 'Attendance', pts: attPts, max: 700, note: attendance + ' of ' + STAFF + ' staff (40 said yes)' });
    var listenPts = judged ? Math.round(600 * lists.listened.length / judged) : 0;
    parts.push({ label: 'Staff listened to', pts: listenPts, max: 600, note: lists.listened.length + ' of ' + judged + ' with a request' });
    // Budget: full marks with £200 kept back; sliding down to 350 at exactly £2,000; then 35 points lost per £100 over.
    var budgetPts;
    if (!lines.length || perHead > HMRC_LIMIT) budgetPts = 0;
    else if (net <= CONTINGENCY_BUDGET) budgetPts = 500;
    else if (net <= BUDGET) budgetPts = Math.round(500 - 150 * (net - CONTINGENCY_BUDGET) / (BUDGET - CONTINGENCY_BUDGET));
    else budgetPts = Math.max(0, Math.round(350 - 0.35 * (net - BUDGET)));
    parts.push({ label: 'Budget', pts: budgetPts, max: 500, note: !lines.length ? 'no suppliers chosen yet' : perHead > HMRC_LIMIT ? 'over the HMRC £150 limit' : net <= CONTINGENCY_BUDGET ? 'in budget with £200+ contingency' : net <= BUDGET ? 'in budget, contingency under £200' : '£' + fmt(net - BUDGET) + ' over budget' });
    var care = 0;
    if (transportOk) care += 60;
    if (f.accessible) care += 40;
    if (f.alcoholPolicy && f.namedManager) care += 40;
    if (f.shiftStaff) care += 40;
    if (!f.over18) care += 20;
    parts.push({ label: 'Duty of care', pts: care, max: 200, note: 'transport 60, access 40, alcohol policy and manager 40, shift staff 40, under-18s 20' });
    var score = parts.reduce(function (a, x) { return a + x.pts; }, 0);
    var verdict = score >= 1700 ? 'Party of the year' : score >= 1400 ? 'A good night' : score >= 1000 ? 'Mixed reviews' : 'One to forget';

    return {
      flags: f, attendance: attendance, seats: seats, ownWay: ownWay, transportOk: transportOk,
      total: money.total, fixed: money.fixed, variable: money.variable, income: income, net: net, rows: money.rows, perHead: perHead, lists: lists, warnings: warnings,
      parts: parts, score: score, verdict: verdict,
    };
  }

  function fmt(n) {
    return Number(n).toLocaleString('en-GB', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
  }

  var api = { compute: compute, newLine: newLine, unitPrice: unitPrice, perPerson: perPerson, seatsEach: seatsEach, isTransport: isTransport, isTaxi: isTaxi };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  // ---------- page ----------

  var data = JSON.parse(document.getElementById('scoring-data').textContent);
  var byId = {};
  data.suppliers.forEach(function (s) { byId[s.id] = s; });
  var KEY = 'crestwood-scoring-v1';
  var blank = function () { return { team: '', months: [], days: [], times: [], where: {}, policies: {}, contribution: 0, ownWay: 0, lines: [] }; };
  var state;
  try { state = Object.assign(blank(), JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) { state = blank(); }

  var $ = function (sel) { return document.querySelector(sel); };
  var $$ = function (sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); };
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }

  // Restore inputs from state.
  function syncInputs() {
    $('#team').value = state.team || '';
    $$('[data-list-field]').forEach(function (b) {
      b.checked = (state[b.dataset.listField] || []).indexOf(b.value) !== -1;
    });
    $$('[data-where]').forEach(function (b) { b.checked = !!state.where[b.dataset.where]; });
    $$('[data-policy]').forEach(function (b) { b.checked = !!state.policies[b.dataset.policy]; });
    $('#contribution').value = state.contribution || '';
    $('#own-way').value = state.ownWay || '';
  }

  $$('[data-list-field]').forEach(function (b) {
    b.addEventListener('change', function () {
      var arr = state[b.dataset.listField] = (state[b.dataset.listField] || []).filter(function (v) { return v !== b.value; });
      if (b.checked) arr.push(b.value);
      update();
    });
  });
  $$('[data-where]').forEach(function (b) { b.addEventListener('change', function () { state.where[b.dataset.where] = b.checked; update(); }); });
  $$('[data-policy]').forEach(function (b) { b.addEventListener('change', function () { state.policies[b.dataset.policy] = b.checked; update(); }); });
  $('#team').addEventListener('input', function (e) { state.team = e.target.value; update(); });
  $('#contribution').addEventListener('input', function (e) { state.contribution = e.target.value; update(); });
  $('#own-way').addEventListener('input', function (e) { state.ownWay = e.target.value; update(); });

  // Supplier picker: location buttons, category buttons and search, grouped by category.
  var search = $('#pick-search');
  var pickList = $('#pick-list');
  var catsEl = $('#pick-cats');
  var pick = { where: '', cat: '' };
  var colourOf = {};
  (data.categories || []).forEach(function (c) { colourOf[c.name] = c.colour; });
  var catNames = (data.categories || []).map(function (c) { return c.name; });
  data.suppliers.forEach(function (s) { if (catNames.indexOf(s.category) === -1) catNames.push(s.category); });
  var locOf = function (cat) { var m = /^(Local|Brighton|London)\b/i.exec(cat); return m ? m[1].toLowerCase() : ''; };
  // A location shows its own categories plus the shared ones (transport, food, drinks and so on).
  var catVisible = function (cat) { return !pick.where || !locOf(cat) || locOf(cat) === pick.where; };

  function renderCats() {
    catsEl.textContent = '';
    var all = el('button', 'pick-cat', 'All categories');
    all.type = 'button';
    all.setAttribute('aria-pressed', pick.cat ? 'false' : 'true');
    all.addEventListener('click', function () { pick.cat = ''; renderCats(); renderPicker(); });
    catsEl.appendChild(all);
    catNames.forEach(function (name) {
      if (!catVisible(name)) return;
      var b = el('button', 'pick-cat', name);
      b.type = 'button';
      b.style.setProperty('--cat', colourOf[name] || '#4B5D6B');
      b.setAttribute('aria-pressed', pick.cat === name ? 'true' : 'false');
      b.addEventListener('click', function () { pick.cat = pick.cat === name ? '' : name; renderCats(); renderPicker(); });
      catsEl.appendChild(b);
    });
  }

  function renderPicker() {
    var q = search.value.trim().toLowerCase();
    pickList.textContent = '';
    var shown = 0;
    catNames.forEach(function (cat) {
      if (!catVisible(cat) || (pick.cat && pick.cat !== cat)) return;
      var items = data.suppliers.filter(function (s) {
        return s.category === cat && (!q || (s.id + ' ' + s.supplier + ' ' + s.location).toLowerCase().indexOf(q) !== -1);
      });
      if (!items.length) return;
      var head = el('li', 'pick-head', cat);
      head.style.setProperty('--cat', colourOf[cat] || '#4B5D6B');
      pickList.appendChild(head);
      items.forEach(function (s) {
        var added = state.lines.some(function (l) { return l.id === s.id; });
        var li = el('li', 'pick-item' + (added ? ' is-added' : ''));
        var b = el('button', 'pick-add', added ? 'Added' : 'Add');
        b.type = 'button';
        b.disabled = added;
        b.addEventListener('click', function () { addLine(s.id); });
        var info = el('div', 'pick-info');
        info.appendChild(el('strong', null, s.id + ' ' + s.supplier));
        info.appendChild(el('span', null, s.price + (s.location ? ' · ' + s.location : '')));
        li.appendChild(b);
        li.appendChild(info);
        pickList.appendChild(li);
        shown++;
      });
    });
    if (!shown) pickList.appendChild(el('li', 'pick-none', 'No suppliers match.'));
  }
  search.addEventListener('input', renderPicker);
  $$('[data-pick-where]').forEach(function (b) {
    b.addEventListener('click', function () {
      pick.where = b.dataset.pickWhere;
      if (pick.cat && !catVisible(pick.cat)) pick.cat = '';
      $$('[data-pick-where]').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
      renderCats();
      renderPicker();
    });
  });
  renderCats();

  function addLine(id) {
    var s = byId[id];
    state.lines.push(api.newLine(s));
    update();
    renderPicker();
  }

  function numInput(value, onChange, label, attrs) {
    var i = el('input');
    i.type = 'number';
    i.min = '0';
    i.step = 'any';
    i.value = value;
    i.setAttribute('aria-label', label);
    Object.keys(attrs || {}).forEach(function (k) { i.setAttribute(k, attrs[k]); });
    i.addEventListener('input', function () { onChange(i.value); });
    return i;
  }

  function renderLines(result) {
    var body = $('#lines');
    body.textContent = '';
    $('#lines-empty').hidden = state.lines.length > 0;
    state.lines.forEach(function (l, idx) {
      var s = byId[l.id];
      if (!s) return;
      var row = result.rows[idx] || { qty: 0, cost: 0, seats: 0 };
      var tr = el('tr');
      var name = el('td');
      name.appendChild(el('strong', null, s.id + ' '));
      name.appendChild(document.createTextNode(s.supplier));
      name.appendChild(el('span', 'line-price', s.price));
      tr.appendChild(name);

      var priceTd = el('td', 'num');
      priceTd.appendChild(numInput(l.price, function (v) { l.price = v; update(); }, 'Unit price for ' + s.supplier));
      tr.appendChild(priceTd);

      var qtyTd = el('td', 'num');
      if (api.isTransport(s)) {
        qtyTd.appendChild(numInput(l.qty, function (v) { l.qty = v; update(); }, 'How many for ' + s.supplier));
        var eachWrap = el('label', 'each');
        eachWrap.appendChild(document.createTextNode('people each '));
        eachWrap.appendChild(numInput(l.each, function (v) { l.each = v; update(); }, 'People carried by each one', api.isTaxi(s) ? { placeholder: '3 to 8' } : {}));
        qtyTd.appendChild(eachWrap);
        if (api.isTaxi(s)) qtyTd.appendChild(el('span', 'hint', 'A taxi holds 3 to 8'));
        qtyTd.appendChild(el('span', 'hint', 'Carries ' + row.seats));
      } else {
        var pp = el('label', 'pp');
        var cb = el('input');
        cb.type = 'checkbox';
        cb.checked = !!l.perPerson;
        cb.addEventListener('change', function () { l.perPerson = cb.checked; update(); });
        pp.appendChild(cb);
        pp.appendChild(document.createTextNode(' each person'));
        if (l.perPerson) qtyTd.appendChild(el('span', 'qty-auto', '× ' + result.attendance));
        else qtyTd.appendChild(numInput(l.qty, function (v) { l.qty = v; update(); }, 'Quantity for ' + s.supplier));
        qtyTd.appendChild(pp);
        if (l.extra != null) {
          var ex = el('label', 'each');
          ex.appendChild(document.createTextNode('plus fixed £ '));
          ex.appendChild(numInput(l.extra, function (v) { l.extra = v; update(); }, 'Fixed extra for ' + s.supplier));
          qtyTd.appendChild(ex);
        }
      }
      tr.appendChild(qtyTd);

      var costTd = el('td', 'num', '£' + fmt(Math.round(row.cost * 100) / 100));
      costTd.appendChild(el('span', 'kind ' + (row.variable ? 'kind-var' : 'kind-fixed'), row.variable ? 'variable' : 'fixed'));
      tr.appendChild(costTd);
      var rm = el('td');
      var b = el('button', 'line-remove', 'Remove');
      b.type = 'button';
      b.addEventListener('click', function () { state.lines.splice(idx, 1); update(); renderPicker(); });
      rm.appendChild(b);
      tr.appendChild(rm);
      body.appendChild(tr);
    });
  }

  function renderResults(r) {
    $('#score').textContent = r.score.toLocaleString('en-GB');
    $('#verdict').textContent = r.verdict;
    var meter = $('#score-meter');
    meter.style.width = (r.score / 20) + '%';
    meter.className = 'meter-fill ' + (r.score >= 1400 ? 'good' : r.score >= 1000 ? 'mid' : 'bad');
    $('#r-attendance').textContent = r.attendance + ' of 50';
    var money = function (n) { return '£' + fmt(Math.round(n * 100) / 100); };
    $('#b-fixed').textContent = money(r.fixed);
    $('#b-variable').textContent = money(r.variable);
    $('#b-variable-note').textContent = r.attendance ? money(r.variable / r.attendance) + ' per person × ' + r.attendance : '';
    $('#b-total').textContent = money(r.total);
    $('#b-income-row').hidden = !r.income;
    $('#b-income').textContent = '−' + money(r.income);
    $('#b-income-note').textContent = r.income ? money(r.flags.contribution) + ' × ' + r.attendance + ' staff' : '';
    $('#b-net').textContent = money(r.net);
    $('#b-left').textContent = r.net <= 2000 ? money(2000 - r.net) + ' left' : money(r.net - 2000) + ' over';
    $('#b-left').className = 'num ' + (r.net <= 2000 ? 'ok' : 'bad');
    $('#b-contingency').textContent = r.net <= 1800 ? 'Yes' : 'No';
    $('#b-contingency').className = 'num ' + (r.net <= 1800 ? 'ok' : 'bad');
    $('#b-perhead').textContent = money(r.perHead);
    $('#b-perhead').className = 'num ' + (r.perHead <= 150 ? 'ok' : 'bad');
    $('#r-transport').textContent = (r.seats + r.ownWay) + ' places for ' + r.attendance;
    $('#r-transport').className = r.transportOk ? 'ok' : 'bad';

    var parts = $('#parts');
    parts.textContent = '';
    r.parts.forEach(function (p) {
      var li = el('li');
      li.appendChild(el('span', 'part-label', p.label));
      li.appendChild(el('span', 'part-pts', p.pts + ' / ' + p.max));
      li.appendChild(el('span', 'part-note', p.note));
      parts.appendChild(li);
    });

    var w = $('#warnings');
    w.textContent = '';
    r.warnings.forEach(function (t) { w.appendChild(el('li', null, t)); });
    $('#warnings-box').hidden = r.warnings.length === 0;

    ['listened', 'ignored', 'lost', 'out'].forEach(function (k) {
      var ul = $('#list-' + k);
      ul.textContent = '';
      $('#count-' + k).textContent = r.lists[k].length;
      r.lists[k].forEach(function (p) {
        var li = el('li');
        var head = el('div', 'who');
        head.appendChild(el('strong', null, p.name));
        head.appendChild(el('span', null, ' ' + p.role + ', ' + p.department));
        if (p.won) head.appendChild(el('span', 'tag', 'Now coming'));
        li.appendChild(head);
        li.appendChild(el('p', null, p.reason));
        ul.appendChild(li);
      });
    });
  }

  function update() {
    var r = compute(state, data);
    renderLines(r);
    renderResults(r);
    save();
    if (typeof syncSaved === 'function') syncSaved(r);
  }

  // Clear the choices but keep the team, so a team on the dashboard stays linked.
  $('#reset').addEventListener('click', function () {
    var who = (state.team || '').trim();
    if (!confirm(who ? 'Clear every choice for ' + who + '?' : 'Clear every choice?')) return;
    state = Object.assign(blank(), { team: state.team, linked: state.linked });
    syncInputs();
    update();
    renderPicker();
  });
  $('#print').addEventListener('click', function () { window.print(); });
  // Wipe every saved team (the dashboard empties too) and the current form.
  $('#reset-all').addEventListener('click', function () {
    if (!confirm('Delete every saved team and clear the dashboard? This cannot be undone.')) return;
    try { localStorage.removeItem(DASH); } catch (e) {}
    state = blank();
    syncInputs();
    update();
    renderPicker();
    $('#save-status').textContent = 'All teams cleared.';
  });

  // ---------- teams and the dashboard (/dashboard/) ----------
  // Saved teams live in this browser. A dashboard open in another window updates as soon as
  // they change. state.linked names the saved team this form belongs to: every change to the
  // form, its name included, updates that team on the dashboard.
  var DASH = 'crestwood-dashboard-v1';
  function readTeams() {
    try { return JSON.parse(localStorage.getItem(DASH)) || []; } catch (e) { return []; }
  }
  function writeTeams(teams) {
    try { localStorage.setItem(DASH, JSON.stringify(teams)); } catch (e) {}
  }
  function findTeam(teams, name) {
    var at = -1;
    name = (name || '').trim().toLowerCase();
    teams.forEach(function (t, i) { if (t.team.toLowerCase() === name) at = i; });
    return at;
  }
  function entryFor(st, r) {
    return {
      team: st.team.trim(), saved: Date.now(), scored: st.lines.length > 0, score: r.score, verdict: r.verdict,
      attendance: r.attendance, total: Math.round(r.total * 100) / 100, net: Math.round(r.net * 100) / 100,
      perHead: Math.round(r.perHead * 100) / 100,
      listened: r.lists.listened.length, ignored: r.lists.ignored.length, lost: r.lists.lost.length,
      places: ['local', 'brighton', 'london'].filter(function (k) { return r.flags[k]; }),
      months: (st.months || []).slice(), days: (st.days || []).slice(), times: (st.times || []).slice(),
      parts: r.parts.map(function (p) { return { label: p.label, pts: p.pts, max: p.max }; }),
      problems: r.warnings.length,
      state: JSON.parse(JSON.stringify(st)),
    };
  }
  // Called after every change: keeps the linked team up to date, renaming it if the name changed.
  function syncSaved(r) {
    if (!state.linked) return;
    var teams = readTeams();
    var at = findTeam(teams, state.linked);
    if (at === -1) { state.linked = ''; save(); renderTabs(); return; }
    var name = (state.team || '').trim();
    var clash = findTeam(teams, name);
    if (!name || (clash !== -1 && clash !== at)) name = teams[at].team;
    var st = Object.assign({}, state, { team: name, linked: name });
    teams[at] = entryFor(st, r);
    writeTeams(teams);
    if (state.linked !== name) { state.linked = name; save(); }
    renderTabs();
  }
  function renderTabs() {
    var box = $('#team-tabs');
    var teams = readTeams();
    box.textContent = '';
    box.hidden = !teams.length;
    teams.forEach(function (t) {
      var b = el('button', 'team-tab');
      b.type = 'button';
      b.setAttribute('aria-pressed', state.linked && t.team.toLowerCase() === state.linked.toLowerCase() ? 'true' : 'false');
      b.appendChild(el('span', 'team-tab-name', t.team));
      b.appendChild(el('span', 'team-tab-score', t.scored === false ? 'not scored' : t.score.toLocaleString('en-GB')));
      b.addEventListener('click', function () { openTeam(t.team); });
      box.appendChild(b);
    });
  }
  function openTeam(name) {
    var teams = readTeams();
    var at = findTeam(teams, name);
    if (at === -1) return;
    state = Object.assign(blank(), teams[at].state, { team: teams[at].team, linked: teams[at].team });
    syncInputs();
    update();
    renderPicker();
    $('#save-status').textContent = 'Scoring ' + state.team + '. Changes update the dashboard live.';
  }
  $('#add-teams-btn').addEventListener('click', function () {
    var input = $('#add-teams');
    var names = input.value.split(/[,\n]/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (!names.length) { input.focus(); return; }
    var teams = readTeams();
    var added = [];
    names.forEach(function (n) {
      if (findTeam(teams, n) !== -1) return;
      var st = Object.assign(blank(), { team: n, linked: n });
      teams.push(entryFor(st, compute(st, data)));
      added.push(n);
    });
    writeTeams(teams);
    input.value = '';
    // Open the first new team unless the form is already busy with one.
    if (added.length && !state.linked && !state.lines.length) openTeam(added[0]);
    else renderTabs();
    $('#save-status').textContent = added.length
      ? 'Added ' + added.join(', ') + '. Click a team to score it.'
      : 'Those teams are already on the dashboard.';
  });
  $('#add-teams').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); $('#add-teams-btn').click(); }
  });
  $('#save-dash').addEventListener('click', function () {
    var name = (state.team || '').trim();
    if (!name) { $('#save-status').textContent = 'Give the team a name first.'; $('#team').focus(); return; }
    var teams = readTeams();
    var at = findTeam(teams, state.linked || name);
    if (at === -1) at = findTeam(teams, name);
    var clash = findTeam(teams, name);
    if (clash !== -1 && clash !== at) { $('#save-status').textContent = 'Another team is already called ' + teams[clash].team + '.'; return; }
    state.linked = name;
    var entry = entryFor(state, compute(state, data));
    if (at !== -1) teams[at] = entry; else teams.push(entry);
    writeTeams(teams);
    save();
    renderTabs();
    $('#save-status').textContent = name + ' is on the dashboard. Changes to this team now update it live.';
  });
  window.addEventListener('storage', function (e) { if (e.key === DASH) renderTabs(); });
  renderTabs();

  syncInputs();
  renderPicker();
  update();
})();

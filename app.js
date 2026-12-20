(function () {
  "use strict";

  var SESSION_SIZE = 20;
  var WRONG_PENALTY = 1 / 3; // giscorrectie bij 4 opties: fout = -1/(4-1)
  var LETTERS = ["A", "B", "C", "D"];
  var SEEN_KEY = "raz_seen_v1";

  var Q = (window.QUESTIONS || []).map(function (q, i) { q.id = i; return q; });
  var DELEN = window.DELEN || {};

  var $ = function (id) { return document.getElementById(id); };
  var screens = { start: $("screen-start"), quiz: $("screen-quiz"), result: $("screen-result") };

  var state = { session: [], idx: 0, selected: null, answered: false, feedback: true };

  // ---------- helpers ----------
  function shuffle(a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function show(name) {
    Object.keys(screens).forEach(function (k) { screens[k].hidden = k !== name; });
    window.scrollTo(0, 0);
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }
  function fmt(n) {
    var r = Math.round(n * 100) / 100;
    return String(r).replace(".", ",");
  }
  function loadSeen() {
    try { return JSON.parse(localStorage.getItem(SEEN_KEY) || "[]"); } catch (e) { return []; }
  }
  function saveSeen(ids) {
    try { localStorage.setItem(SEEN_KEY, JSON.stringify(ids)); } catch (e) { /* geen opslag: niet erg */ }
  }

  // ---------- start screen ----------
  function selectedParts() {
    return Array.prototype.slice.call(document.querySelectorAll("#part-list input:checked"))
      .map(function (el) { return Number(el.value); });
  }
  function renderParts() {
    var html = "";
    Object.keys(DELEN).forEach(function (d) {
      var cnt = Q.filter(function (q) { return q.d === Number(d); }).length;
      html += '<label class="part"><input type="checkbox" value="' + d + '" checked>' +
        '<span class="n">' + d + '</span><span>' + esc(DELEN[d]) + '</span>' +
        '<span class="cnt">' + cnt + '</span></label>';
    });
    $("part-list").innerHTML = html;
    $("part-list").addEventListener("change", updatePool);
    updatePool();
  }
  function updatePool() {
    var parts = selectedParts();
    var n = Q.filter(function (q) { return parts.indexOf(q.d) !== -1; }).length;
    $("pool-count").textContent = n + " vragen beschikbaar";
    $("btn-start").disabled = n === 0;
    $("start-hint").textContent = n === 0 ? "Kies minstens één deel." :
      (n < SESSION_SIZE ? "Er zijn maar " + n + " vragen in je selectie; de sessie telt er dus " + n + "." : "");
  }
  $("toggle-all").addEventListener("click", function () {
    var boxes = document.querySelectorAll("#part-list input");
    var allOn = Array.prototype.every.call(boxes, function (b) { return b.checked; });
    Array.prototype.forEach.call(boxes, function (b) { b.checked = !allOn; });
    updatePool();
  });

  // Kies vragen: eerst vragen die je nog niet (recent) zag, zodat je de hele bank doorloopt.
  function pickQuestions(pool, size) {
    var seen = loadSeen();
    var unseen = pool.filter(function (q) { return seen.indexOf(q.id) === -1; });
    var picked = shuffle(unseen).slice(0, size);
    if (picked.length < size) {
      var rest = shuffle(pool.filter(function (q) { return picked.indexOf(q) === -1; }));
      picked = picked.concat(rest.slice(0, size - picked.length));
      // alles gezien in deze selectie: begin opnieuw te tellen
      seen = seen.filter(function (id) { return !pool.some(function (q) { return q.id === id; }); });
    }
    saveSeen(seen.concat(picked.map(function (q) { return q.id; })));
    return shuffle(picked);
  }

  function startSession(questions) {
    state.feedback = $("opt-feedback").checked;
    state.session = questions.map(function (q) {
      var order = shuffle([0, 1, 2, 3]);
      return { q: q, order: order, correctPos: order.indexOf(0), answer: null }; // answer: positie of -1 (blanco)
    });
    state.idx = 0;
    show("quiz");
    renderQuestion();
  }

  $("btn-start").addEventListener("click", function () {
    var parts = selectedParts();
    var pool = Q.filter(function (q) { return parts.indexOf(q.d) !== -1; });
    startSession(pickQuestions(pool, SESSION_SIZE));
  });

  // ---------- quiz ----------
  function renderQuestion() {
    var item = state.session[state.idx];
    var total = state.session.length;
    state.selected = null;
    state.answered = false;

    $("q-counter").textContent = "Vraag " + (state.idx + 1) + " / " + total;
    $("progress-bar").style.width = (state.idx / total * 100) + "%";
    document.querySelector(".progress").setAttribute("aria-valuenow", state.idx);
    document.querySelector(".progress").setAttribute("aria-valuemax", total);
    $("q-part").textContent = "Deel " + item.q.d + " · " + (DELEN[item.q.d] || "");
    $("q-text").textContent = item.q.q;

    var html = "";
    item.order.forEach(function (optIdx, pos) {
      html += '<button type="button" class="opt" role="radio" aria-checked="false" data-pos="' + pos + '">' +
        '<span class="letter">' + LETTERS[pos] + '</span><span>' + esc(item.q.o[optIdx]) + '</span></button>';
    });
    $("q-options").innerHTML = html;
    $("q-feedback").hidden = true;
    $("q-feedback").className = "feedback";
    $("btn-confirm").hidden = false;
    $("btn-confirm").disabled = true;
    $("btn-blank").hidden = false;
    $("btn-next").hidden = true;
    $("btn-next").textContent = state.idx + 1 === total ? "Bekijk resultaat" : "Volgende vraag";
    $("q-text").focus({ preventScroll: true });
  }

  function choose(pos) {
    if (state.answered) return;
    state.selected = pos;
    Array.prototype.forEach.call(document.querySelectorAll("#q-options .opt"), function (b) {
      b.setAttribute("aria-checked", Number(b.dataset.pos) === pos ? "true" : "false");
    });
    $("btn-confirm").disabled = false;
  }

  $("q-options").addEventListener("click", function (e) {
    var b = e.target.closest(".opt");
    if (b) choose(Number(b.dataset.pos));
  });

  function submit(blank) {
    if (state.answered) return;
    if (!blank && state.selected === null) return;
    var item = state.session[state.idx];
    item.answer = blank ? -1 : state.selected;
    state.answered = true;

    if (!state.feedback) { next(); return; }

    var opts = document.querySelectorAll("#q-options .opt");
    Array.prototype.forEach.call(opts, function (b) {
      var p = Number(b.dataset.pos);
      b.disabled = true;
      if (p === item.correctPos) b.classList.add("correct");
      else if (p === item.answer) b.classList.add("wrong");
    });
    var fb = $("q-feedback");
    var correctTxt = LETTERS[item.correctPos] + ". " + item.q.o[0];
    if (item.answer === item.correctPos) {
      fb.className = "feedback ok";
      fb.innerHTML = "<strong>Juist! (+1)</strong>" + esc(item.q.u || "");
    } else if (item.answer === -1) {
      fb.className = "feedback neutral";
      fb.innerHTML = "<strong>Blanco (0). Het juiste antwoord: " + esc(correctTxt) + "</strong>" + esc(item.q.u || "");
    } else {
      fb.className = "feedback bad";
      fb.innerHTML = "<strong>Fout (−⅓). Het juiste antwoord: " + esc(correctTxt) + "</strong>" + esc(item.q.u || "");
    }
    fb.hidden = false;
    $("btn-confirm").hidden = true;
    $("btn-blank").hidden = true;
    $("btn-next").hidden = false;
    $("btn-next").focus();
  }

  function next() {
    if (state.idx + 1 < state.session.length) {
      state.idx++;
      renderQuestion();
    } else {
      showResult();
    }
  }

  $("btn-confirm").addEventListener("click", function () { submit(false); });
  $("btn-blank").addEventListener("click", function () { submit(true); });
  $("btn-next").addEventListener("click", next);
  $("btn-quit").addEventListener("click", function () {
    if (confirmQuit()) show("start");
  });
  function confirmQuit() {
    // eenvoudige bevestiging via de knoptekst i.p.v. een browserdialoog
    var b = $("btn-quit");
    if (b.dataset.armed === "1") { b.dataset.armed = ""; b.textContent = "Stoppen"; return true; }
    b.dataset.armed = "1"; b.textContent = "Zeker? Klik nog eens";
    setTimeout(function () { b.dataset.armed = ""; b.textContent = "Stoppen"; }, 3000);
    return false;
  }

  document.addEventListener("keydown", function (e) {
    if (screens.quiz.hidden || e.ctrlKey || e.metaKey || e.altKey) return;
    var k = e.key.toLowerCase();
    var map = { "1": 0, "2": 1, "3": 2, "4": 3, "a": 0, "b": 1, "c": 2, "d": 3 };
    if (!state.answered && k in map) { choose(map[k]); e.preventDefault(); }
    else if (!state.answered && k === "0") { submit(true); e.preventDefault(); }
    else if (k === "enter") {
      var t = e.target;
      if (t && t.tagName === "BUTTON" && screens.quiz.contains(t) && !t.hidden) return; // knop handelt Enter zelf af
      if (state.answered) next(); else submit(false);
      e.preventDefault();
    }
  });

  // ---------- result ----------
  function showResult() {
    var s = state.session, total = s.length;
    var good = 0, bad = 0, blank = 0, perPart = {};
    s.forEach(function (it) {
      var p = perPart[it.q.d] || (perPart[it.q.d] = { n: 0, good: 0, bad: 0 });
      p.n++;
      if (it.answer === it.correctPos) { good++; p.good++; }
      else if (it.answer === -1) { blank++; }
      else { bad++; p.bad++; }
    });
    var raw = good - bad * WRONG_PENALTY;
    var scaled = Math.max(0, raw) * (20 / total);

    $("r-score").textContent = fmt(Math.round(scaled * 10) / 10);
    var pass = scaled >= 10;
    $("r-verdict").textContent = pass ? "Geslaagd – goed gedaan!" : "Nog niet geslaagd – blijf oefenen.";
    $("r-verdict").className = "verdict " + (pass ? "pass" : "fail");
    $("r-good").textContent = good;
    $("r-bad").textContent = bad;
    $("r-blank").textContent = blank;
    $("r-raw").textContent = "Berekening: " + good + " juist − " + bad + " × ⅓ = " + fmt(raw) +
      " op " + total + (total !== 20 ? " (omgerekend naar /20)" : "") +
      ". Zonder giscorrectie: " + good + "/" + total + ".";

    var ph = "";
    Object.keys(perPart).sort().forEach(function (d) {
      var p = perPart[d];
      var pts = Math.max(0, p.good - p.bad * WRONG_PENALTY);
      var pct = Math.round(pts / p.n * 100);
      ph += '<div class="ps"><span class="lbl">Deel ' + d + ' · ' + esc(DELEN[d] || "") + '</span>' +
        '<span class="val">' + p.good + '/' + p.n + ' juist · ' + fmt(pts) + ' pt</span>' +
        '<span class="bar"><i style="width:' + pct + '%"></i></span></div>';
    });
    $("r-parts").innerHTML = ph;

    var rh = "";
    s.forEach(function (it) {
      var yourTxt, cls;
      if (it.answer === -1) { yourTxt = "Blanco"; cls = "neutral"; }
      else {
        yourTxt = LETTERS[it.answer] + ". " + it.q.o[it.order[it.answer]];
        cls = it.answer === it.correctPos ? "ok" : "bad";
      }
      rh += "<li><div class=\"rq\">" + esc(it.q.q) + "</div>" +
        '<div class="ra ' + cls + '">Jouw antwoord: ' + esc(yourTxt) + (cls === "ok" ? " ✓" : cls === "bad" ? " ✗" : "") + "</div>" +
        (cls !== "ok" ? '<div class="rc">Juist: ' + esc(LETTERS[it.correctPos] + ". " + it.q.o[0]) + "</div>" : "") +
        (it.q.u ? '<div class="ru">' + esc(it.q.u) + "</div>" : "") + "</li>";
    });
    $("r-review").innerHTML = rh;

    var retry = s.filter(function (it) { return it.answer !== it.correctPos; });
    $("btn-retry-wrong").hidden = retry.length === 0;
    $("btn-retry-wrong").textContent = "Foute en blanco vragen opnieuw (" + retry.length + ")";
    state.retry = retry.map(function (it) { return it.q; });

    $("progress-bar").style.width = "100%";
    show("result");
  }

  $("btn-again").addEventListener("click", function () { $("btn-start").click(); });
  $("btn-retry-wrong").addEventListener("click", function () { startSession(shuffle(state.retry)); });
  $("btn-home").addEventListener("click", function () { show("start"); });

  renderParts();
})();

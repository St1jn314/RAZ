// RAZ oefenvragen – app-logica. Hoofdstukken registreren zich via RAZ.hoofdstuk({...}).
var RAZ = (function () {
  "use strict";

  var SESSION_SIZE = 20;
  var WRONG_PENALTY = 1 / 3;          // giscorrectie bij 4 opties: fout = −1/(4−1)
  var LETTERS = ["A", "B", "C", "D"];
  var SEEN_KEY = "raz_seen_v2";       // { "6": [ids...] }
  var BEST_KEY = "raz_best_v1";       // { "6": 14.3 }

  var chapters = [];                  // {nr, titel, kort, delen, vragen}
  var state = { view: "start", ch: null, session: [], idx: 0, selected: null, answered: false, feedback: true, retry: [] };

  var $ = function (id) { return document.getElementById(id); };
  var views = {};

  // ---------- helpers ----------
  function shuffle(a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function fmt(n) { return String(Math.round(n * 100) / 100).replace(".", ","); }
  function load(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* geen opslag */ } }
  function getCh(nr) { return chapters.filter(function (c) { return c.nr === nr; })[0] || null; }

  function show(name) {
    state.view = name;
    Object.keys(views).forEach(function (k) { views[k].hidden = k !== name; });
    var ch = state.ch && getCh(state.ch);
    $("crumb").textContent = ch && name !== "start" ? "Hoofdstuk " + ch.nr + " · " + ch.titel : "Redder aan Zee";
    window.scrollTo(0, 0);
    snap();
  }

  // ---------- registratie ----------
  function hoofdstuk(def) {
    def.vragen.forEach(function (q, i) { q.id = i; });
    chapters.push(def);
    chapters.sort(function (a, b) { return a.nr - b.nr; });
  }

  // ---------- startpagina ----------
  function renderStart() {
    var total = chapters.reduce(function (s, c) { return s + c.vragen.length; }, 0);
    $("kpis").innerHTML =
      "<div><b>" + chapters.length + "</b>" + (chapters.length === 1 ? "hoofdstuk" : "hoofdstukken") + "</div>" +
      "<div><b>" + total + "</b>vragen</div><div><b>20</b>per sessie</div>";
    var best = load(BEST_KEY, {});
    $("chapters").innerHTML = chapters.map(function (c) {
      var b = best[c.nr];
      return '<button type="button" class="chap' + (b != null ? " best" : "") + '" data-nr="' + c.nr + '">' +
        '<span class="nr">Hoofdstuk ' + c.nr + '</span><span class="t">' + esc(c.titel) + '</span>' +
        '<span class="d">' + esc(c.kort || "") + '</span>' +
        '<span class="meta"><span>' + c.vragen.length + ' vragen</span><span>' + Object.keys(c.delen).length + ' delen</span>' +
        (b != null ? '<span class="b">Beste: ' + fmt(b) + '/20</span>' : "") + "</span></button>";
    }).join("") +
      '<div class="soon"><b>Meer hoofdstukken volgen</b><span>Nieuwe hoofdstukken verschijnen hier automatisch zodra ze zijn toegevoegd.</span></div>';
  }

  // ---------- hoofdstukpagina ----------
  function openChapter(nr) {
    var c = getCh(nr);
    if (!c) { location.hash = "start"; return; }
    state.ch = nr;
    $("ch-nr").textContent = c.nr;
    $("ch-title").textContent = c.titel;
    $("ch-sub").textContent = c.vragen.length + " vragen verdeeld over " + Object.keys(c.delen).length + " delen";
    $("part-list").innerHTML = Object.keys(c.delen).map(function (d) {
      var cnt = c.vragen.filter(function (q) { return q.d === Number(d); }).length;
      return '<label class="part"><input type="checkbox" id="deel-' + d + '" value="' + d + '" checked>' +
        '<span class="n">' + d + '</span><span>' + esc(c.delen[d]) + '</span><span class="cnt">' + cnt + "</span></label>";
    }).join("");
    updatePool();
    show("chapter");
  }
  function selectedParts() {
    return Array.prototype.map.call(document.querySelectorAll("#part-list input:checked"), function (el) { return Number(el.value); });
  }
  function pool() {
    var c = getCh(state.ch), parts = selectedParts();
    return c ? c.vragen.filter(function (q) { return parts.indexOf(q.d) !== -1; }) : [];
  }
  function updatePool() {
    var n = pool().length;
    $("pool-count").textContent = n + " vragen geselecteerd";
    $("btn-start").disabled = n === 0;
    $("btn-start").textContent = "Start " + Math.min(n, SESSION_SIZE) + " vragen";
    $("start-hint").textContent = n === 0 ? "Kies minstens één deel." : "";
  }

  // Eerst vragen die je nog niet zag, zodat je de hele bank doorloopt.
  function pickQuestions(list, size) {
    var all = load(SEEN_KEY, {}), seen = all[state.ch] || [];
    var unseen = list.filter(function (q) { return seen.indexOf(q.id) === -1; });
    var picked = shuffle(unseen).slice(0, size);
    if (picked.length < size) {
      picked = picked.concat(shuffle(list.filter(function (q) { return picked.indexOf(q) === -1; })).slice(0, size - picked.length));
      seen = seen.filter(function (id) { return !list.some(function (q) { return q.id === id; }); });
    }
    all[state.ch] = seen.concat(picked.map(function (q) { return q.id; }));
    save(SEEN_KEY, all);
    return shuffle(picked);
  }

  function startSession(questions) {
    state.feedback = $("opt-feedback").checked;
    state.session = questions.map(function (q) {
      var order = shuffle([0, 1, 2, 3]);
      return { q: q, order: order, correctPos: order.indexOf(0), answer: null };
    });
    state.idx = 0;
    show("quiz");
    renderQuestion();
  }

  // ---------- quiz ----------
  function renderDots() {
    $("dots").style.gridTemplateColumns = "repeat(" + state.session.length + ",minmax(0,1fr))";
    $("dots").innerHTML = state.session.map(function (it, i) {
      var c = "";
      if (i === state.idx && it.answer === null) c = "cur";
      else if (it.answer !== null) c = !state.feedback ? "done" : it.answer === -1 ? "nu" : it.answer === it.correctPos ? "ok" : "bad";
      return '<i class="' + c + '"></i>';
    }).join("");
  }

  function renderQuestion() {
    var item = state.session[state.idx], total = state.session.length, c = getCh(state.ch);
    state.selected = null; state.answered = false;
    $("q-counter").textContent = "Vraag " + (state.idx + 1) + " / " + total;
    $("q-part").textContent = "Deel " + item.q.d + " · " + (c.delen[item.q.d] || "");
    $("q-text").textContent = item.q.q;
    $("q-options").innerHTML = item.order.map(function (optIdx, pos) {
      return '<button type="button" class="opt" role="radio" aria-checked="false" data-pos="' + pos + '">' +
        '<span class="letter">' + LETTERS[pos] + "</span><span>" + esc(item.q.o[optIdx]) + "</span></button>";
    }).join("");
    var card = document.querySelector(".qcard"); card.style.animation = "none"; void card.offsetWidth; card.style.animation = "";
    $("q-feedback").hidden = true;
    $("btn-confirm").hidden = false; $("btn-confirm").disabled = true;
    $("btn-blank").hidden = false; $("btn-next").hidden = true;
    $("btn-next").textContent = state.idx + 1 === total ? "Bekijk resultaat" : "Volgende vraag";
    renderDots();
    $("q-text").focus({ preventScroll: true });
    snap();
  }

  function choose(pos) {
    if (state.answered) return;
    state.selected = pos;
    Array.prototype.forEach.call(document.querySelectorAll("#q-options .opt"), function (b) {
      b.setAttribute("aria-checked", Number(b.dataset.pos) === pos ? "true" : "false");
    });
    $("btn-confirm").disabled = false;
  }

  function submit(blank) {
    if (state.answered || (!blank && state.selected === null)) return;
    var item = state.session[state.idx];
    item.answer = blank ? -1 : state.selected;
    state.answered = true;
    renderDots();
    if (!state.feedback) { next(); return; }
    showFeedback(item);
    snap();
  }

  function showFeedback(item) {
    Array.prototype.forEach.call(document.querySelectorAll("#q-options .opt"), function (b) {
      var p = Number(b.dataset.pos);
      b.disabled = true;
      b.setAttribute("aria-checked", p === item.answer ? "true" : "false");
      if (p === item.correctPos) b.classList.add("correct");
      else if (p === item.answer) b.classList.add("wrong");
    });
    var fb = $("q-feedback"), right = LETTERS[item.correctPos] + ". " + item.q.o[0], head;
    if (item.answer === item.correctPos) { fb.className = "feedback ok"; head = "Juist! +1"; }
    else if (item.answer === -1) { fb.className = "feedback nu"; head = "Blanco, 0 punten. Juist was " + right; }
    else { fb.className = "feedback bad"; head = "Fout, −⅓. Juist was " + right; }
    fb.innerHTML = "<strong>" + esc(head) + "</strong>" + esc(item.q.u || "");
    fb.hidden = false;
    $("btn-confirm").hidden = true; $("btn-blank").hidden = true; $("btn-next").hidden = false;
    $("btn-next").focus({ preventScroll: true });
  }

  function next() {
    if (state.idx + 1 < state.session.length) { state.idx++; renderQuestion(); }
    else showResult();
  }

  // ---------- resultaat ----------
  function showResult() {
    var s = state.session, total = s.length, c = getCh(state.ch);
    var good = 0, bad = 0, blank = 0, per = {};
    s.forEach(function (it) {
      var p = per[it.q.d] || (per[it.q.d] = { n: 0, good: 0, bad: 0 });
      p.n++;
      if (it.answer === it.correctPos) { good++; p.good++; }
      else if (it.answer === -1) blank++;
      else { bad++; p.bad++; }
    });
    var raw = good - bad * WRONG_PENALTY;
    var score = Math.round(Math.max(0, raw) * (20 / total) * 10) / 10;

    show("result");
    $("r-score").textContent = fmt(score);
    requestAnimationFrame(function () { requestAnimationFrame(function () {
      $("r-arc").style.strokeDashoffset = String(327 * (1 - score / 20));
    }); });
    $("r-verdict").textContent = score >= 16 ? "Uitstekend, jij bent er klaar voor!" : score >= 10 ? "Geslaagd, goed gedaan!" : "Nog niet geslaagd, blijf oefenen.";
    $("r-good").textContent = good; $("r-bad").textContent = bad; $("r-blank").textContent = blank;
    $("r-raw").textContent = "Berekening: " + good + " juist − " + bad + " × ⅓ = " + fmt(raw) + " op " + total +
      (total !== 20 ? " (omgerekend naar /20)" : "") + ". Zonder giscorrectie: " + good + "/" + total + ".";

    $("r-parts").innerHTML = Object.keys(per).sort().map(function (d) {
      var p = per[d], pts = Math.max(0, p.good - p.bad * WRONG_PENALTY);
      return '<div class="ps"><span>Deel ' + d + " · " + esc(c.delen[d] || "") + '</span><span class="val">' + p.good + "/" + p.n +
        " juist · " + fmt(pts) + ' pt</span><span class="bar"><i style="width:' + Math.round(pts / p.n * 100) + '%"></i></span></div>';
    }).join("");

    $("r-review").innerHTML = s.map(function (it) {
      var cls, yours;
      if (it.answer === -1) { cls = "nu"; yours = "Blanco"; }
      else { cls = it.answer === it.correctPos ? "ok" : "bad"; yours = LETTERS[it.answer] + ". " + it.q.o[it.order[it.answer]]; }
      return '<li><div class="rq">' + esc(it.q.q) + '</div><div class="ra ' + cls + '">Jouw antwoord: ' + esc(yours) +
        (cls === "ok" ? " ✓" : cls === "bad" ? " ✗" : "") + "</div>" +
        (cls !== "ok" ? '<div class="rc">Juist: ' + esc(LETTERS[it.correctPos] + ". " + it.q.o[0]) + "</div>" : "") +
        (it.q.u ? '<div class="ru">' + esc(it.q.u) + "</div>" : "") + "</li>";
    }).join("");

    state.retry = s.filter(function (it) { return it.answer !== it.correctPos; }).map(function (it) { return it.q.id; });
    $("btn-retry-wrong").hidden = state.retry.length === 0;
    $("btn-retry-wrong").textContent = "Foute en blanco vragen opnieuw (" + state.retry.length + ")";

    if (total >= 10) {
      var best = load(BEST_KEY, {});
      if (best[state.ch] == null || score > best[state.ch]) { best[state.ch] = score; save(BEST_KEY, best); }
    }
  }

  // ---------- herladen zonder verlies (claude.hot) ----------
  function snap() {
    var h = window.claude && window.claude.hot;
    if (!h || !h.snapshot) return;
    h.snapshot(function () {
      return {
        view: state.view, ch: state.ch, idx: state.idx, feedback: state.feedback, answered: state.answered,
        parts: state.view === "chapter" ? selectedParts() : null,
        session: state.session.map(function (it) { return { id: it.q.id, order: it.order, answer: it.answer }; })
      };
    });
  }
  function restore(d) {
    if (!d || !d.view || d.view === "start" || !getCh(d.ch)) return false;
    var c = getCh(d.ch);
    openChapter(d.ch);
    if (d.parts) Array.prototype.forEach.call(document.querySelectorAll("#part-list input"), function (b) { b.checked = d.parts.indexOf(Number(b.value)) !== -1; });
    updatePool();
    $("opt-feedback").checked = d.feedback !== false;
    if (d.view === "chapter" || !d.session || !d.session.length) return true;
    state.feedback = d.feedback !== false;
    state.session = d.session.map(function (x) { return { q: c.vragen[x.id], order: x.order, correctPos: x.order.indexOf(0), answer: x.answer }; });
    if (d.view === "result") { showResult(); return true; }
    state.idx = d.idx || 0;
    show("quiz"); renderQuestion();
    var it = state.session[state.idx];
    if (it.answer !== null && state.feedback) { state.answered = true; showFeedback(it); }
    return true;
  }

  // ---------- routering ----------
  function route() {
    var m = /^#hoofdstuk-(\d+)$/.exec(location.hash);
    if (m && getCh(Number(m[1]))) { if (state.view === "start" || state.ch !== Number(m[1])) openChapter(Number(m[1])); }
    else if (state.view !== "start") { renderStart(); show("start"); }
  }

  // ---------- events ----------
  function bind() {
    ["start", "chapter", "quiz", "result"].forEach(function (v) { views[v] = $("v-" + v); });
    $("chapters").addEventListener("click", function (e) {
      var b = e.target.closest(".chap");
      if (b) location.hash = "hoofdstuk-" + b.dataset.nr;
    });
    $("back-start").addEventListener("click", function () { location.hash = "start"; });
    $("part-list").addEventListener("change", function () { updatePool(); snap(); });
    $("toggle-all").addEventListener("click", function () {
      var boxes = document.querySelectorAll("#part-list input");
      var allOn = Array.prototype.every.call(boxes, function (b) { return b.checked; });
      Array.prototype.forEach.call(boxes, function (b) { b.checked = !allOn; });
      updatePool(); snap();
    });
    $("opt-feedback").addEventListener("change", snap);
    $("btn-start").addEventListener("click", function () { startSession(pickQuestions(pool(), SESSION_SIZE)); });
    $("q-options").addEventListener("click", function (e) { var b = e.target.closest(".opt"); if (b) choose(Number(b.dataset.pos)); });
    $("btn-confirm").addEventListener("click", function () { submit(false); });
    $("btn-blank").addEventListener("click", function () { submit(true); });
    $("btn-next").addEventListener("click", next);
    $("btn-quit").addEventListener("click", function () {
      var b = this;
      if (b.dataset.armed) { b.dataset.armed = ""; b.textContent = "Stoppen"; show("chapter"); return; }
      b.dataset.armed = "1"; b.textContent = "Zeker? Klik nog eens";
      setTimeout(function () { b.dataset.armed = ""; b.textContent = "Stoppen"; }, 3000);
    });
    $("btn-again").addEventListener("click", function () { startSession(pickQuestions(pool(), SESSION_SIZE)); });
    $("btn-retry-wrong").addEventListener("click", function () {
      var c = getCh(state.ch);
      startSession(shuffle(state.retry.map(function (id) { return c.vragen[id]; })));
    });
    $("btn-home").addEventListener("click", function () { location.hash = "start"; });
    window.addEventListener("hashchange", route);

    document.addEventListener("keydown", function (e) {
      if (views.quiz.hidden || e.ctrlKey || e.metaKey || e.altKey) return;
      var k = e.key.toLowerCase(), map = { "1": 0, "2": 1, "3": 2, "4": 3, a: 0, b: 1, c: 2, d: 3 };
      if (!state.answered && k in map) { choose(map[k]); e.preventDefault(); }
      else if (!state.answered && k === "0") { submit(true); e.preventDefault(); }
      else if (k === "enter") {
        var t = e.target;
        if (t && t.tagName === "BUTTON" && views.quiz.contains(t) && !t.hidden) return;
        if (state.answered) next(); else submit(false);
        e.preventDefault();
      }
    });
  }

  function start() {
    bind();
    renderStart();
    var boot = function (d) { if (!restore(d)) route(); };
    var h = window.claude && window.claude.hot;
    if (h && h.ready) h.ready(boot); else boot(h && h.data);
  }

  return { hoofdstuk: hoofdstuk, start: start };
})();

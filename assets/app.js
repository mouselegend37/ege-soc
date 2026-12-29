/* ЕГЭ · Обществознание — личный кабинет */
(function () {
  "use strict";

  var SECTIONS = window.CODIFIER_SECTIONS || [];
  var VARIANTS = (window.VARIANTS || []).slice().sort(function (a, b) { return a.n - b.n; });
  var LESSONS = window.EGE_LESSONS || {};

  var ITEMS = [];
  var ITEM_BY_CODE = {};
  SECTIONS.forEach(function (sec) {
    (sec.items || []).forEach(function (it) {
      var full = Object.assign({}, it, {
        section: sec.id,
        sectionTitle: sec.title,
        sectionCode: sec.code
      });
      if (LESSONS[it.code]) full.lesson = Object.assign({ badge: "Разбор на примерах" }, LESSONS[it.code], it.lesson);
      ITEMS.push(full);
      ITEM_BY_CODE[full.code] = full;
    });
  });

  var TASKS = [];
  VARIANTS.forEach(function (v) {
    (v.part1 || []).forEach(function (t) { t.variant = v.n; t.part = 1; t.qid = "v" + v.n + "-" + t.num; TASKS.push(t); });
    (v.part2 || []).forEach(function (t) { t.variant = v.n; t.part = 2; t.qid = "v" + v.n + "-" + t.num; TASKS.push(t); });
  });
  var EXPLAIN = window.EXPLAIN || {};
  var CHARTS = window.CHARTS || {};
  var TASK_BY_ID = {};
  TASKS.forEach(function (t) { TASK_BY_ID[t.qid] = t; });

  var BLOCKS = SECTIONS.map(function (s) { return { id: s.id, title: s.title, short: s.short }; });
  var BLOCK_TITLE = {};
  BLOCKS.forEach(function (b) { BLOCK_TITLE[b.id] = b.title; });

  var KEY = "ege_soc_v2";
  var OLD_KEY = "ege_soc_cabinet_v1";

  var defaultState = {
    examDate: "2027-06-04",
    mode: "variant",
    variant: 1,
    part: 1,
    block: "human",
    cursors: {},
    answers: {},
    selfScores: {},
    openAnswers: {},
    favorites: [],
    notes: {},
    noteCode: "1.1",
    notesQuery: "",
    history: []
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function loadState() {
    var s = clone(defaultState);
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var saved = JSON.parse(raw);
        Object.keys(saved).forEach(function (k) { s[k] = saved[k]; });
      } else {
        var oldRaw = localStorage.getItem(OLD_KEY);
        if (oldRaw) {
          var old = JSON.parse(oldRaw);
          if (old && old.examDate) s.examDate = old.examDate;
        }
      }
    } catch (e) { /* localStorage недоступен — работаем в памяти */ }
    return s;
  }

  var state = loadState();
  /* ключи могли уточниться: пересчитываем верность сохранённых ответов */
  Object.keys(state.answers).forEach(function (qid) {
    var t = TASK_BY_ID[qid], a = state.answers[qid];
    if (t && a) a.correct = isRight(t, normalizeAnswer(a.given, t.ordered));
  });
  var saveTimer = null;
  function saveState(now) {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    if (now) { persist(); return; }
    saveTimer = setTimeout(persist, 180);
  }
  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  function plural(n, one, few, many) {
    var m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
    return many;
  }
  function toast(msg) {
    var t = $("toast");
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(t._timer);
    t._timer = setTimeout(function () { t.hidden = true; }, 2200);
  }

  function variantByN(n) {
    for (var i = 0; i < VARIANTS.length; i++) if (VARIANTS[i].n === n) return VARIANTS[i];
    return VARIANTS[0];
  }

  /* у спорных заданий засчитываем и ответ сборника, и ответ по содержанию */
  function doubtOf(t) { var i = EXPLAIN[t.qid]; return i && i.doubt; }
  function isRight(t, given) {
    var d = doubtOf(t);
    return given === normalizeAnswer(t.answer, t.ordered) || (!!d && given === normalizeAnswer(d.alt, t.ordered));
  }
  function normalizeAnswer(value, ordered) {
    var digits = String(value || "").replace(/\D+/g, "");
    if (!digits) return "";
    if (ordered) return digits;
    var seen = {}, out = [];
    for (var i = 0; i < digits.length; i++) {
      var ch = digits.charAt(i);
      if (!seen[ch]) { seen[ch] = true; out.push(ch); }
    }
    return out.sort().join("");
  }

  function currentKey() {
    if (state.mode === "block") return "block:" + state.block;
    return "variant:" + state.variant + ":part" + state.part;
  }

  function currentList() {
    if (state.mode === "block") {
      return TASKS.filter(function (t) { return t.part === 1 && t.block === state.block; });
    }
    var v = variantByN(state.variant);
    return state.part === 2 ? (v.part2 || []) : (v.part1 || []);
  }

  function currentTask() {
    var list = currentList();
    var idx = Math.min(state.cursors[currentKey()] || 0, Math.max(0, list.length - 1));
    state.cursors[currentKey()] = idx;
    return { list: list, idx: idx, task: list[idx] };
  }

  function partTwoList(list) { return !!(list[0] && list[0].part === 2); }
  function isOpenTask(t) { return t && t.part === 2; }

  /* ── Обратный отсчёт ─────────────────────────────────── */
  function renderCountdown() {
    var target = new Date(state.examDate + "T09:00:00");
    var now = new Date();
    var diff = Math.max(0, Math.ceil((target - now) / 86400000));
    var text = diff + " " + plural(diff, "день", "дня", "дней");
    $("daysLeft").textContent = text;
    $("examMini").textContent = "до ЕГЭ " + text;
    $("examDateLabel").textContent = target.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });
    $("examDateInput").value = state.examDate;
  }

  /* ── Отрисовка панели варианта ───────────────────────── */
  function renderPracticeHeader() {
    $("modeVariant").classList.toggle("active", state.mode === "variant");
    $("modeBlock").classList.toggle("active", state.mode === "block");
    $("partRow").hidden = state.mode !== "variant";
    $("blockSelect").hidden = state.mode !== "block";
    $("variantRow").hidden = state.mode !== "variant";

    $("part1").classList.toggle("active", state.part === 1);
    $("part2").classList.toggle("active", state.part === 2);

    var sel = $("blockSelect");
    if (!sel.options.length) {
      BLOCKS.forEach(function (b) {
        var o = document.createElement("option");
        o.value = b.id;
        o.textContent = b.title;
        sel.appendChild(o);
      });
    }
    sel.value = state.block;

    var row = $("variantRow");
    var rowScroll = row.scrollLeft;
    row.innerHTML = "";
    var curSet = variantByN(state.variant).set || 1;
    var sets = $("setRow");
    sets.hidden = state.mode !== "variant";
    sets.innerHTML = "";
    [[1, "Котова, Лискова · 30"], [2, "Новый сборник · 40"]].forEach(function (s) {
      var sb = el("button", "seg-btn" + (s[0] === curSet ? " active" : ""), s[1]);
      sb.type = "button";
      sb.addEventListener("click", function () {
        if (s[0] === curSet) return;
        var first = VARIANTS.filter(function (v) { return (v.set || 1) === s[0]; })[0];
        if (!first) return;
        state.variant = first.n;
        saveState();
        renderPractice();
      });
      sets.appendChild(sb);
    });
    VARIANTS.forEach(function (v) {
      if ((v.set || 1) !== curSet) return;
      var total = (v.part1 || []).length + (v.part2 || []).length;
      var done = 0;
      (v.part1 || []).forEach(function (t) { if (state.answers[t.qid]) done++; });
      (v.part2 || []).forEach(function (t) { if (state.selfScores[t.qid] != null) done++; });
      var b = el("button", "variant-chip" + (v.n === state.variant && state.mode === "variant" ? " active" : ""));
      b.type = "button";
      b.innerHTML = "В" + v.n + "<small>" + done + "/" + total + "</small>";
      b.addEventListener("click", function () {
        state.mode = "variant";
        state.variant = v.n;
        var key = currentKey();
        if (state.cursors[key] == null) state.cursors[key] = 0;
        saveState();
        renderPractice();
      });
      row.appendChild(b);
    });
    row.scrollLeft = rowScroll;
  }

  /* ── Карта заданий ───────────────────────────────────── */
  function renderSide() {
    var list = currentList();
    var key = currentKey();
    var cur = state.cursors[key] || 0;
    var map = $("qmap");
    map.innerHTML = "";
    var right = 0, answered = 0;

    list.forEach(function (t, i) {
      var b = el("button", "qmap-dot");
      b.type = "button";
      b.textContent = t.num;
      b.title = "№ " + t.num + " · " + (t.topic || "");
      if (t.part === 2) {
        if (state.selfScores[t.qid] != null) { b.classList.add("open"); answered++; }
      } else if (state.answers[t.qid]) {
        answered++;
        if (state.answers[t.qid].correct) { b.classList.add("right"); right++; } else b.classList.add("wrong");
      }
      if (i === cur) b.classList.add("current");
      b.addEventListener("click", function () {
        state.cursors[key] = i;
        saveState();
        renderQuestion();
      });
      map.appendChild(b);
    });

    var wrongCount = list.filter(function (t) { return state.answers[t.qid] && !state.answers[t.qid].correct; }).length;
    $("nextWrongBtn").hidden = !wrongCount || partTwoList(list);
    $("nextWrongBtn").textContent = "К следующей ошибке, всего " + wrongCount;

    var pct = list.length ? Math.round((answered / list.length) * 100) : 0;
    $("progressFill").style.width = pct + "%";
    $("progressPill").textContent = pct + "%";
    var partTwo = state.mode === "variant" && state.part === 2;
    $("progressText").textContent = answered + " из " + list.length + (partTwo ? " · оценено" : " · верно " + right);

    var today = new Date();
    var todayLabel = String(today.getDate()).padStart(2, "0") + "." + String(today.getMonth() + 1).padStart(2, "0");
    var todayItems = state.history.filter(function (h) { return h.date === todayLabel; });
    $("todayDone").textContent = todayItems.length;
    $("todayRight").textContent = todayItems.filter(function (h) { return h.correct; }).length;

    var stats = {};
    BLOCKS.forEach(function (b) { stats[b.id] = { n: 0, ok: 0 }; });
    state.history.forEach(function (h) {
      if (!stats[h.block]) return;
      stats[h.block].n++;
      if (h.correct) stats[h.block].ok++;
    });
    var weak = null;
    BLOCKS.forEach(function (b) {
      var s = stats[b.id];
      if (s.n < 2) return;
      var acc = s.ok / s.n;
      if (!weak || acc < weak.acc) weak = { title: b.short, acc: acc, n: s.n };
    });
    $("weakBlock").textContent = weak
      ? "Слабее всего: " + weak.title + " — " + Math.round(weak.acc * 100) + "% (" + weak.n + " попыток)"
      : "Реши 2–3 задания, чтобы увидеть слабый раздел.";
  }

  /* ── Задание ─────────────────────────────────────────── */
  function renderQuestion() {
    renderPracticeHeader();
    var cur = currentTask();
    var t = cur.task;
    if (!t) return;

    $("qBlock").textContent = BLOCK_TITLE[t.block] || t.block;
    $("qTopic").textContent = t.topic || "";
    $("qCounter").textContent = state.mode === "block"
      ? (cur.idx + 1) + " из " + cur.list.length
      : "№ " + t.num + " из " + (state.part === 2 ? 25 : 16);

    var isFav = state.favorites.indexOf(t.qid) >= 0;
    $("favBtn").textContent = isFav ? "★" : "☆";
    $("favBtn").classList.toggle("on", isFav);

    if (isOpenTask(t)) {
      $("qTextWrap").hidden = true;
      $("openWrap").hidden = false;
      renderOpenTask(t);
    } else {
      $("qTextWrap").hidden = false;
      $("openWrap").hidden = true;
      renderClosedTask(t);
    }
    renderSide();
  }

  /* Миниатюра графика, диаграммы или таблицы из задания */
  function renderChart(box, t) {
    var c = CHARTS[t.qid];
    if (c && box.dataset.qid === t.qid) return;
    box.dataset.qid = t.qid;
    box.innerHTML = "";
    box.hidden = !c;
    if (!c) return;
    var kind = { table: "Таблица", supply_demand: "График", pie: "Диаграмма", bar: "Диаграмма", line: "График" }[c.kind] || "Рисунок";
    var title = kind + " к заданию " + t.num;
    box.className = "chart chart--" + (c.kind === "supply_demand" ? "graph" : "wide");
    var b = el("button", "chart-btn");
    b.type = "button";
    b.setAttribute("aria-label", "Увеличить: " + title.toLowerCase());
    var img = document.createElement("img");
    img.src = c.src;
    img.width = c.w;
    img.height = c.h;
    img.alt = c.alt;
    b.appendChild(img);
    b.appendChild(el("span", "chart-zoom", "Увеличить"));
    b.addEventListener("click", function () { openScan(c.src, title, c.alt); });
    box.appendChild(b);
  }

  /* Категории второго столбца в заданиях на соответствие: «1) … 2) …» */
  function parseCategories(note) {
    var out = [], re = /(\d)\)\s*([^]*?)(?=[;,.]?\s*\d\)|$)/g, m;
    while ((m = re.exec(note || ""))) out.push({ n: m[1], text: m[2].replace(/[;,.\s]+$/, "") });
    return out;
  }

  var draft = {};   /* черновик ответа до проверки: qid -> строка или массив цифр */

  function letterCount(t) { return (t.items || []).length; }
  function draftArray(t) {
    if (!Array.isArray(draft[t.qid])) draft[t.qid] = [];
    return draft[t.qid];
  }
  function draftText(t) {
    if (!t.ordered) return draft[t.qid] || "";
    var arr = draftArray(t), s = "";
    for (var i = 0; i < letterCount(t); i++) s += arr[i] || "_";
    return s.replace(/_+$/, "");
  }

  function reasonNode(text) { return el("span", "why", text); }

  function renderClosedTask(t) {
    var prev = state.answers[t.qid];
    var info = EXPLAIN[t.qid];
    var why = {};
    if (info) info.why.forEach(function (w) { why[w[0]] = w[2]; });

    $("qText").textContent = t.prompt || "";
    renderChart($("qChart"), t);

    var cats = t.ordered ? parseCategories(t.note) : [];
    var note = $("qNote");
    note.innerHTML = "";
    note.hidden = !t.note;
    if (cats.length > 1) {
      var head = t.note.slice(0, t.note.indexOf("1)")).replace(/[:\s]+$/, "");
      if (head) note.appendChild(el("b", "q-note-head", head));
      cats.forEach(function (c) {
        var line = el("span", "cat");
        line.appendChild(el("b", "cat-n", c.n));
        line.appendChild(el("span", "", c.text));
        note.appendChild(line);
      });
    } else if (t.note) note.textContent = t.note;

    $("qHow").textContent = prev ? "" : t.ordered
      ? "Для каждой буквы нажми номер из списка."
      : "Нажимай на варианты, цифры подставятся в ответ сами.";
    $("qHow").hidden = !!prev;

    var box = $("qItems");
    box.innerHTML = "";
    (t.items || []).forEach(function (line, i) {
      box.appendChild(t.ordered ? matchRow(t, line, i, cats, prev, why) : choiceRow(t, line, prev, why));
    });

    var chart = CHARTS[t.qid];
    var page = (chart && chart.page) || t.image;
    $("qImageBtn").hidden = !page;
    $("qImageBtn").onclick = function () { openScan(page, "Задание " + t.num + " · страница сборника"); };

    var input = $("answerInput");
    input.value = prev ? prev.given : draftText(t);
    input.readOnly = !!prev;
    $("checkBtn").hidden = !!prev;
    $("retryBtn").hidden = !prev;
    $("nextBtn").className = "btn " + (prev ? "btn-primary" : "btn-soft");

    var fb = $("feedback");
    fb.hidden = !prev;
    fb.className = "feedback" + (prev ? (prev.correct ? " ok" : " bad") : "");
    if (prev) {
      $("fbTitle").textContent = prev.correct ? "Верно" : "Неверно, твой ответ " + prev.given;
      $("fbAnswer").textContent = t.answer;
      $("fbExplain").textContent = (info && info.idea) || t.explain || "";
      var doubt = doubtOf(t);
      $("fbDoubt").hidden = !doubt;
      if (doubt) {
        var other = normalizeAnswer(doubt.alt, t.ordered) !== normalizeAnswer(t.answer, t.ordered);
        $("fbDoubtTitle").textContent = other ? "Спорный ответ: в сборнике " + t.answer + ", по содержанию " + doubt.alt + ". Засчитываются оба." : "В задании есть спорный пункт.";
        $("fbDoubtText").textContent = doubt.text;
      }
    }
  }

  function choiceRow(t, line, prev, why) {
    var m = line.match(/^\s*(\d)\)\s*([^]*)$/);
    var d = m ? m[1] : "";
    var row = el(prev ? "div" : "button", "stmt choice");
    row.appendChild(el("span", "stmt-n", d));
    var body = el("span", "stmt-body");
    body.appendChild(el("span", "stmt-text", m ? m[2] : line));
    row.appendChild(body);

    if (!prev) {
      row.type = "button";
      var on = draftText(t).indexOf(d) >= 0;
      row.setAttribute("aria-pressed", on ? "true" : "false");
      row.addEventListener("click", function () { toggleDigit(t, d); });
      return row;
    }
    var inKey = t.answer.indexOf(d) >= 0, chosen = prev.given.indexOf(d) >= 0;
    var db = doubtOf(t);
    if (db && (db.alt.indexOf(d) >= 0) !== inKey) {
      row.classList.add("is-doubt");
      body.appendChild(el("span", "verdict", inKey ? "Спорно: в сборнике входит в ответ" : "Спорно: в сборнике не входит в ответ"));
      if (why[d]) body.appendChild(reasonNode(why[d]));
      return row;
    }
    var st = inKey ? (chosen ? "right" : "missed") : (chosen ? "wrong" : "off");
    row.classList.add("is-" + st);
    if (st !== "off") {
      body.appendChild(el("span", "verdict", { right: "Входит в ответ", missed: "Входит в ответ, ты пропустил", wrong: "Лишний вариант" }[st]));
    }
    if (why[d]) body.appendChild(reasonNode(why[d]));
    return row;
  }

  function matchRow(t, line, i, cats, prev, why) {
    var m = line.match(/^\s*([А-ЯЁA-Z])\)\s*([^]*)$/);
    var letter = m ? m[1] : String(i + 1);
    var row = el("div", "stmt match");
    row.appendChild(el("span", "stmt-n", letter));
    var body = el("span", "stmt-body");
    body.appendChild(el("span", "stmt-text", m ? m[2] : line));
    row.appendChild(body);

    if (!prev) {
      if (cats.length > 1) {
        var picks = el("span", "picks");
        picks.setAttribute("role", "group");
        picks.setAttribute("aria-label", "Ответ для буквы " + letter);
        cats.forEach(function (c) {
          var b = el("button", "pick", c.n);
          b.type = "button";
          b.title = c.text;
          b.setAttribute("aria-label", letter + ": " + c.n + ", " + c.text);
          b.setAttribute("aria-pressed", draftArray(t)[i] === c.n ? "true" : "false");
          b.addEventListener("click", function () { pickCategory(t, i, c.n); });
          picks.appendChild(b);
        });
        row.appendChild(picks);
      }
      return row;
    }
    var need = t.answer.charAt(i), got = prev.given.charAt(i);
    var db = doubtOf(t), alt = db ? db.alt.charAt(i) : need;
    var ok = need === got || alt === got;
    row.classList.add(ok ? "is-right" : "is-wrong");
    var cat = cats.filter(function (c) { return c.n === need; })[0];
    body.appendChild(el("span", "verdict",
      (ok ? "Верно: " : "Нужно ") + need + (cat ? ", " + cat.text : "") + (ok ? "" : got ? ". У тебя " + got : ". Пропущено")));
    if (alt !== need) {
      row.className = "stmt match is-doubt";
      body.lastChild.textContent = "Спорно: в сборнике " + need + ", по содержанию " + alt;
    }
    if (why[letter]) body.appendChild(reasonNode(why[letter]));
    return row;
  }

  function refocus(sel) {
    var n = $("qItems").querySelectorAll(sel.query)[sel.index];
    if (n) n.focus({ preventScroll: true });
  }
  function toggleDigit(t, d) {
    var cur = draftText(t);
    draft[t.qid] = normalizeAnswer(cur.indexOf(d) >= 0 ? cur.replace(d, "") : cur + d, false);
    var index = Array.prototype.indexOf.call($("qItems").children, document.activeElement);
    renderClosedTask(t);
    if (index >= 0) refocus({ query: ".choice", index: index });
  }
  function pickCategory(t, i, n) {
    var arr = draftArray(t);
    arr[i] = arr[i] === n ? undefined : n;
    var index = Array.prototype.indexOf.call($("qItems").querySelectorAll(".pick"), document.activeElement);
    renderClosedTask(t);
    if (index >= 0) refocus({ query: ".pick", index: index });
  }
  function typeAnswer(t, value) {
    if (t.ordered) {
      draft[t.qid] = value.replace(/[^\d_]/g, "").slice(0, letterCount(t)).split("").map(function (c) { return c === "_" ? undefined : c; });
      $("qItems").querySelectorAll(".match").forEach(function (row, i) {
        row.querySelectorAll(".pick").forEach(function (b) {
          b.setAttribute("aria-pressed", b.textContent === draft[t.qid][i] ? "true" : "false");
        });
      });
    } else {
      draft[t.qid] = normalizeAnswer(value, false);
      $("qItems").querySelectorAll(".choice").forEach(function (row) {
        row.setAttribute("aria-pressed", draft[t.qid].indexOf(row.firstChild.textContent) >= 0 ? "true" : "false");
      });
    }
  }
  function retryTask() {
    var t = currentTask().task;
    if (!t || isOpenTask(t)) return;
    delete state.answers[t.qid];
    delete draft[t.qid];
    saveState();
    renderQuestion();
    var first = $("qItems").querySelector("button");
    if (first) first.focus({ preventScroll: true });
  }
  function goNextWrong() {
    var cur = currentTask(), n = cur.list.length;
    for (var i = 1; i <= n; i++) {
      var k = (cur.idx + i) % n, a = state.answers[cur.list[k].qid];
      if (a && !a.correct) {
        state.cursors[currentKey()] = k;
        saveState();
        renderQuestion();
        $("questionCard").scrollIntoView({ block: "start" });
        return;
      }
    }
  }

  function renderOpenTask(t) {
    $("openPrompt").textContent = t.prompt || "";
    renderChart($("openChart"), t);
    var model = $("openModel");
    model.open = false;
    model.hidden = !t.model;
    $("openModelText").textContent = t.model || "";

    var hint = $("openHint");
    var list = (t.hint || []).map(function (h) { return "<li>" + esc(h) + "</li>"; }).join("");
    hint.innerHTML = "<b>Что должно быть в ответе</b>" + (list ? "<ul>" + list + "</ul>" : "");

    $("openAnswer").value = state.openAnswers[t.qid] || "";
    $("openSaved").textContent = state.openAnswers[t.qid] ? "Сохранено" : "";

    var score = state.selfScores[t.qid];
    $("selfScoreLabel").textContent = score != null ? "оценено: " + score + " из 3" : "не оценено";
    document.querySelectorAll(".score-btn").forEach(function (b) {
      b.classList.toggle("active", score != null && Number(b.dataset.score) === score);
    });

    var scans = $("openScans");
    scans.innerHTML = "";
    (t.scan || []).forEach(function (src) {
      var m = src.match(/p(\d+)\.(?:jpg|png)/);
      var b = el("button", "scan-thumb", m ? "Скан стр. " + m[1] : "Скан");
      b.type = "button";
      b.addEventListener("click", function () { openScan(src, "Задание " + t.num + " · скан страницы"); });
      scans.appendChild(b);
    });
  }

  /* ── Ответ и история ─────────────────────────────────── */
  function submitAnswer(e) {
    if (e) e.preventDefault();
    var cur = currentTask();
    var t = cur.task;
    if (!t) return;
    var given = normalizeAnswer($("answerInput").value, t.ordered);
    if (state.answers[t.qid]) return;
    if (!given) { toast(t.ordered ? "Выбери номер для каждой буквы" : "Выбери хотя бы один вариант"); return; }
    if (t.ordered && (given.length !== letterCount(t) || /_/.test($("answerInput").value))) {
      toast("Заполни все буквы: нужно " + letterCount(t) + " " + plural(letterCount(t), "цифра", "цифры", "цифр"));
      return;
    }
    var expected = normalizeAnswer(t.answer, t.ordered);
    var correct = isRight(t, given);

    state.answers[t.qid] = { given: given, correct: correct };

    var now = new Date();
    var date = String(now.getDate()).padStart(2, "0") + "." + String(now.getMonth() + 1).padStart(2, "0");
    var time = String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
    state.history.unshift({
      date: date, time: time,
      qid: t.qid, variant: t.variant, num: t.num,
      label: "В" + t.variant + " · №" + t.num + " · " + (t.topic || ""),
      block: t.block, given: given, expected: expected, correct: correct
    });
    state.history = state.history.slice(0, 200);

    delete draft[t.qid];
    saveState(true);
    renderQuestion();
    saveState();
    $("feedback").focus({ preventScroll: true });
    var top = $("feedback").getBoundingClientRect().top;
    if (top < 80 || top > window.innerHeight * 0.6) $("feedback").scrollIntoView({ block: "center" });
  }

  /* ── Модалка ─────────────────────────────────────────── */
  function openScan(src, title, alt) {
    openScan.trigger = document.activeElement;
    $("modalTitle").textContent = title || "Скан страницы";
    $("modalImage").alt = alt || $("modalTitle").textContent;
    $("modalImage").src = src;
    $("modal").hidden = false;
    $("modal").querySelector("button").focus();
    $("modal").querySelector(".modal-scroll").scrollTop = 0;
    document.body.style.overflow = "hidden";
  }
  function closeModal() {
    $("modal").hidden = true;
    $("modalImage").removeAttribute("src");
    document.body.style.overflow = "";
    if (openScan.trigger) openScan.trigger.focus({ preventScroll: true });
  }

  /* ── Конспекты ───────────────────────────────────────── */
  function norm(s) {
    return String(s || "").toLowerCase().replace(/ё/g, "е");
  }
  function lessonText(value) {
    if (typeof value === "string") return value;
    if (!value || typeof value !== "object") return "";
    return Object.keys(value).filter(function (key) { return key !== "sources" && key !== "tone"; })
      .map(function (key) { return lessonText(value[key]); }).join(" ");
  }
  function itemMatches(it, q) {
    if (!q) return true;
    if (!it.searchText) it.searchText = norm([it.code, it.label, it.title, it.def, lessonText(it.key), lessonText(it.traps), lessonText(it.terms), lessonText(it.lesson)].join(" "));
    return it.searchText.indexOf(q) >= 0;
  }

  function renderNotes() {
    var q = norm(state.notesQuery.trim());
    var found = ITEMS.filter(function (it) { return itemMatches(it, q); });
    if (found.length && !found.some(function (it) { return it.code === state.noteCode; })) state.noteCode = found[0].code;
    $("notesSearch").value = state.notesQuery;
    $("notesToggle").textContent = "Все темы · " + ITEMS.length;
    $("noteCard").hidden = !found.length;
    $("searchCount").textContent = q ? found.length + " из " + ITEMS.length : "";

    var nav = $("notesNav");
    nav.innerHTML = "";
    SECTIONS.forEach(function (sec) {
      var list = (sec.items || []).filter(function (it) { return itemMatches(ITEM_BY_CODE[it.code], q); });
      if (!list.length) return;
      var wrap = el("div", "nav-section");
      wrap.appendChild(el("div", "nav-section-head", sec.code + " · " + sec.short));
      var items = el("div", "nav-items");
      list.forEach(function (raw) {
        var it = ITEM_BY_CODE[raw.code];
        var b = el("button", "nav-item" + (it.code === state.noteCode ? " active" : ""));
        b.type = "button";
        b.innerHTML = "<span>" + esc(it.code) + "</span>" + esc(it.label);
        if (it.lesson) b.appendChild(el("small", "nav-interactive", "Разбор"));
        if (it.code === state.noteCode) b.setAttribute("aria-current", "page");
        b.addEventListener("click", function () {
          selectNote(it.code);
        });
        items.appendChild(b);
      });
      wrap.appendChild(items);
      nav.appendChild(wrap);
    });

    if (!found.length) {
      nav.innerHTML = '<p class="muted small" style="padding:10px">Ничего не нашлось. Попробуй другое слово.</p>';
    }

    if ($("view-notes").classList.contains("active")) history.replaceState(null, "", "#notes/" + state.noteCode);
    renderNoteCard();
  }

  function renderNoteCard() {
    var it = ITEM_BY_CODE[state.noteCode] || ITEMS[0];
    if (!it) return;
    $("noteCode").textContent = it.code;
    $("noteSection").textContent = it.sectionTitle;
    $("noteTitle").textContent = it.label;
    $("noteDef").textContent = it.def || "";

    var key = $("noteKey");
    key.innerHTML = "";
    (it.key || []).forEach(function (line) { key.appendChild(el("li", null, line)); });

    var traps = $("noteTraps");
    traps.innerHTML = "";
    var hasTraps = (it.traps || []).length > 0;
    $("noteTrapsWrap").hidden = !hasTraps;
    (it.traps || []).forEach(function (line) { traps.appendChild(el("li", null, line)); });

    var terms = $("noteTerms");
    terms.innerHTML = "";
    (it.terms || []).forEach(function (pair) {
      var chip = el("span", "term");
      chip.innerHTML = "<b>" + esc(pair[0]) + "</b> — <span>" + esc(pair[1]) + "</span>";
      terms.appendChild(chip);
    });
    $("noteTerms").previousElementSibling.hidden = !(it.terms || []).length;
    terms.hidden = !(it.terms || []).length;

    renderLesson(it);
    $("personalNote").value = state.notes[it.code] || "";
    $("noteSaved").textContent = "";
  }

  function renderLesson(it) {
    var host = $("noteLesson");
    if (host.dataset.code === it.code) return;
    host.dataset.code = it.code;
    var lesson = it.lesson;
    host.innerHTML = "";
    host.hidden = !lesson;
    if (!lesson) return;

    var hero = el("div", "lesson-hero" + (lesson.map ? " lesson-world" : "") + (lesson.art ? "" : " lesson-no-art"));
    if (lesson.art) {
      var art = el("img", "lesson-art");
      art.src = lesson.art;
      art.alt = "";
      art.setAttribute("aria-hidden", "true");
      hero.appendChild(art);
    }
    hero.appendChild(el("h3", "lesson-badge", lesson.badge));
    hero.appendChild(el("p", "lesson-lead", lesson.lead || ""));
    var jump = el("button", "lesson-jump", "К самопроверке ↓");
    jump.type = "button";
    jump.onclick = function () {
      host.querySelector(".lesson-option").focus({preventScroll:true});
      host.querySelector(".lesson-quiz-section").scrollIntoView({block:"start"});
    };
    if ((lesson.quiz || []).length) hero.appendChild(jump);
    host.appendChild(hero);

    function section(title, cls) {
      var node = el("section", "lesson-section" + (cls ? " " + cls : ""));
      node.appendChild(el("h3", "lesson-heading", title));
      host.appendChild(node);
      return node;
    }
    function detailsGrid(title, rows, cls, intro) {
      if (!rows || !rows.length) return;
      var wrap = section(title, cls || "");
      if (intro) wrap.appendChild(el("p", "lesson-intro", intro));
      var grid = el("div", "lesson-details-grid");
      rows.forEach(function (row, index) {
        var card = el("details", "lesson-detail");
        var summary = el("summary", "lesson-summary");
        summary.appendChild(el("span", "lesson-step", row.step || String(index + 1).padStart(2, "0")));
        summary.appendChild(el("span", "lesson-card-title", row.title || ""));
        card.appendChild(summary);
        card.appendChild(el("p", "lesson-card-copy", row.text || ""));
        if (row.tag) summary.querySelector(".lesson-card-title").appendChild(el("small", "lesson-tag", row.tag));
        grid.appendChild(card);
      });
      wrap.appendChild(grid);
    }

    if (lesson.compare && lesson.compare.length) {
      var compare = section(lesson.compareTitle || "Сравни", "lesson-compare-section");
      var columns = el("div", "lesson-compare");
      lesson.compare.forEach(function (side) {
        var card = el("section", "lesson-pillar lesson-pillar--" + (side.tone === "pink" ? "pink" : "blue"));
        card.appendChild(el("span", "lesson-eyebrow", side.subtitle || ""));
        card.appendChild(el("h4", "lesson-pillar-title", side.title || ""));
        var list = el("ul", "lesson-points");
        (side.points || []).forEach(function (point) { list.appendChild(el("li", null, point)); });
        card.appendChild(list);
        columns.appendChild(card);
      });
      compare.appendChild(columns);
      var examples = el("div", "lesson-examples");
      examples.appendChild(el("strong", null, "Сравни на примере"));
      var pair = el("div", "lesson-pair");
      pair.setAttribute("aria-live", "polite");
      (lesson.examples || []).forEach(function (row, i) {
        var b = el("button", "lesson-example", row[0]);
        b.type = "button";
        b.setAttribute("aria-pressed", "false");
        b.onclick = function () {
          examples.querySelectorAll("button").forEach(function (v) { v.setAttribute("aria-pressed", String(v === b)); });
          pair.replaceChildren(el("p", null, row[1]), el("p", null, row[2]));
        };
        examples.appendChild(b);
        if (!i) b.click();
      });
      if ((lesson.examples || []).length) compare.append(examples, pair);
    }

    detailsGrid(lesson.modelsTitle, lesson.models, "lesson-models");
    detailsGrid(lesson.conceptsTitle, lesson.concepts, "lesson-concepts", "Это не этапы взросления. Открой карточки и посмотри, как три понятия описывают одну и ту же Машу.");
    detailsGrid(lesson.socialTitle, lesson.social, "lesson-social", lesson.socialLead);
    detailsGrid(lesson.contrastTitle, lesson.contrasts, "lesson-contrasts");

    if (lesson.map && lesson.map.length) {
      var mapSection = section(lesson.mapTitle || "Карта понятий", "lesson-map-section");
      var map = el("div", "lesson-map");
      var core = el("div", "lesson-map-core");
      core.setAttribute("aria-live", "polite");
      map.appendChild(core);
      lesson.map.forEach(function (row, index) {
        var b = el("button", "lesson-map-node", row[0]);
        b.type = "button";
        b.setAttribute("aria-pressed", "false");
        b.onclick = function () {
          map.querySelectorAll("button").forEach(function (v) { v.setAttribute("aria-pressed", String(v === b)); });
          core.replaceChildren(el("strong", null, row[1]), el("p", null, row[2]));
        };
        map.appendChild(b);
        if (!index) b.click();
      });
      mapSection.appendChild(el("p", "lesson-intro", "Выбери элемент схемы, чтобы увидеть пример."));
      mapSection.appendChild(map);
    }
    detailsGrid(lesson.typesTitle, lesson.types, "lesson-types");

    if (lesson.factors && lesson.factors.length) {
      var factors = section(lesson.factorsTitle || "Факторы", "lesson-factors-section");
      var factorList = el("div", "lesson-factors");
      lesson.factors.forEach(function (factor, index) {
        factorList.appendChild(el("span", "lesson-factor lesson-factor--" + index, factor));
      });
      factors.appendChild(factorList);
      factors.appendChild(el("p", "lesson-intro", lesson.factorsLead));
    }

    if (lesson.chart) renderLessonChart(section(lesson.chart.title, "lesson-chart"), lesson.chart);
    (lesson.blocks || []).forEach(function (block) {
      detailsGrid(block.title, block.cards.map(function (row) { return { title: row[0], text: row[1] }; }), "lesson-extra");
    });

    if (lesson.quiz && lesson.quiz.length) {
      var quiz = section("Проверь себя · " + lesson.quiz.length + " вопроса", "lesson-quiz-section");
      lesson.quiz.forEach(function (question, qIndex) {
        var card = el("fieldset", "lesson-question");
        card.appendChild(el("legend", "lesson-question-title", (qIndex + 1) + ". " + question.question));
        var options = el("div", "lesson-options");
        var feedback = el("p", "lesson-feedback");
        feedback.setAttribute("aria-live", "polite");
        question.options.forEach(function (option, optionIndex) {
          var button = el("button", "lesson-option", option);
          button.type = "button";
          button.addEventListener("click", function () {
            Array.prototype.forEach.call(options.children, function (choice, index) {
              choice.classList.toggle("is-correct", index === question.answer && index === optionIndex);
              choice.classList.toggle("is-wrong", index !== question.answer && index === optionIndex);
              choice.setAttribute("aria-pressed", String(index === optionIndex));
            });
            feedback.className = "lesson-feedback " + (optionIndex === question.answer ? "is-correct" : "is-wrong");
            feedback.textContent = (optionIndex === question.answer ? "Верно! " : "Попробуй ещё раз. ") + question.explain;
          });
          options.appendChild(button);
        });
        card.appendChild(options);
        card.appendChild(feedback);
        quiz.appendChild(card);
      });
      var again = el("button", "lesson-source", "Пройти заново");
      again.type = "button";
      again.onclick = function () {
        quiz.querySelectorAll(".lesson-option").forEach(function (b) { b.className = "lesson-option"; b.setAttribute("aria-pressed", "false"); });
        quiz.querySelectorAll(".lesson-feedback").forEach(function (p) { p.textContent = ""; });
        quiz.querySelector(".lesson-option").focus();
      };
      quiz.appendChild(again);
    }

    if (lesson.sources && lesson.sources.length) {
      var sources = el("div", "lesson-source-row");
      sources.appendChild(el("span", "lesson-source-label", "Сверить со схемой из учебника"));
      lesson.sources.forEach(function (source) {
        var button = el("button", "lesson-source", "Открыть фрагмент схемы ↗");
        button.type = "button";
        button.addEventListener("click", function () { openScan(source.src, source.title); });
        sources.appendChild(button);
      });
      host.appendChild(sources);
    }
  }

  function renderLessonChart(host, chart) {
    host.appendChild(el("p", "lesson-intro", "Учебный график: числа условные. Выбери сценарий."));
    var controls = el("div", "lesson-examples");
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 360 222");
    svg.setAttribute("role", "img");
    var caption = el("figcaption", "lesson-chart-caption");
    caption.setAttribute("aria-live", "polite");
    var box = el("figure", "lesson-chart-box");
    function shape(tag, attrs, text) {
      var node = document.createElementNS(svg.namespaceURI, tag);
      Object.keys(attrs).forEach(function (key) { node.setAttribute(key, attrs[key]); });
      if (text) node.textContent = text;
      svg.appendChild(node);
    }
    function draw(view) {
      svg.replaceChildren();
      svg.setAttribute("aria-label", chart.title + ": " + view.label);
      for (var y = 55; y < 175; y += 38) shape("path", { d:"M44 " + y + "H331", class:"lesson-chart-grid" });
      shape("path", { d:"M44 28V188H331 M40 33L44 28L48 33 M326 184L331 188L326 192", class:"lesson-chart-axis" });
      shape("text", { x:44, y:19 }, chart.y);
      shape("text", { x:331, y:210, "text-anchor":"end" }, chart.x);
      view.lines.forEach(function (line, i) {
        shape("path", { d:line[0], class:"lesson-chart-line line-" + i });
        if (line[1]) shape("text", { x:line[2], y:line[3], class:"lesson-chart-label line-" + i }, line[1]);
      });
      var p = view.point;
      shape("path", { d:"M44 " + p[1] + "H" + p[0] + "V188", class:"lesson-chart-guide" });
      shape("circle", { cx:p[0], cy:p[1], r:6, class:"lesson-chart-point" });
      caption.textContent = view.text;
    }
    chart.views.forEach(function (view, i) {
      var button = el("button", "lesson-example", view.label);
      button.type = "button";
      button.setAttribute("aria-pressed", String(i === 0));
      button.onclick = function () {
        controls.querySelectorAll("button").forEach(function (b) { b.setAttribute("aria-pressed", String(b === button)); });
        draw(view);
      };
      controls.appendChild(button);
    });
    draw(chart.views[0]);
    box.append(svg, caption);
    host.append(controls, box);
  }

  function selectNote(code) {
    state.notesQuery = "";
    state.noteCode = code;
    $("notesToggle").setAttribute("aria-expanded", "false");
    renderNotes();
    saveState();
    $("noteTitle").focus({ preventScroll: true });
    $("noteCard").scrollIntoView({ block: "start", behavior: "instant" });
  }
  function gotoNote(delta) {
    var idx = ITEMS.findIndex(function (it) { return it.code === state.noteCode; });
    if (idx < 0) idx = 0;
    var next = (idx + delta + ITEMS.length) % ITEMS.length;
    selectNote(ITEMS[next].code);
  }

  /* ── Статистика ─────────────────────────────────────── */
  function renderStats() {
    var total = state.history.length;
    var right = state.history.filter(function (h) { return h.correct; }).length;
    var acc = total ? Math.round((right / total) * 100) : 0;
    var solved = {};
    state.history.forEach(function (h) { if (h.correct) solved[h.qid] = true; });
    var solvedCount = Object.keys(solved).length;

    var cards = [
      ["Попыток", total],
      ["Верных", right],
      ["Точность", acc + "%"],
      ["Освоено заданий", solvedCount + " / " + TASKS.length]
    ];
    $("statCards").innerHTML = cards.map(function (c) {
      return '<div class="stat-card"><span>' + c[0] + '</span><strong>' + c[1] + "</strong></div>";
    }).join("");

    var bars = $("blockBars");
    bars.innerHTML = "";
    BLOCKS.forEach(function (b) {
      var rows = state.history.filter(function (h) { return h.block === b.id; });
      var ok = rows.filter(function (h) { return h.correct; }).length;
      var pct = rows.length ? Math.round((ok / rows.length) * 100) : 0;
      bars.insertAdjacentHTML("beforeend",
        '<div class="bar-row"><div class="bar-label"><span>' + esc(b.title) + '</span><span>' +
        (rows.length ? pct + "% · " + rows.length + " поп." : "нет данных") +
        '</span></div><div class="bar"><i style="width:' + pct + '%"></i></div></div>');
    });

    var hist = $("historyList");
    hist.innerHTML = "";
    if (!state.history.length) {
      hist.innerHTML = '<p class="muted small">Пока нет попыток — начни с вкладки «Задания».</p>';
    } else {
      state.history.slice(0, 40).forEach(function (h) {
        hist.insertAdjacentHTML("beforeend",
          '<div class="hist-item"><div><b>' + esc(h.label) + '</b><div class="muted small">' +
          esc(h.date) + " " + esc(h.time) + " · ответ " + esc(h.given) + " (эталон " + esc(h.expected) + ")" +
          '</div></div><span class="pill ' + (h.correct ? "pill-ok" : "pill-bad") + '">' +
          (h.correct ? "верно" : "ошибка") + "</span></div>");
      });
    }
  }

  /* ── Избранное ───────────────────────────────────────── */
  function renderFavorites() {
    var box = $("favList");
    box.innerHTML = "";
    var favs = state.favorites.map(function (id) { return TASK_BY_ID[id]; }).filter(Boolean);
    if (!favs.length) {
      box.innerHTML = '<p class="muted small">Отмечай задания звёздочкой ☆ — они появятся здесь.</p>';
      return;
    }
    favs.forEach(function (t) {
      var row = el("div", "row-item");
      row.innerHTML = '<div><strong>В' + t.variant + " · №" + t.num + " · " + esc(t.topic || "") +
        '</strong><div class="muted">' + esc((t.prompt || "").slice(0, 150)) + "…</div></div>";
      var b = el("button", "btn btn-soft", "Открыть");
      b.type = "button";
      b.addEventListener("click", function () { openTask(t); });
      row.appendChild(b);
      box.appendChild(row);
    });
  }

  function openTask(t) {
    state.mode = "variant";
    state.variant = t.variant;
    state.part = t.part;
    var key = currentKey();
    var list = currentList();
    var pos = 0;
    for (var i = 0; i < list.length; i++) if (list[i].qid === t.qid) { pos = i; break; }
    state.cursors[key] = pos;
    saveState();
    switchView("practice");
    renderPractice();
  }

  /* ── Навигация ───────────────────────────────────────── */
  function switchView(name) {
    document.querySelectorAll(".view").forEach(function (v) { v.classList.remove("active"); });
    document.querySelectorAll(".tab").forEach(function (b) { b.classList.toggle("active", b.dataset.view === name); });
    var target = $("view-" + name);
    if (target) target.classList.add("active");
    if (location.hash !== "#" + name && !(name === "notes" && location.hash.indexOf("#notes/") === 0)) history.replaceState(null, "", "#" + name);
    if (name === "notes") renderNotes();
    if (name === "stats") renderStats();
    if (name === "favorites") renderFavorites();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function renderPractice() {
    renderQuestion();
    renderPracticeHeader();
  }

  /* ── Экспорт / импорт ────────────────────────────────── */
  function exportProgress() {
    var blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "ege-soc-progress.json";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function importProgress(file) {
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var data = JSON.parse(reader.result);
        Object.keys(defaultState).forEach(function (k) { if (data[k] !== undefined) state[k] = data[k]; });
        saveState(true);
        renderCountdown();
        renderPractice();
        renderNotes();
        renderStats();
        toast("Прогресс загружен");
      } catch (e) { toast("Не удалось прочитать файл"); }
    };
    reader.readAsText(file);
  }

  /* ── События ─────────────────────────────────────────── */
  function bind() {
    document.addEventListener("click", function (e) {
      var noteLink = e.target.closest(".notes-shortcut");
      if (noteLink && noteLink.hash === location.hash && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        e.preventDefault(); selectNote(noteLink.hash.split("/")[1]); return;
      }
      var viewBtn = e.target.closest("[data-view]");
      if (viewBtn) {
        e.preventDefault();
        switchView(viewBtn.dataset.view);
        return;
      }
      if (e.target.closest("[data-close]")) { closeModal(); return; }
    });

    $("modeVariant").addEventListener("click", function () { state.mode = "variant"; saveState(); renderPractice(); });
    $("modeBlock").addEventListener("click", function () { state.mode = "block"; saveState(); renderPractice(); });
    $("part1").addEventListener("click", function () {
      state.part = 1;
      if (state.cursors[currentKey()] == null) state.cursors[currentKey()] = 0;
      saveState(); renderPractice();
    });
    $("part2").addEventListener("click", function () {
      state.part = 2;
      if (state.cursors[currentKey()] == null) state.cursors[currentKey()] = 0;
      saveState(); renderPractice();
    });
    $("blockSelect").addEventListener("change", function (e) {
      state.block = e.target.value;
      saveState(); renderPractice();
    });

    $("answerForm").addEventListener("submit", submitAnswer);
    $("answerInput").addEventListener("input", function (e) {
      var t = currentTask().task;
      if (t && !isOpenTask(t) && !state.answers[t.qid]) typeAnswer(t, e.target.value);
    });
    $("retryBtn").addEventListener("click", retryTask);
    $("nextWrongBtn").addEventListener("click", goNextWrong);
    $("nextBtn").addEventListener("click", function () {
      var list = currentList();
      if (!list.length) return;
      state.cursors[currentKey()] = ((state.cursors[currentKey()] || 0) + 1) % list.length;
      saveState(); renderQuestion();
    });
    $("prevBtn").addEventListener("click", function () {
      var list = currentList();
      if (!list.length) return;
      state.cursors[currentKey()] = ((state.cursors[currentKey()] || 0) - 1 + list.length) % list.length;
      saveState(); renderQuestion();
    });

    $("favBtn").addEventListener("click", function () {
      var cur = currentTask();
      if (!cur.task) return;
      var i = state.favorites.indexOf(cur.task.qid);
      if (i >= 0) state.favorites.splice(i, 1); else state.favorites.push(cur.task.qid);
      saveState(true);
      renderQuestion();
    });

    $("resetBtn").addEventListener("click", function () {
      if (!confirm("Сбросить ответы текущего набора?")) return;
      var list = currentList();
      list.forEach(function (t) {
        delete state.answers[t.qid];
        delete state.selfScores[t.qid];
        delete state.openAnswers[t.qid];
      });
      saveState(true);
      renderPractice();
      toast("Ответы набора сброшены");
    });

    $("saveOpenBtn").addEventListener("click", saveOpenAnswer);
    $("openAnswer").addEventListener("input", function () {
      clearTimeout(saveOpenAnswer._t);
      saveOpenAnswer._t = setTimeout(saveOpenAnswer, 400);
    });

    document.querySelectorAll(".score-btn").forEach(function (b) {
      b.addEventListener("click", function () {
        var cur = currentTask();
        if (!cur.task) return;
        state.selfScores[cur.task.qid] = Number(b.dataset.score);
        saveState(true);
        renderOpenTask(cur.task);
        renderSide();
      });
    });

    $("notesToggle").addEventListener("click", function () {
      this.setAttribute("aria-expanded", String(this.getAttribute("aria-expanded") !== "true"));
    });
    $("notesSearch").addEventListener("input", function (e) {
      state.notesQuery = e.target.value;
      $("notesToggle").setAttribute("aria-expanded", String(!!state.notesQuery));
      saveState();
      renderNotes();
    });
    $("saveNoteBtn").addEventListener("click", function () {
      state.notes[state.noteCode] = $("personalNote").value;
      saveState(true);
      $("noteSaved").textContent = "Сохранено";
      setTimeout(function () { $("noteSaved").textContent = ""; }, 2000);
    });
    $("personalNote").addEventListener("input", function () {
      state.notes[state.noteCode] = $("personalNote").value;
      saveState();
    });
    $("prevNoteBtn").addEventListener("click", function () { gotoNote(-1); });
    $("nextNoteBtn").addEventListener("click", function () { gotoNote(1); });
    $("practiceBlockBtn").addEventListener("click", function () {
      var it = ITEM_BY_CODE[state.noteCode];
      state.mode = "block";
      state.block = it.section;
      state.part = 1;
      saveState();
      switchView("practice");
      renderPractice();
    });

    $("clearHistoryBtn").addEventListener("click", function () {
      if (!confirm("Очистить всю историю попыток?")) return;
      state.history = [];
      saveState(true);
      renderStats();
      renderSide();
    });

    $("saveExamDate").addEventListener("click", function () {
      var val = $("examDateInput").value;
      if (!val) return;
      state.examDate = val;
      saveState(true);
      renderCountdown();
      toast("Дата сохранена");
    });

    $("exportBtn").addEventListener("click", exportProgress);
    $("importBtn").addEventListener("click", function () { $("importFile").click(); });
    $("importFile").addEventListener("change", function (e) {
      if (e.target.files && e.target.files[0]) importProgress(e.target.files[0]);
      e.target.value = "";
    });
    $("resetAllBtn").addEventListener("click", function () {
      if (!confirm("Сбросить весь прогресс без возможности отмены?")) return;
      state = clone(defaultState);
      saveState(true);
      renderCountdown(); renderPractice(); renderNotes(); renderStats();
      toast("Прогресс сброшен");
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !$("modal").hidden) closeModal();
      if (e.key === "Tab" && !$("modal").hidden) { e.preventDefault(); $("modal").querySelector("button").focus(); }
    });

    window.addEventListener("hashchange", route);
  }

  function route() {
    var name = location.hash.slice(1);
    var match = /^notes\/(\d+\.\d+)$/.exec(name);
    if (match && ITEM_BY_CODE[match[1]]) {
      state.noteCode = match[1];
      state.notesQuery = "";
      $("notesToggle").setAttribute("aria-expanded", "false");
      name = "notes";
    }
    if ($("view-" + name)) switchView(name);
    if (match && ITEM_BY_CODE[match[1]]) requestAnimationFrame(function () { $("noteCard").scrollIntoView({ block: "start" }); });
  }

  function saveOpenAnswer() {
    var cur = currentTask();
    if (!cur.task) return;
    state.openAnswers[cur.task.qid] = $("openAnswer").value;
    saveState(true);
    $("openSaved").textContent = "Сохранено";
    setTimeout(function () { $("openSaved").textContent = ""; }, 1500);
  }

  /* ── Старт ───────────────────────────────────────────── */
  function init() {
    if (!SECTIONS.length || !VARIANTS.length) {
      document.body.innerHTML = '<p style="padding:40px;font:16px Segoe UI">Не загрузились данные сайта. Обнови страницу (Ctrl+F5).</p>';
      return;
    }
    if (state.cursors[currentKey()] == null) state.cursors[currentKey()] = 0;
    bind();
    renderCountdown();
    renderPractice();
    renderNotes();
    renderStats();
    route();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();

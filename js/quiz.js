/* 学習タブ：クイズ（年号・どっちが先・並べ替え・用語・人物）と暗記カード */
(function (WH) {
  "use strict";
  const Q = WH.quiz = {};
  const $ = s => document.querySelector(s);
  const N_Q = 10;
  let evs = [], byId = {}, scope = "all", area = null;
  let sess = null;      // { mode, qs, i, score, wrong, cur, answered }
  let cardState = null; // 暗記カード
  const MODES = [
    { id: "year", name: "年号クイズ", d: "出来事の年を4つから選ぶ" },
    { id: "order2", name: "どっちが先？", d: "2つの出来事のうち先に起きた方" },
    { id: "sort4", name: "並べ替え", d: "4つの出来事を古い順にクリック" },
    { id: "term", name: "用語クイズ", d: "説明にあてはまる語句" },
    { id: "person", name: "人物クイズ", d: "説明にあてはまる人物" },
    { id: "cards", name: "暗記カード", d: "めくって覚える（覚えた順に出題が減る）" }
  ];
  const rec = () => WH.store.get("quiz", { best: {}, plays: {} });
  const saveRec = r => WH.store.set("quiz", r);

  Q.init = function (list) {
    evs = list;
    list.forEach(e => (byId[e.id] = e));
    scope = WH.store.get("quizScope", "all");
    const pane = $("#pane-study");
    pane.addEventListener("click", onClick);
    pane.addEventListener("change", ev => { if (ev.target.id === "sq-scope") { Q.setScope(ev.target.value); } if (ev.target.matches("[data-ctype]")) { cardState = null; Q.show(); } });
    document.addEventListener("keydown", onKey);
    WH.on("marks", () => { if (WH.panel.current === "study" && !sess && !cardState) Q.show(); });
  };
  Q.setScope = function (s) {
    scope = s; WH.store.set("quizScope", s);
    sess = null; cardState = null;
    Q.show();
  };

  /* ---------- 範囲 ---------- */
  function scopeEvents() {
    if (scope === "all") return evs;
    if (scope === "bm") return WH.marks.bms().filter(k => k[0] === "e").map(k => byId[k.slice(2)]).filter(Boolean);
    if (scope.startsWith("era:")) { const e = ERAS.find(x => x.id === scope.slice(4)); return e ? evs.filter(x => x.y >= e.from && x.y < e.to) : evs; }
    if (scope.startsWith("s:")) return WH.ST.events(scope.slice(2));
    return evs;
  }
  function scopeKeys(type) {
    const set = new Set();
    for (const e of scopeEvents()) WH.refs(e)[type === "t" ? "terms" : "people"].forEach(k => set.add(k));
    if (scope === "bm") WH.marks.bms().filter(k => k[0] === type).forEach(k => set.add(k.slice(2)));
    const dict = type === "t" ? TERMS : PEOPLE;
    return [...set].filter(k => dict[k] && dict[k].d && dict[k].d.length > 15);
  }
  function scopeName() {
    if (scope === "all") return "すべて";
    if (scope === "bm") return "ブックマーク";
    if (scope.startsWith("era:")) { const e = ERAS.find(x => x.id === scope.slice(4)); return e ? e.name : ""; }
    if (scope.startsWith("s:")) { const s = WH.ST.def(scope.slice(2)); return s ? s.name : ""; }
    return "";
  }

  /* ---------- 画面 ---------- */
  Q.show = function () {
    const pane = $("#pane-study");
    const E = scopeEvents(), nT = scopeKeys("t").length, nP = scopeKeys("p").length;
    const r = rec();
    const opts = [["all", "すべての時代"]].concat(ERAS.map(e => ["era:" + e.id, "時代：" + e.name]), SERIES.map(s => ["s:" + s.id, "ストーリー：" + s.name]), [["bm", "★ ブックマーク"]]);
    let h = `<div class="study">
      <div class="sq-top"><label>範囲 <select id="sq-scope">${opts.map(([v, l]) => `<option value="${v}"${v === scope ? " selected" : ""}>${WH.esc(l)}</option>`).join("")}</select></label>
      <span class="muted">出来事 ${E.length}・用語 ${nT}・人物 ${nP}</span></div>`;
    if (sess) h += sessHtml();
    else if (cardState) h += cardHtml();
    else {
      h += `<div class="sq-modes">${MODES.map(m => {
        const best = r.best[scope + "|" + m.id];
        const dis = !enoughFor(m.id);
        return `<button class="sq-mode" data-q-start="${m.id}"${dis ? " disabled" : ""}><b>${m.name}</b><span>${m.d}</span>${m.id !== "cards" && best != null ? `<em>ベスト ${best}/${N_Q}</em>` : ""}${m.id === "cards" ? `<em>${cardSummary()}</em>` : ""}</button>`;
      }).join("")}</div>`;
      if (scope === "bm" && E.length + nT + nP === 0) h += `<p class="muted">ブックマークがまだありません。出来事や用語・人物の解説にある ☆ を押すと、ここで復習できます。</p>`;
      h += bmListHtml();
      h += `<p class="muted small">記録はこのブラウザの中だけに保存されます。<button class="linkbtn" data-q-reset>記録を消す</button></p>`;
    }
    pane.innerHTML = h + `</div>`;
  };
  function enoughFor(mode) {
    const E = scopeEvents();
    if (mode === "year" || mode === "order2") return distinctYears(E) >= 4;
    if (mode === "sort4") return distinctYears(E) >= 4;
    if (mode === "term") return scopeKeys("t").length >= 4;
    if (mode === "person") return scopeKeys("p").length >= 4;
    if (mode === "cards") return deck().length > 0;
    return true;
  }
  const distinctYears = E => new Set(E.map(e => e.y)).size;
  function bmListHtml() {
    const B = WH.marks.bms();
    if (!B.length) return "";
    const items = B.map(k => {
      const t = k[0], key = k.slice(2);
      if (t === "e" && byId[key]) return P_item(byId[key]);
      if (t === "t" && TERMS[key]) return `<li class="bmi"><a class="lk term" data-term="${WH.esc(key)}">${WH.esc(key)}</a><span class="muted">用語</span></li>`;
      if (t === "p" && PEOPLE[key]) return `<li class="bmi"><a class="lk person" data-person="${WH.esc(key)}">${WH.esc(key)}</a><span class="muted">人物</span></li>`;
      return "";
    }).join("");
    return `<div class="sq-bm"><div class="refh">★ ブックマーク（${B.length}）</div><ul class="evlist">${items}</ul></div>`;
  }
  const P_item = e => WH.panel.evItem(e);

  /* ---------- 問題を作る ---------- */
  const rnd = n => Math.floor(Math.random() * n);
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pickN = (a, n) => shuffle(a.slice()).slice(0, n);
  const firstLine = e => WH.plain(((e.b || [])[0] || "").replace(/^[^｜]{1,8}｜/, ""));
  function weightedEvents() {
    // 重要な出来事を多めに
    const E = scopeEvents(), out = [];
    for (const e of E) { const w = e.k === 1 ? 3 : e.k === 3 ? 1 : 2; for (let i = 0; i < w; i++) out.push(e); }
    return out;
  }
  function pickEvents(n, cond) {
    const W = weightedEvents(), got = [], ys = new Set();
    for (let t = 0; t < 400 && got.length < n; t++) {
      const e = W[rnd(W.length)];
      if (got.includes(e) || ys.has(e.y) || (cond && !cond(e, got))) continue;
      got.push(e); ys.add(e.y);
    }
    return got;
  }
  function yearChoices(e) {
    const E = scopeEvents().concat(evs);
    const span = Math.max(WH.windowFor(e.y) * 3, 6);
    const pool = [...new Set(E.map(x => x.y).filter(y => y !== e.y && Math.abs(y - e.y) <= span * 4))];
    let ch = pickN(pool, 3);
    // 足りないときは前後にずらした年で補う
    const unit = span >= 300 ? 100 : span >= 100 ? 50 : span >= 30 ? 10 : span >= 10 ? 5 : 1;
    for (let k = 1; ch.length < 3 && k < 20; k++) {
      for (const y of [e.y + k * unit, e.y - k * unit]) if (ch.length < 3 && y !== 0 && y !== e.y && !ch.includes(y)) ch.push(y);
    }
    return shuffle([e.y].concat(ch));
  }
  function maskText(text, names) {
    let t = WH.plain(text);
    names.filter(n => n && n.length >= 2).sort((a, b) => b.length - a.length).forEach(n => { t = t.split(n).join("＿＿"); });
    // 読み方の違う形（例：アレクサンドロス → アレクサンダー）も、カタカナの頭3文字が同じなら隠す
    names.forEach(n => {
      const m = (n || "").match(/^[ァ-ヶー]{3}/);
      if (m && n.length >= 4) t = t.replace(new RegExp(m[0] + "[ァ-ヶー＝・]*", "g"), "＿＿");
    });
    return t;
  }
  function personMasks(k, p) {
    const out = [k, k.replace(/(大王|王|帝|皇帝|1世|2世|3世|4世|5世|6世|7世|8世|14世|16世)$/, "")];
    k.split("＝").forEach(x => { if (x.length >= 3) out.push(x); });
    if (p.f) p.f.split(/[\s・]/).forEach(x => { if (x.length >= 3) out.push(x); });
    return out;
  }
  function makeQuestion(mode, used) {
    if (mode === "year") {
      const [e] = pickEvents(1, x => !used.has(x.id));
      if (!e) return null; used.add(e.id);
      return { mode, e, choices: yearChoices(e), ans: e.y };
    }
    if (mode === "order2") {
      const L = pickEvents(2, (x, got) => !used.has(x.id) && (!got.length || Math.abs(got[0].y - x.y) <= Math.max(WH.windowFor(got[0].y) * 6, 30)));
      if (L.length < 2) { const M = pickEvents(2); if (M.length < 2) return null; L.splice(0, 2, ...M); }
      L.forEach(x => used.add(x.id));
      return { mode, L, ans: L[0].y < L[1].y ? 0 : 1 };
    }
    if (mode === "sort4") {
      const base = pickEvents(1, x => !used.has(x.id))[0] || pickEvents(1)[0];
      if (!base) return null;
      const span = Math.max(WH.windowFor(base.y) * 10, 60);
      let L = pickEvents(4, (x, got) => !got.length || Math.abs(x.y - base.y) <= span);
      if (L.length < 4) L = pickEvents(4);
      if (L.length < 4) return null;
      L.forEach(x => used.add(x.id));
      return { mode, L: shuffle(L), order: [] };
    }
    if (mode === "term") {
      const K = scopeKeys("t").filter(k => !used.has("t:" + k));
      if (K.length < 1) return null;
      const k = K[rnd(K.length)]; used.add("t:" + k);
      const others = pickN(scopeKeys("t").filter(x => x !== k), 3);
      if (others.length < 3) others.push(...pickN(Object.keys(TERMS).filter(x => x !== k && !others.includes(x)), 3 - others.length));
      return { mode, k, text: maskText(TERMS[k].d, [k, TERMS[k].r]), choices: shuffle([k].concat(others)), ans: k };
    }
    if (mode === "person") {
      const K = scopeKeys("p").filter(k => !used.has("p:" + k));
      if (K.length < 1) return null;
      const k = K[rnd(K.length)]; used.add("p:" + k);
      const p = PEOPLE[k];
      const others = pickN(scopeKeys("p").filter(x => x !== k), 3);
      if (others.length < 3) others.push(...pickN(Object.keys(PEOPLE).filter(x => x !== k && !others.includes(x)), 3 - others.length));
      return { mode, k, hint: [WH.lifeOf(p), maskText(p.role || "", personMasks(k, p))].filter(Boolean).join("　"), text: maskText(p.d, personMasks(k, p)), choices: shuffle([k].concat(others)), ans: k };
    }
    return null;
  }
  function startSession(mode) {
    if (mode === "cards") { cardState = { cur: null, flipped: false, n: 0 }; nextCard(); Q.show(); return; }
    const used = new Set(), qs = [];
    for (let i = 0; i < N_Q * 3 && qs.length < N_Q; i++) { const q = makeQuestion(mode, used); if (q) qs.push(q); }
    if (!qs.length) return;
    sess = { mode, qs, i: 0, score: 0, wrong: [] };
    Q.show();
    focusArea();
  }
  function focusArea() { const b = document.querySelector("#pane-study .sq-q button"); if (b) b.focus({ preventScroll: true }); }

  /* ---------- 出題・採点 ---------- */
  const modeName = id => (MODES.find(m => m.id === id) || {}).name;
  function sessHtml() {
    const q = sess.qs[sess.i];
    if (!q) return resultHtml();
    let h = `<div class="sq-head"><b>${modeName(sess.mode)}</b><span>${sess.i + 1} / ${sess.qs.length}</span><span>正解 ${sess.score}</span><button class="linkbtn" data-q-quit>やめる</button></div><div class="sq-q">`;
    const done = q.done;
    if (q.mode === "year") {
      h += `<p class="sq-ask">「<b>${WH.esc(q.e.t)}</b>」は何年？${q.e.c ? "<small>（ごろ）</small>" : ""}</p><div class="sq-ch">` +
        q.choices.map((y, i) => `<button data-q-ans="${i}" class="${done ? (y === q.ans ? "ok" : (q.pick === i ? "ng" : "")) : ""}"${done ? " disabled" : ""}><kbd>${i + 1}</kbd>${WH.fmtYear(y)}</button>`).join("") + `</div>`;
    } else if (q.mode === "order2") {
      h += `<p class="sq-ask">先に起きたのはどっち？</p><div class="sq-ch two">` +
        q.L.map((e, i) => `<button data-q-ans="${i}" class="${done ? (i === q.ans ? "ok" : (q.pick === i ? "ng" : "")) : ""}"${done ? " disabled" : ""}><kbd>${i + 1}</kbd>${WH.esc(e.t)}${done ? `<small>${WH.fmtRange(e)}</small>` : ""}</button>`).join("") + `</div>`;
    } else if (q.mode === "sort4") {
      const correct = q.L.slice().sort((a, b) => a.y - b.y);
      h += `<p class="sq-ask">古い順にクリックしてください</p><div class="sq-ch">` +
        q.L.map((e, i) => {
          const pos = q.order.indexOf(i);
          const cls = done ? (correct[pos] === e ? "ok" : "ng") : (pos >= 0 ? "picked" : "");
          return `<button data-q-sort="${i}" class="${cls}"${done || pos >= 0 ? " disabled" : ""}><kbd>${pos >= 0 ? pos + 1 : "・"}</kbd>${WH.esc(e.t)}${done ? `<small>${WH.fmtRange(e)}</small>` : ""}</button>`;
        }).join("") + `</div>` + (!done && q.order.length ? `<button class="linkbtn" data-q-undo>ひとつ戻す</button>` : "");
      if (done) h += `<div class="sq-order">正しい順：${correct.map(e => `<a data-ev="${e.id}">${WH.esc(e.t)}</a>（${WH.fmtRange(e)}）`).join(" → ")}</div>`;
    } else if (q.mode === "term" || q.mode === "person") {
      h += `<p class="sq-ask">この説明にあてはまる${q.mode === "term" ? "語句" : "人物"}は？</p>${q.hint ? `<div class="sq-hint">${WH.esc(q.hint)}</div>` : ""}<blockquote class="sq-text">${WH.esc(q.text)}</blockquote><div class="sq-ch">` +
        q.choices.map((k, i) => `<button data-q-ans="${i}" class="${done ? (k === q.ans ? "ok" : (q.pick === i ? "ng" : "")) : ""}"${done ? " disabled" : ""}><kbd>${i + 1}</kbd>${WH.esc(k)}</button>`).join("") + `</div>`;
    }
    if (done) h += feedbackHtml(q) + `<button class="primary sq-next" data-q-next>${sess.i + 1 < sess.qs.length ? "次の問題へ（Enter）" : "結果を見る（Enter）"}</button>`;
    return h + `</div>`;
  }
  function feedbackHtml(q) {
    let h = `<div class="sq-fb ${q.ok ? "ok" : "ng"}"><b>${q.ok ? "正解！" : "ざんねん"}</b>`;
    if (q.mode === "year") h += `<p><a data-ev="${q.e.id}">${WH.esc(q.e.t)}</a>は${WH.fmtRange(q.e)}。${WH.esc(firstLine(q.e))}</p>`;
    if (q.mode === "order2") { const [a, b] = q.L.slice().sort((x, y) => x.y - y.y); h += `<p><a data-ev="${a.id}">${WH.esc(a.t)}</a>（${WH.fmtRange(a)}）が先で、<a data-ev="${b.id}">${WH.esc(b.t)}</a>（${WH.fmtRange(b)}）が後。</p>`; }
    if (q.mode === "term") h += `<p>答え：<a class="lk term" data-term="${WH.esc(q.ans)}">${WH.esc(q.ans)}</a></p>`;
    if (q.mode === "person") h += `<p>答え：<a class="lk person" data-person="${WH.esc(q.ans)}">${WH.esc(q.ans)}</a>（${WH.esc(PEOPLE[q.ans].role || "")}）</p>`;
    return h + `</div>`;
  }
  function resultHtml() {
    const r = rec(), key = scope + "|" + sess.mode;
    const best = r.best[key];
    let h = `<div class="sq-result"><div class="sq-score">${sess.score}<small> / ${sess.qs.length}</small></div><p>${modeName(sess.mode)}・${WH.esc(scopeName())}${best != null ? `　ベスト ${best}/${N_Q}` : ""}</p>`;
    if (sess.wrong.length) {
      h += `<div class="refh">まちがえた問題を見直す</div><ul class="evlist">` + sess.wrong.map(w => {
        if (w.e) return WH.panel.evItem(w.e);
        if (w.t) return `<li class="bmi"><a class="lk term" data-term="${WH.esc(w.t)}">${WH.esc(w.t)}</a></li>`;
        if (w.p) return `<li class="bmi"><a class="lk person" data-person="${WH.esc(w.p)}">${WH.esc(w.p)}</a></li>`;
        return "";
      }).join("") + `</ul>`;
    } else h += `<p class="muted">全問正解です。</p>`;
    h += `<div class="st-actions"><button class="primary" data-q-start="${sess.mode}">もう一度</button><button data-q-quit>ほかのクイズへ</button></div></div>`;
    return h;
  }
  function answer(i) {
    const q = sess && sess.qs[sess.i];
    if (!q || q.done) return;
    q.pick = i; q.done = true;
    if (q.mode === "year") q.ok = q.choices[i] === q.ans;
    else if (q.mode === "order2") q.ok = i === q.ans;
    else q.ok = q.choices[i] === q.ans;
    finishQ(q);
  }
  function sortPick(i) {
    const q = sess && sess.qs[sess.i];
    if (!q || q.done || q.order.includes(i)) return;
    q.order.push(i);
    if (q.order.length === q.L.length) {
      const correct = q.L.slice().sort((a, b) => a.y - b.y);
      q.done = true;
      q.ok = q.order.every((k, pos) => q.L[k] === correct[pos]);
      finishQ(q);
    } else Q.show();
  }
  function finishQ(q) {
    if (q.ok) sess.score++;
    else {
      if (q.mode === "year") sess.wrong.push({ e: q.e });
      if (q.mode === "order2" || q.mode === "sort4") q.L.forEach(e => sess.wrong.push({ e }));
      if (q.mode === "term") sess.wrong.push({ t: q.ans });
      if (q.mode === "person") sess.wrong.push({ p: q.ans });
    }
    Q.show();
    const b = document.querySelector("#pane-study .sq-next"); if (b) b.focus({ preventScroll: true });
  }
  function next() {
    if (!sess) return;
    sess.i++;
    if (sess.i >= sess.qs.length) {
      const r = rec(), key = scope + "|" + sess.mode;
      r.best[key] = Math.max(r.best[key] || 0, sess.score);
      r.plays[key] = (r.plays[key] || 0) + 1;
      saveRec(r);
    }
    Q.show();
    focusArea();
  }

  /* ---------- 暗記カード（ライトナー方式：覚えたカードほど出にくい） ---------- */
  const boxes = () => WH.store.get("cards", {});
  function cardTypes() {
    const pane = $("#pane-study");
    const t = WH.store.get("cardTypes", { e: true, t: true, p: true });
    if (pane) pane.querySelectorAll("[data-ctype]").forEach(c => { t[c.dataset.ctype] = c.checked; });
    WH.store.set("cardTypes", t);
    return t;
  }
  function deck() {
    const T = WH.store.get("cardTypes", { e: true, t: true, p: true });
    const out = [];
    if (T.e) scopeEvents().forEach(e => out.push("e:" + e.id));
    if (T.t) scopeKeys("t").forEach(k => out.push("t:" + k));
    if (T.p) scopeKeys("p").forEach(k => out.push("p:" + k));
    return out;
  }
  function cardSummary() {
    const D = deck(), B = boxes();
    const n = D.filter(k => (B[k] || 0) >= 3).length;
    return `覚えた ${n} / ${D.length}`;
  }
  function nextCard() {
    const D = deck(), B = boxes();
    if (!D.length) { cardState.cur = null; return; }
    // 箱の番号が小さいカードほど出やすい
    const wts = D.map(k => [k, Math.pow(0.35, Math.min(B[k] || 0, 5))]);
    let tot = wts.reduce((a, x) => a + x[1], 0), r = Math.random() * tot;
    let pick = D[0];
    for (const [k, w] of wts) { r -= w; if (r <= 0) { pick = k; break; } }
    if (pick === cardState.cur && D.length > 1) return nextCard();
    cardState.cur = pick; cardState.flipped = false;
  }
  function cardHtml() {
    cardTypes();
    const T = WH.store.get("cardTypes", { e: true, t: true, p: true });
    const D = deck(), B = boxes();
    let h = `<div class="sq-head"><b>暗記カード</b><span>${cardSummary()}</span><button class="linkbtn" data-q-quit>やめる</button></div>
      <div class="sq-ctypes">${[["e", "出来事"], ["t", "用語"], ["p", "人物"]].map(([k, l]) => `<label><input type="checkbox" data-ctype="${k}"${T[k] ? " checked" : ""}>${l}</label>`).join("")}</div>`;
    const k = cardState.cur;
    if (!k) return h + `<p class="muted">この範囲にはカードがありません。</p>`;
    const type = k[0], key = k.slice(2);
    let front = "", back = "";
    if (type === "e") {
      const e = byId[key];
      front = `<div class="fc-k">出来事</div><div class="fc-f">${WH.esc(e.t)}</div>`;
      back = `<div class="fc-y">${WH.fmtRange(e)}</div><ul class="ev-body">${(e.b || []).slice(0, 3).map(l => { const m = l.match(/^([^｜]{1,8})｜(.*)$/); return `<li>${m ? `<span class="lbl">${WH.esc(m[1])}</span><span class="txt">${WH.esc(WH.plain(m[2]))}</span>` : `<span class="txt">${WH.esc(WH.plain(l))}</span>`}</li>`; }).join("")}</ul><a data-ev="${e.id}">この出来事を開く</a>`;
    } else if (type === "t") {
      const t = TERMS[key];
      front = `<div class="fc-k">用語</div><div class="fc-f">${WH.esc(key)}</div>${t.r ? `<div class="fc-r">${WH.esc(t.r)}</div>` : ""}`;
      back = `<p>${WH.esc(WH.plain(t.d))}</p>`;
    } else {
      const p = PEOPLE[key];
      front = `<div class="fc-k">人物</div><div class="fc-f">${WH.esc(key)}</div>`;
      back = `<div class="fc-y">${WH.esc([WH.lifeOf(p), p.role].filter(Boolean).join("　"))}</div><p>${WH.esc(WH.plain(p.d))}</p>`;
    }
    const bx = B[k] || 0;
    h += `<div class="flash${cardState.flipped ? " flipped" : ""}" data-q-flip>${front}${cardState.flipped ? `<div class="fc-back">${back}</div>` : `<div class="fc-tap">クリック（Enter）で答えを見る</div>`}</div>
      <div class="fc-box">覚えた度 ${"●".repeat(Math.min(bx, 5))}${"○".repeat(Math.max(0, 5 - bx))}　このセッション ${cardState.n} 枚</div>`;
    if (cardState.flipped) h += `<div class="sq-ch two"><button data-q-card="0"><kbd>1</kbd>まだ</button><button data-q-card="1" class="primary"><kbd>2</kbd>覚えた</button></div>`;
    return h;
  }
  function rateCard(ok) {
    const B = boxes(), k = cardState.cur;
    B[k] = ok ? Math.min((B[k] || 0) + 1, 6) : 0;
    WH.store.set("cards", B);
    cardState.n++;
    nextCard();
    Q.show();
  }

  /* ---------- 入力 ---------- */
  function onClick(ev) {
    const t = ev.target.closest("[data-q-start],[data-q-ans],[data-q-sort],[data-q-next],[data-q-quit],[data-q-undo],[data-q-flip],[data-q-card],[data-q-reset]");
    if (!t) return;
    const d = t.dataset;
    if (d.qStart) startSession(d.qStart);
    else if (d.qAns != null) answer(+d.qAns);
    else if (d.qSort != null) sortPick(+d.qSort);
    else if (d.qUndo != null) { const q = sess.qs[sess.i]; q.order.pop(); Q.show(); }
    else if (d.qNext != null) next();
    else if (d.qQuit != null) { sess = null; cardState = null; Q.show(); }
    else if (d.qFlip != null) { if (ev.target.closest("a")) return; cardState.flipped = true; Q.show(); }
    else if (d.qCard != null) rateCard(d.qCard === "1");
    else if (d.qReset != null) {
      if (confirm("クイズの記録と暗記カードの進み具合を消しますか？（既読・ブックマークは残ります）")) { WH.store.set("quiz", { best: {}, plays: {} }); WH.store.set("cards", {}); Q.show(); }
    }
  }
  function onKey(ev) {
    if (WH.panel.current !== "study") return;
    const tag = (ev.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "select" || tag === "textarea") return;
    if (sess) {
      const q = sess.qs[sess.i];
      if (!q) return;
      if (!q.done && /^[1-4]$/.test(ev.key)) {
        ev.preventDefault(); ev.stopImmediatePropagation();
        const i = +ev.key - 1;
        if (q.mode === "sort4") sortPick(i);
        else if ((q.choices || q.L).length > i) answer(i);
      } else if (q.done && ev.key === "Enter") { ev.preventDefault(); ev.stopImmediatePropagation(); next(); }
    } else if (cardState && cardState.cur) {
      if (!cardState.flipped && (ev.key === "Enter" || ev.key === " ")) { ev.preventDefault(); ev.stopImmediatePropagation(); cardState.flipped = true; Q.show(); }
      else if (cardState.flipped && (ev.key === "1" || ev.key === "2")) { ev.preventDefault(); ev.stopImmediatePropagation(); rateCard(ev.key === "2"); }
    }
  }
})(window.WH);

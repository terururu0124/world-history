/* 右側のパネル：出来事・同時代・流れ・用語人物 */
(function (WH) {
  "use strict";
  const P = WH.panel = {};
  const $ = s => document.querySelector(s);
  let termIdx = {}, personIdx = {}, byId = {}, sorted = [];
  let dictFilter = "all", dictQuery = "", dictStack = [];

  P.init = function (evs) {
    sorted = evs;
    for (const e of evs) {
      byId[e.id] = e;
      const r = WH.refs(e);
      r.terms.forEach(k => (termIdx[k] = termIdx[k] || []).push(e.id));
      r.people.forEach(k => (personIdx[k] = personIdx[k] || []).push(e.id));
    }
    document.querySelectorAll("#panel .tabs button").forEach(b => b.addEventListener("click", () => P.tab(b.dataset.tab)));
    // リンクのクリック（パネル・ポップアップ共通）
    document.addEventListener("click", onDocClick);
    document.addEventListener("keydown", ev => { if (ev.key === "Escape") hidePop(); });
    renderSeriesList();
    renderDict();
  };

  P.tab = function (name) {
    document.querySelectorAll("#panel .tabs button").forEach(b => b.classList.toggle("on", b.dataset.tab === name));
    document.querySelectorAll("#panel .pane").forEach(p => p.classList.toggle("on", p.id === "pane-" + name));
    P.current = name;
    if (name === "same") WH.emit("needSame");
  };
  P.current = "event";

  const tagHtml = e => `<span class="tag reg">${WH.esc(WH.region(e.r).name)}</span><span class="tag th th-${e.th}">${WH.esc(WH.theme(e.th).name)}</span><span class="tag">${WH.esc(WH.eraOf(e.y).name)}・${WH.century(e.y)}</span>`;
  const evItem = (e, extra) => `<li class="evi th-${e.th}${extra || ""}" data-ev="${e.id}"><span class="evi-y">${WH.fmtRange(e)}</span><span class="evi-t">${WH.esc(e.t)}</span></li>`;

  /* ---------- 出来事 ---------- */
  P.showEvent = function (e, opts) {
    const pane = $("#pane-event");
    const refs = WH.refs(e);
    const sid = WH.ST.cur && WH.seriesOf(e).includes(WH.ST.cur) ? WH.ST.cur : null;
    let h = `<article class="ev">`;
    if (sid) {
      const L = WH.ST.events(sid), i = L.indexOf(e), C = WH.ST.chapters(sid), ci = WH.ST.chapterIdx(sid, e.y);
      h += `<div class="ev-chap"><a data-st-overview>${WH.esc(WH.ST.def(sid).name)}</a>${ci >= 0 ? `<span>第${ci + 1}章 ${WH.esc(C[ci].t)}</span>` : ""}<span class="n">${i + 1} / ${L.length}</span></div>`;
    }
    h += `
      <div class="ev-year">${WH.fmtRange(e)}</div>
      <h2 class="ev-title">${WH.esc(e.t)}</h2>
      <div class="tags">${tagHtml(e)}</div>
      <ul class="ev-body">`;
    for (const line of e.b || []) {
      const m = line.match(/^([^｜]{1,8})｜(.*)$/);
      if (m) h += `<li><span class="lbl">${WH.esc(m[1])}</span><span class="txt">${WH.markup(m[2])}</span></li>`;
      else h += `<li><span class="txt">${WH.markup(line)}</span></li>`;
    }
    h += `</ul>`;
    if (refs.people.length || refs.terms.length) {
      h += `<div class="ev-refs">`;
      if (refs.people.length) h += `<div class="refrow"><span class="refh">人物</span>${refs.people.map(k => `<a class="chip person${PEOPLE[k] ? "" : " missing"}" data-person="${WH.esc(k)}">${WH.esc(k)}</a>`).join("")}</div>`;
      if (refs.terms.length) h += `<div class="refrow"><span class="refh">語句</span>${refs.terms.map(k => `<a class="chip term${TERMS[k] ? "" : " missing"}" data-term="${WH.esc(k)}">${WH.esc(k)}</a>`).join("")}</div>`;
      h += `</div>`;
    }
    const sids = WH.seriesOf(e).slice().sort((a, b) => (b === sid) - (a === sid));
    for (const sid2 of sids) {
      const s = WH.series(sid2); if (!s) continue;
      const sid = sid2;
      const list = sorted.filter(x => WH.seriesOf(x).includes(sid));
      const i = list.findIndex(x => x.id === e.id);
      const prev = list[i - 1], next = list[i + 1];
      h += `<div class="ev-series${sid === WH.ST.cur ? " active" : ""}"><div class="sh"><span class="refh">ストーリー</span><a class="slink" data-st-enter="${sid}" title="このストーリーで見る">${WH.esc(s.name)}</a><span class="sc">${i + 1} / ${list.length}</span></div>
        <div class="snav">${prev ? `<button data-ev="${prev.id}">← ${WH.esc(prev.t)}</button>` : "<span></span>"}${next ? `<button data-ev="${next.id}">${WH.esc(next.t)} →</button>` : "<span></span>"}</div></div>`;
    }
    // 同じ地域の前後
    const reg = sorted.filter(x => x.r === e.r);
    const ri = reg.findIndex(x => x.id === e.id);
    const near = reg.slice(Math.max(0, ri - 2), ri).concat(reg.slice(ri + 1, ri + 3));
    if (near.length && !WH.ST.cur) h += `<div class="ev-near"><div class="refh">${WH.esc(WH.region(e.r).name)}の前後の出来事</div><ul class="evlist">${near.map(x => evItem(x)).join("")}</ul></div>`;
    if (e.at) h += `<button class="btn-fly" data-fly="${e.id}">地図でこの場所を見る</button>`;
    h += `</article>`;
    pane.innerHTML = h;
    pane.scrollTop = 0;
    if (!opts || opts.tab !== false) P.tab("event");
  };

  P.showIntro = function (year) {
    const era = WH.eraOf(year);
    const list = sorted.filter(e => e.k === 1 && e.y >= era.from && e.y < era.to);
    $("#pane-event").innerHTML = `<div class="intro">
      <div class="ev-year">${WH.esc(era.name)}（${WH.fmtYear(era.from)}〜${WH.fmtYear(era.to)}）</div>
      <p class="muted">年表や地図のピンから出来事を選ぶと、ここに解説が出ます。下はこの時代の主な出来事です。</p>
      <ul class="evlist">${list.map(e => evItem(e)).join("") || "<li class='muted'>（この時代の出来事は準備中です）</li>"}</ul></div>`;
  };

  /* 地図の国・勢力をクリックしたとき */
  P.showPolity = function (info, year, snapYear) {
    const W = Math.max(60, WH.windowFor(year) * 3);
    const near = sorted.filter(e => e.at && Math.abs(e.y - year) <= W * 2 && d3.geoDistance(e.at, info.lonlat) < 0.28)
      .sort((a, b) => Math.abs(a.y - year) - Math.abs(b.y - year)).slice(0, 12).sort((a, b) => a.y - b.y);
    const grp = info.group && info.group !== info.name ? (WH.jaName(info.group, year) || info.group) : "";
    $("#pane-event").innerHTML = `<div class="polity">
      <div class="ev-year">${WH.fmtYear(snapYear)}時点の地図</div>
      <h2 class="ev-title">${WH.esc(info.ja || info.name)}</h2>
      ${info.ja && info.ja !== info.name ? `<div class="muted en">${WH.esc(info.name)}</div>` : ""}
      ${grp ? `<div class="muted">支配・帰属：${WH.esc(grp)}</div>` : ""}
      <div class="refh" style="margin-top:14px">この付近・この時代の出来事</div>
      <ul class="evlist">${near.map(e => evItem(e)).join("") || "<li class='muted'>近くに登録された出来事はありません</li>"}</ul></div>`;
    P.tab("event");
  };

  /* ---------- 同時代 ---------- */
  P.renderSame = function (year) {
    const W = WH.windowFor(year) * 2;
    const list = sorted.filter(e => (e.y2 != null ? e.y2 : e.y) >= year - W && e.y <= year + W);
    let h = `<div class="same-head"><b>${WH.fmtYear(year)}</b> の前後 ${W} 年に起きたこと</div>`;
    for (const r of REGIONS) {
      const L = list.filter(e => e.r === r.id);
      if (!L.length) continue;
      h += `<div class="same-reg"><div class="refh">${WH.esc(r.name)}</div><ul class="evlist">${L.map(e => evItem(e, e.y <= year && (e.y2 || e.y) >= year - 1 ? " now" : "")).join("")}</ul></div>`;
    }
    if (!list.length) h += `<p class="muted">この期間に登録された出来事はありません。年表を動かしてみてください。</p>`;
    $("#pane-same").innerHTML = h;
  };

  /* ---------- ストーリー ---------- */
  function chapLabel(c) { return `${WH.fmtYear(c.from)}〜${WH.fmtYear(c.to)}`; }
  function renderSeriesList(curEventId) {
    const pane = $("#pane-series");
    const sid = WH.ST.cur;
    if (sid) {
      const s = WH.ST.def(sid), L = WH.ST.events(sid), C = WH.ST.chapters(sid);
      const curE = curEventId && L.find(e => e.id === curEventId);
      const ci = curE ? WH.ST.chapterIdx(sid, curE.y) : -1;
      let h = `<div class="story"><div class="st-k">ストーリー</div><h2 class="ev-title">${WH.esc(s.name)}</h2><p class="muted">${WH.esc(s.d)}（${L.length}件・${C.length}章）</p>`;
      if (s.intro) h += `<ul class="ev-body">${s.intro.map(line => { const m = line.match(/^([^｜]{1,8})｜(.*)$/); return m ? `<li><span class="lbl">${WH.esc(m[1])}</span><span class="txt">${WH.markup(m[2])}</span></li>` : `<li><span class="txt">${WH.markup(line)}</span></li>`; }).join("")}</ul>`;
      h += `<div class="st-actions"><button class="primary" data-st-start>${curE ? "▶ 続きから" : "▶ 最初から見る"}</button><button data-st-auto>自動で再生</button><button data-st-exit>ストーリーを終える</button></div>`;
      C.forEach((c, k) => {
        const E = L.filter(e => WH.ST.chapterIdx(sid, e.y) === k);
        h += `<div class="chap${k === ci ? " cur" : ""}"><div class="chh"><span class="chn">第${k + 1}章</span><b>${WH.esc(c.t)}</b></div><div class="chy">${chapLabel(c)}</div>${c.d ? `<p>${WH.esc(c.d)}</p>` : ""}<ol class="evlist">${E.map(e => evItem(e, e.id === curEventId ? " now" : "")).join("")}</ol></div>`;
      });
      pane.innerHTML = h + `</div>`;
      return;
    }
    pane.innerHTML = `<div class="series"><p class="muted">テーマを選ぶと、年表・地図・解説がそのストーリーの出来事だけになり、章ごとに順番にたどれます（ストーリーモード）。</p>
      <ul class="slist">${SERIES.map(s => {
        const n = WH.ST.events(s.id).length, c = WH.ST.chapters(s.id).length;
        return `<li data-st-enter="${s.id}" class="${n ? "" : "empty"}"><b>${WH.esc(s.name)}</b><span class="n">${n}件・${c}章</span><span class="d">${WH.esc(s.d)}</span></li>`;
      }).join("")}</ul></div>`;
  }
  P.renderStory = function (curEventId) { renderSeriesList(curEventId); };
  P.openSeries = function () { renderSeriesList(); P.tab("series"); $("#pane-series").scrollTop = 0; };

  /* ---------- 用語・人物 ---------- */
  function dictEntries() {
    const out = [];
    if (dictFilter !== "person") for (const k in TERMS) out.push({ type: "term", k, s: TERMS[k].r || k, sub: TERMS[k].r || "" });
    if (dictFilter !== "term") for (const k in PEOPLE) out.push({ type: "person", k, s: PEOPLE[k].r || k, sub: PEOPLE[k].role || "" });
    const q = dictQuery.trim();
    const f = q ? out.filter(x => (x.k + " " + x.s + " " + (x.type === "term" ? (TERMS[x.k].en || "") : (PEOPLE[x.k].f || ""))).toLowerCase().includes(q.toLowerCase())) : out;
    const kana = s => s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
    return f.sort((a, b) => kana(a.s).localeCompare(kana(b.s), "ja"));
  }
  function renderDict() {
    const pane = $("#pane-dict");
    if (dictStack.length) { renderCard(dictStack[dictStack.length - 1]); return; }
    const list = dictEntries();
    const nT = Object.keys(TERMS).length, nP = Object.keys(PEOPLE).length;
    pane.innerHTML = `<div class="dict">
      <input type="search" class="dq" placeholder="用語・人物を絞り込み" value="${WH.esc(dictQuery)}">
      <div class="seg">${[["all", `すべて ${nT + nP}`], ["term", `用語 ${nT}`], ["person", `人物 ${nP}`]].map(([v, l]) => `<button data-df="${v}" class="${dictFilter === v ? "on" : ""}">${l}</button>`).join("")}</div>
      <ul class="dlist">${list.slice(0, 1500).map(x => `<li data-${x.type}="${WH.esc(x.k)}" class="${x.type}"><span class="dk">${WH.esc(x.k)}</span><span class="ds">${WH.esc(x.sub)}</span></li>`).join("")}</ul></div>`;
    const inp = pane.querySelector(".dq");
    inp.addEventListener("input", () => { dictQuery = inp.value; const pos = inp.selectionStart; renderDict(); const n = $("#pane-dict .dq"); n.focus(); n.setSelectionRange(pos, pos); });
  }
  function cardHtml(item, full) {
    const { type, k } = item;
    if (type === "term") {
      const t = TERMS[k] || { d: "（解説は準備中です）" };
      const ids = termIdx[k] || [];
      return `<div class="card term"><div class="ct">用語</div><h3>${WH.esc(k)}</h3>
        ${t.r ? `<div class="rd">${WH.esc(t.r)}</div>` : ""}${t.en ? `<div class="en">${WH.esc(t.en)}</div>` : ""}
        <p>${WH.markup(t.d)}</p>
        ${full ? relList(ids) : ids.length ? `<button class="more" data-open-term="${WH.esc(k)}">関連する出来事 ${ids.length}件</button>` : ""}</div>`;
    }
    const p = PEOPLE[k] || { d: "（解説は準備中です）" };
    const ids = personIdx[k] || [];
    const life = p.l ? `${p.l[0] != null ? WH.fmtYear(p.l[0]) : "?"}〜${p.l[1] != null ? WH.fmtYear(p.l[1]) : "?"}` : "";
    return `<div class="card person"><div class="ct">人物</div><h3>${WH.esc(k)}</h3>
      ${p.f ? `<div class="en">${WH.esc(p.f)}</div>` : ""}
      <div class="rd">${[life, p.role].filter(Boolean).map(WH.esc).join("　")}</div>
      <p>${WH.markup(p.d)}</p>
      ${full ? relList(ids) : ids.length ? `<button class="more" data-open-person="${WH.esc(k)}">関連する出来事 ${ids.length}件</button>` : ""}</div>`;
  }
  function relList(ids) {
    if (!ids.length) return "";
    const L = ids.map(i => byId[i]).filter(Boolean).sort((a, b) => a.y - b.y);
    return `<div class="refh" style="margin-top:12px">出てくる出来事</div><ul class="evlist">${L.map(e => evItem(e)).join("")}</ul>`;
  }
  function renderCard(item) {
    $("#pane-dict").innerHTML = `<div class="dict"><button class="back" data-dback>← ${dictStack.length > 1 ? "戻る" : "一覧へ"}</button>${cardHtml(item, true)}</div>`;
    $("#pane-dict").scrollTop = 0;
  }
  P.openDict = function (type, k) {
    hidePop();
    dictStack.push({ type, k });
    renderDict();
    P.tab("dict");
  };

  /* ---------- ポップアップ ---------- */
  const pop = () => $("#pop");
  function showPop(el, item) {
    const p = pop();
    p.innerHTML = `<button class="pop-x" data-popx>×</button>` + cardHtml(item, false);
    p.hidden = false;
    const r = el.getBoundingClientRect();
    const pw = p.offsetWidth, ph = p.offsetHeight;
    let x = r.left, y = r.bottom + 6;
    if (x + pw > innerWidth - 8) x = innerWidth - pw - 8;
    if (y + ph > innerHeight - 8) y = r.top - ph - 6;
    p.style.left = Math.max(8, x) + "px"; p.style.top = Math.max(8, y) + "px";
  }
  function hidePop() { const p = pop(); if (p) p.hidden = true; }

  function onDocClick(ev) {
    const t = ev.target.closest("[data-term],[data-person],[data-ev],[data-series],[data-df],[data-dback],[data-sback],[data-fly],[data-open-term],[data-open-person],[data-popx],[data-st-enter],[data-st-start],[data-st-auto],[data-st-exit],[data-st-overview]");
    if (!t) {
      if (!ev.target.closest("#pop")) hidePop();
      return;
    }
    const d = t.dataset;
    if (d.popx != null) { hidePop(); return; }
    if (d.openTerm) { P.openDict("term", d.openTerm); return; }
    if (d.openPerson) { P.openDict("person", d.openPerson); return; }
    if (d.ev) { hidePop(); WH.emit("select", d.ev); return; }
    if (d.fly) { WH.emit("fly", d.fly); return; }
    if (d.stEnter) { WH.emit("storyEnter", d.stEnter); return; }
    if (d.stStart != null) { WH.emit("storyStart"); return; }
    if (d.stAuto != null) { WH.emit("storyAuto"); return; }
    if (d.stExit != null) { WH.emit("storyExit"); return; }
    if (d.stOverview != null) { renderSeriesList(WH.ST.selId); P.tab("series"); return; }
    if (d.series) { P.openSeries(); return; }
    if (d.df) { dictFilter = d.df; renderDict(); return; }
    if (d.dback != null) { dictStack.pop(); renderDict(); return; }
    const inDictList = t.closest(".dlist");
    if (d.term != null) { ev.preventDefault(); inDictList ? P.openDict("term", d.term) : showPop(t, { type: "term", k: d.term }); return; }
    if (d.person != null) { ev.preventDefault(); inDictList ? P.openDict("person", d.person) : showPop(t, { type: "person", k: d.person }); return; }
  }

  P.indexes = () => ({ termIdx, personIdx });
})(window.WH);

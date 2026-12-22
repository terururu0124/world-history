/* 右側のパネル：出来事・ストーリー・用語人物（学習は quiz.js） */
(function (WH) {
  "use strict";
  const P = WH.panel = {};
  const $ = s => document.querySelector(s);
  let termIdx = {}, personIdx = {}, byId = {}, sorted = [];
  let dictFilter = "all", dictQuery = "", dictStack = [];
  let curEvent = null;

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
    WH.on("marks", () => {
      // ブックマークの表示を更新
      document.querySelectorAll("[data-bm]").forEach(b => {
        const on = WH.marks.isBm(b.dataset.bm);
        b.classList.toggle("on", on); b.textContent = on ? "★" : "☆";
        b.title = on ? "ブックマークを外す" : "ブックマークする";
      });
      document.querySelectorAll(".evi[data-ev]").forEach(li => li.classList.toggle("read", WH.marks.isRead(li.dataset.ev)));
    });
    renderSeriesList();
    renderDict();
  };

  P.tab = function (name) {
    document.querySelectorAll("#panel .tabs button").forEach(b => b.classList.toggle("on", b.dataset.tab === name));
    document.querySelectorAll("#panel .pane").forEach(p => p.classList.toggle("on", p.id === "pane-" + name));
    P.current = name;
    if (name === "study" && WH.quiz) WH.quiz.show();
    if (name === "series" && !WH.ST.cur) renderSeriesList();
  };
  P.current = "event";

  const tagHtml = e => `<span class="tag reg">${WH.esc(WH.region(e.r).name)}</span><span class="tag th th-${e.th}">${WH.esc(WH.theme(e.th).name)}</span><span class="tag">${WH.esc(WH.eraOf(e.y).name)}・${WH.century(e.y)}</span>`;
  const evItem = (e, extra) => `<li class="evi th-${e.th}${extra || ""}${WH.marks.isRead(e.id) ? " read" : ""}" data-ev="${e.id}"><span class="evi-y">${WH.fmtRange(e)}</span><span class="evi-t">${WH.esc(e.t)}</span></li>`;
  P.evItem = evItem;
  const bodyLines = lines => lines.map(line => {
    const m = line.match(/^([^｜]{1,8})｜(.*)$/);
    return m ? `<li><span class="lbl">${WH.esc(m[1])}</span><span class="txt">${WH.markup(m[2])}</span></li>` : `<li><span class="txt">${WH.markup(line)}</span></li>`;
  }).join("");

  /* ストーリーの中で、この出来事の前の出来事と「つなぎ」の文 */
  function linkOf(sid, e) {
    const L = WH.ST.events(sid), i = L.indexOf(e);
    const t = window.WH_LINKS && WH_LINKS[sid] && WH_LINKS[sid][e.id];
    return { prev: i > 0 ? L[i - 1] : null, text: t || null, i, n: L.length };
  }
  function linkHtml(sid, e) {
    const k = linkOf(sid, e);
    if (!k.prev || !k.text) return "";
    return `<div class="ev-link"><div class="lh">前の出来事から<a data-ev="${k.prev.id}">${WH.esc(k.prev.t)}（${WH.fmtRange(k.prev)}）</a></div><p>${WH.esc(k.text)}</p></div>`;
  }

  /* 同じころの世界：ほかの地域の近い時期の出来事を数件 */
  function sameTime(e, n) {
    const W = Math.max(WH.windowFor(e.y) * 2, 10);
    const cand = sorted.filter(x => x.r !== e.r && x.id !== e.id && Math.abs(x.y - e.y) <= W * 1.5);
    cand.sort((a, b) => ((a.k || 2) - (b.k || 2)) * W * 0.5 + Math.abs(a.y - e.y) - Math.abs(b.y - e.y));
    const out = [], regs = new Set();
    for (const x of cand) { if (regs.has(x.r)) continue; regs.add(x.r); out.push(x); if (out.length >= n) break; }
    return out.sort((a, b) => a.y - b.y);
  }
  function sameAll(year) {
    const W = WH.windowFor(year) * 2;
    const list = sorted.filter(e => (e.y2 != null ? e.y2 : e.y) >= year - W && e.y <= year + W);
    let h = `<div class="same-head">${WH.fmtYear(year)}の前後 ${W} 年に起きたこと</div>`;
    for (const r of REGIONS) {
      const L = list.filter(e => e.r === r.id);
      if (!L.length) continue;
      h += `<div class="same-reg"><div class="refh">${WH.esc(r.name)}</div><ul class="evlist">${L.map(e => evItem(e, e.id === (curEvent && curEvent.id) ? " now" : "")).join("")}</ul></div>`;
    }
    return h;
  }

  /* ---------- 出来事 ---------- */
  P.showEvent = function (e, opts) {
    curEvent = e;
    const pane = $("#pane-event");
    const refs = WH.refs(e);
    const sid = WH.ST.cur && WH.seriesOf(e).includes(WH.ST.cur) ? WH.ST.cur : null;
    let h = `<article class="ev">`;
    if (sid) {
      const L = WH.ST.events(sid), i = L.indexOf(e), C = WH.ST.chapters(sid), ci = WH.ST.chapterIdx(sid, e.y);
      h += `<div class="ev-chap"><a data-st-overview>${WH.esc(WH.ST.def(sid).name)}</a>${ci >= 0 ? `<span>第${ci + 1}章 ${WH.esc(C[ci].t)}</span>` : ""}<span class="n">${i + 1} / ${L.length}</span></div>`;
      h += linkHtml(sid, e);
    }
    h += `<div class="ev-head"><div class="ev-year">${WH.fmtRange(e)}</div>${WH.bmBtn("e:" + e.id)}</div>
      <h2 class="ev-title">${WH.esc(e.t)}</h2>
      <div class="tags">${tagHtml(e)}</div>
      <ul class="ev-body">${bodyLines(e.b || [])}</ul>`;
    if (e.nt) h += `<div class="ev-note"><span class="refh">年代について</span>${WH.esc(e.nt)}</div>`;
    if (refs.people.length || refs.terms.length) {
      h += `<div class="ev-refs">`;
      if (refs.people.length) h += `<div class="refrow"><span class="refh">人物</span>${refs.people.map(k => `<a class="chip person${PEOPLE[k] ? "" : " missing"}" data-person="${WH.esc(k)}">${WH.esc(k)}</a>`).join("")}</div>`;
      if (refs.terms.length) h += `<div class="refrow"><span class="refh">語句</span>${refs.terms.map(k => `<a class="chip term${TERMS[k] ? "" : " missing"}" data-term="${WH.esc(k)}">${WH.esc(k)}</a>`).join("")}</div>`;
      h += `</div>`;
    }
    // 地図に出ている補足（移動ルート・補った範囲）
    const routes = (window.WH_ROUTES || []).filter(r => r.ev.includes(e.id));
    const ovs = (window.WH_OVERLAYS || []).filter(o => o.ev.includes(e.id));
    if (routes.length || ovs.length) {
      h += `<div class="ev-mapnote">${routes.map(r => `<div><i class="rsw" style="--rc:${r.color}"></i>地図に移動ルートを表示：${WH.esc(r.name)}</div>`).join("")}${ovs.map(o => `<div><i class="osw"></i>${WH.esc(o.name)}。${WH.esc(o.note)}</div>`).join("")}</div>`;
    }
    // ストーリー（どのストーリーの何番目か）
    const sids = WH.seriesOf(e).slice().sort((a, b) => (b === sid) - (a === sid));
    sids.forEach((sid2, idx) => {
      const s = WH.series(sid2); if (!s) return;
      const k = linkOf(sid2, e);
      h += `<div class="ev-series${sid2 === WH.ST.cur ? " active" : ""}"><div class="sh"><span class="refh">ストーリー</span><a class="slink" data-st-enter="${sid2}" data-st-e="${e.id}" title="このストーリーで見る">${WH.esc(s.name)}</a><span class="sc">${k.i + 1} / ${k.n}</span></div>`;
      if (!sid && idx === 0 && k.prev && k.text) h += `<p class="ev-link-s"><span>前の出来事「<a data-ev="${k.prev.id}">${WH.esc(k.prev.t)}</a>」から：</span>${WH.esc(k.text)}</p>`;
      h += `</div>`;
    });
    // 同じころの世界
    const same = sameTime(e, 5);
    if (same.length) {
      h += `<div class="ev-same"><div class="refh">同じころの世界</div><ul class="evlist">${same.map(x => evItem(x)).join("")}</ul>
        <button class="more" data-same-all="${e.y}">同じころの出来事をすべて見る</button><div class="same-all" hidden></div></div>`;
    }
    h += WH.srcHtml("e", e.id);
    if (e.at) h += `<button class="btn-fly" data-fly="${e.id}">地図でこの場所を見る</button>`;
    h += `</article>`;
    pane.innerHTML = h;
    pane.scrollTop = 0;
    if (!opts || opts.tab !== false) P.tab("event");
  };

  P.showIntro = function (year) {
    curEvent = null;
    const era = WH.eraOf(year);
    const list = sorted.filter(e => e.k === 1 && e.y >= era.from && e.y < era.to);
    $("#pane-event").innerHTML = `<div class="intro">
      <div class="ev-year">${WH.esc(era.name)}（${WH.fmtYear(era.from)}〜${WH.fmtYear(era.to)}）</div>
      <p class="muted">年表や地図のピンから出来事を選ぶと、ここに解説が出ます。地図の下の「次へ」で順番にたどることもできます。下はこの時代の主な出来事です。</p>
      <ul class="evlist">${list.map(e => evItem(e)).join("") || "<li class='muted'>（この時代の出来事は準備中です）</li>"}</ul></div>`;
  };

  /* 地図の国・勢力をクリックしたとき */
  P.showPolity = function (info, year, snapYear) {
    curEvent = null;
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

  /* ---------- ストーリー ---------- */
  function chapLabel(c) { return `${WH.fmtYear(c.from)}〜${WH.fmtYear(c.to)}`; }
  function progress(ids) {
    const n = WH.marks.readCount(ids), N = ids.length;
    return `<span class="prog" title="開いた出来事 ${n} / ${N}"><i style="width:${N ? Math.round(n / N * 100) : 0}%"></i></span><span class="progn">${n}/${N}</span>`;
  }
  function renderSeriesList(curEventId) {
    const pane = $("#pane-series");
    const sid = WH.ST.cur;
    if (sid) {
      const s = WH.ST.def(sid), L = WH.ST.events(sid), C = WH.ST.chapters(sid);
      const curE = curEventId && L.find(e => e.id === curEventId);
      const ci = curE ? WH.ST.chapterIdx(sid, curE.y) : -1;
      let h = `<div class="story"><div class="st-k">ストーリー</div><h2 class="ev-title">${WH.esc(s.name)}</h2><p class="muted">${WH.esc(s.d)}（${L.length}件・${C.length}章）</p>
        <div class="st-prog">既読 ${progress(L.map(e => e.id))}</div>`;
      if (s.intro) h += `<ul class="ev-body">${bodyLines(s.intro)}</ul>`;
      h += `<div class="st-actions"><button class="primary" data-st-start>${curE ? "▶ 続きから" : "▶ 最初から見る"}</button><button data-st-auto>自動で再生</button><button data-st-quiz="${sid}">このストーリーでクイズ</button><button data-st-exit>ストーリーを終える</button></div>`;
      C.forEach((c, k) => {
        const E = L.filter(e => WH.ST.chapterIdx(sid, e.y) === k);
        h += `<div class="chap${k === ci ? " cur" : ""}"><div class="chh"><span class="chn">第${k + 1}章</span><b>${WH.esc(c.t)}</b><span class="chp">${WH.marks.readCount(E.map(e => e.id))}/${E.length}</span></div><div class="chy">${chapLabel(c)}</div>${c.d ? `<p>${WH.esc(c.d)}</p>` : ""}<ol class="evlist">${E.map(e => evItem(e, e.id === curEventId ? " now" : "")).join("")}</ol></div>`;
      });
      pane.innerHTML = h + `</div>`;
      return;
    }
    pane.innerHTML = `<div class="series"><p class="muted">テーマを選ぶと、年表・地図・解説がそのストーリーの出来事だけになり、章ごとに順番にたどれます（ストーリーモード）。バーは開いた出来事の割合です。</p>
      <ul class="slist">${SERIES.map(s => {
        const L = WH.ST.events(s.id), c = WH.ST.chapters(s.id).length;
        return `<li data-st-enter="${s.id}" class="${L.length ? "" : "empty"}"><b>${WH.esc(s.name)}</b><span class="n">${L.length}件・${c}章</span><span class="d">${WH.esc(s.d)}</span><span class="sp">${progress(L.map(e => e.id))}</span></li>`;
      }).join("")}</ul></div>`;
  }
  P.renderStory = function (curEventId) { renderSeriesList(curEventId); };
  P.openSeries = function () { renderSeriesList(); P.tab("series"); $("#pane-series").scrollTop = 0; };

  /* ---------- 用語・人物 ---------- */
  function dictEntries() {
    const out = [];
    if (dictFilter !== "person" && dictFilter !== "bm") for (const k in TERMS) out.push({ type: "term", k, s: TERMS[k].r || k, sub: TERMS[k].r || "" });
    if (dictFilter !== "term" && dictFilter !== "bm") for (const k in PEOPLE) out.push({ type: "person", k, s: PEOPLE[k].r || k, sub: PEOPLE[k].role || "" });
    if (dictFilter === "bm") for (const key of WH.marks.bms()) {
      const k = key.slice(2);
      if (key[0] === "t" && TERMS[k]) out.push({ type: "term", k, s: TERMS[k].r || k, sub: TERMS[k].r || "" });
      if (key[0] === "p" && PEOPLE[k]) out.push({ type: "person", k, s: PEOPLE[k].r || k, sub: PEOPLE[k].role || "" });
    }
    const q = WH.norm(dictQuery);
    const f = q ? out.filter(x => WH.norm(x.k + " " + x.s + " " + (x.type === "term" ? (TERMS[x.k].en || "") : (PEOPLE[x.k].f || ""))).includes(q)) : out;
    const kana = s => s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
    return f.sort((a, b) => kana(a.s).localeCompare(kana(b.s), "ja"));
  }
  function renderDict() {
    const pane = $("#pane-dict");
    if (dictStack.length) { renderCard(dictStack[dictStack.length - 1]); return; }
    const list = dictEntries();
    const nT = Object.keys(TERMS).length, nP = Object.keys(PEOPLE).length;
    const nB = WH.marks.bms().filter(k => k[0] !== "e").length;
    pane.innerHTML = `<div class="dict">
      <input type="search" class="dq" placeholder="用語・人物を絞り込み（ひらがな可）" value="${WH.esc(dictQuery)}">
      <div class="seg">${[["all", `すべて ${nT + nP}`], ["term", `用語 ${nT}`], ["person", `人物 ${nP}`], ["bm", `★ ${nB}`]].map(([v, l]) => `<button data-df="${v}" class="${dictFilter === v ? "on" : ""}">${l}</button>`).join("")}</div>
      <ul class="dlist">${list.slice(0, 1500).map(x => `<li data-${x.type}="${WH.esc(x.k)}" class="${x.type}"><span class="dk">${WH.esc(x.k)}</span><span class="ds">${WH.esc(x.sub)}</span></li>`).join("") || `<li class="muted none">${dictFilter === "bm" ? "ブックマークした用語・人物はまだありません（解説の ☆ で追加できます）" : "見つかりませんでした"}</li>`}</ul></div>`;
    const inp = pane.querySelector(".dq");
    inp.addEventListener("input", () => { dictQuery = inp.value; const pos = inp.selectionStart; renderDict(); const n = $("#pane-dict .dq"); n.focus(); n.setSelectionRange(pos, pos); });
  }
  function cardHtml(item, full) {
    const { type, k } = item;
    if (type === "term") {
      const t = TERMS[k] || { d: "（解説は準備中です）" };
      const ids = termIdx[k] || [];
      return `<div class="card term"><div class="ct">用語${WH.bmBtn("t:" + k)}</div><h3>${WH.esc(k)}</h3>
        ${t.r ? `<div class="rd">${WH.esc(t.r)}</div>` : ""}${t.en ? `<div class="en">${WH.esc(t.en)}</div>` : ""}
        <p>${WH.markup(t.d)}</p>${WH.srcHtml("t", k)}
        ${full ? relList(ids) : ids.length ? `<button class="more" data-open-term="${WH.esc(k)}">関連する出来事 ${ids.length}件</button>` : ""}</div>`;
    }
    const p = PEOPLE[k] || { d: "（解説は準備中です）" };
    const ids = personIdx[k] || [];
    return `<div class="card person"><div class="ct">人物${WH.bmBtn("p:" + k)}</div><h3>${WH.esc(k)}</h3>
      ${p.f ? `<div class="en">${WH.esc(p.f)}</div>` : ""}
      <div class="rd">${[WH.lifeOf(p), p.role].filter(Boolean).map(WH.esc).join("　")}</div>
      <p>${WH.markup(p.d)}</p>${p.nt ? `<div class="ev-note"><span class="refh">生没年について</span>${WH.esc(p.nt)}</div>` : ""}${WH.srcHtml("p", k)}
      ${full ? relList(ids) : ids.length ? `<button class="more" data-open-person="${WH.esc(k)}">関連する出来事 ${ids.length}件</button>` : ""}</div>`;
  }
  P.cardHtml = cardHtml;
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
  P.hidePop = hidePop;

  function onDocClick(ev) {
    const t = ev.target.closest("[data-term],[data-person],[data-ev],[data-series],[data-df],[data-dback],[data-fly],[data-open-term],[data-open-person],[data-popx],[data-st-enter],[data-st-start],[data-st-auto],[data-st-exit],[data-st-overview],[data-st-quiz],[data-bm],[data-same-all]");
    if (!t) {
      if (!ev.target.closest("#pop")) hidePop();
      return;
    }
    if (t.closest("#pane-study") && !t.dataset.ev && !t.dataset.term && !t.dataset.person && t.dataset.bm == null) return; // 学習タブは quiz.js が扱う
    const d = t.dataset;
    if (d.bm != null) { ev.preventDefault(); ev.stopPropagation(); WH.marks.toggleBm(d.bm); if (dictFilter === "bm" && t.closest("#pane-dict") && !dictStack.length) renderDict(); return; }
    if (d.sameAll != null) {
      const box = t.parentNode.querySelector(".same-all");
      box.hidden = !box.hidden;
      if (!box.hidden) box.innerHTML = sameAll(+d.sameAll);
      t.textContent = box.hidden ? "同じころの出来事をすべて見る" : "閉じる";
      return;
    }
    if (d.popx != null) { hidePop(); return; }
    if (d.openTerm) { P.openDict("term", d.openTerm); return; }
    if (d.openPerson) { P.openDict("person", d.openPerson); return; }
    if (d.ev) { hidePop(); WH.emit("select", d.ev); return; }
    if (d.fly) { WH.emit("fly", d.fly); return; }
    if (d.stEnter) { WH.emit("storyEnter", { id: d.stEnter, e: d.stE || null }); return; }
    if (d.stStart != null) { WH.emit("storyStart"); return; }
    if (d.stAuto != null) { WH.emit("storyAuto"); return; }
    if (d.stExit != null) { WH.emit("storyExit"); return; }
    if (d.stQuiz) { P.tab("study"); if (WH.quiz) WH.quiz.setScope("s:" + d.stQuiz); return; }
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

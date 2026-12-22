/* 全体のつなぎ：年・選択中の出来事・地図の時点を管理する */
(function (WH) {
  "use strict";
  const $ = s => document.querySelector(s);
  const state = { year: -27, sel: null, playing: false, story: null, snapOverride: null, snapShown: null };
  let evs = [], byId = {};

  /* その年の前後に地図へピンを出す幅（年）。地図の時点とのずれの許容幅にも使う */
  WH.windowFor = function (y) {
    const e = WH.eraOf(y).id;
    return { pre: 500, anc: 120, cla: 40, med: 40, ear: 20, mod: 8, con: 5 }[e] || 30;
  };

  async function start() {
    evs = EVENTS.slice().sort((a, b) => a.y - b.y || (a.k || 2) - (b.k || 2));
    evs.forEach(e => (byId[e.id] = e));

    buildEras();
    buildLegend();
    WH.panel.init(evs);
    if (WH.quiz) WH.quiz.init(evs);
    WH.timeline.init($("#timeline"));
    WH.timeline.setEvents(evs);

    setTheme(WH.store.get("theme", "paper"));

    await WH.map.init($("#map"));
    setMapMode(WH.store.get("mapmode", "simple"));
    setTint(WH.store.get("tint", 22));

    WH.on("year", y => { stopPlay(); clearSelection(); state.snapOverride = null; setYear(y); });
    WH.on("select", id => { stopPlay(); select(id); });
    WH.on("fly", id => { const e = byId[id]; if (e) WH.map.flyTo(e.at, e.z || 4); });
    WH.on("snap", s => onSnap(s));
    WH.on("polity", info => {
      const s = WH.map.current();
      WH.panel.showPolity(info, state.year, s ? s.y : state.year);
    });
    WH.on("storyEnter", a => { const o = typeof a === "string" ? { id: a } : a; enterStory(o.id, { e: o.e }); });
    WH.on("storyStart", () => storyStart());
    WH.on("storyAuto", () => { if (!state.sel) storyStart(); play(true); });
    WH.on("storyExit", () => exitStory());
    WH.on("marks", () => { if (WH.panel.current === "series") WH.panel.renderStory(state.sel); });

    bindUi();

    // URL の #s=… / #e=… / #y=… から開始
    const h = parseHash();
    if (h.s && WH.ST.def(h.s)) { enterStory(h.s, { e: h.e, instant: true }); }
    else if (h.e && byId[h.e]) { select(h.e, { instant: true }); WH.timeline.showRange(byId[h.e].y - 300, byId[h.e].y + 300, 0); }
    else {
      const y = h.y != null ? WH.clampYear(h.y) : WH.store.get("year", -27);
      await setYear(y);
      WH.timeline.showRange(-800, 600, 0);
      WH.panel.showIntro(y);
    }
    updateNav();
  }

  /* ---------- 年と地図の時点 ---------- */
  function snapForEvent(e) {
    if (e.ms != null && WH.map.snapByYear(e.ms)) return e.ms;
    return WH.map.snapNearest(e.y).y;
  }
  async function setYear(y, opts) {
    y = WH.clampYear(y);
    state.year = y;
    $("#yearbig").textContent = WH.fmtYear(y);
    const era = WH.eraOf(y);
    $("#erainfo").textContent = `${era.name}・${WH.century(y)}`;
    WH.timeline.setYear(y);
    updatePins();
    updateNav();
    if (!opts || !opts.keepHash) setHash(state.sel ? { e: state.sel } : { y });
    if (state.story) updateStoryBands();
    WH.store.set("year", y);
    let snapY = null;
    if (state.snapOverride != null) snapY = state.snapOverride;
    else if (opts && opts.snapY != null) snapY = opts.snapY;
    await WH.map.setYear(y, snapY);
  }
  function clearSelection() {
    if (!state.sel) return;
    state.sel = null; WH.ST.selId = null;
    WH.timeline.setSelected(null);
    WH.map.setEventFocus(null);
    WH.map.setRoutes([]); WH.map.setOverlays([]);
    updateLegend([], []);
    updateNav();
  }
  /* 地図の時点が変わったとき：表示・警告・ボタン */
  function onSnap(s) {
    state.snapShown = s.y;
    const e = state.sel && byId[state.sel];
    $("#snapinfo").textContent = `地図：${WH.fmtYear(s.y)}時点の勢力図`;
    const nb = WH.map.snapNeighbors(s.y);
    $("#snap-prev").disabled = !nb.prev; $("#snap-next").disabled = !nb.next;
    $("#snap-prev").title = nb.prev ? `${WH.fmtYear(nb.prev.y)}時点の地図にする` : "";
    $("#snap-next").title = nb.next ? `${WH.fmtYear(nb.next.y)}時点の地図にする` : "";
    $("#snap-auto").hidden = state.snapOverride == null;
    // 出来事（または表示中の年）と地図の時点の差
    const a = e ? e.y : state.year, b = e && e.y2 != null ? e.y2 : a;
    const diff = s.y < a ? s.y - a : s.y > b ? s.y - b : 0;
    const tol = WH.windowFor(a);
    const w = $("#snapwarn");
    if (Math.abs(diff) > tol) {
      const who = e ? "出来事" : "表示中の年";
      w.innerHTML = `<b>⚠ 地図は${who}の${Math.abs(diff)}年${diff < 0 ? "前" : "後"}の状態です</b><span>${diff < 0 ? "この間に国境が変わっている可能性があります。" : "まだ起きていない変化が含まれている可能性があります。"}${nb.next && diff < 0 || nb.prev && diff > 0 ? "◀ ▶ で時点を切り替えられます。" : ""}</span>`;
      w.hidden = false;
    } else w.hidden = true;
    // 出来事の勢力
    const pol = e ? WH.map.eventPolity() : null;
    const ep = $("#evpol");
    if (pol) { ep.innerHTML = `<i></i>強調：${WH.esc(pol)}`; ep.hidden = false; } else ep.hidden = true;
  }
  function shiftSnap(dir) {
    const nb = WH.map.snapNeighbors(state.snapShown);
    const t = dir < 0 ? nb.prev : nb.next;
    if (!t) return;
    stopPlay();
    state.snapOverride = t.y;
    WH.map.setYear(state.year, t.y);
  }
  function snapAuto() {
    state.snapOverride = null;
    const e = state.sel && byId[state.sel];
    WH.map.setYear(state.year, e ? snapForEvent(e) : null);
  }

  function updatePins() {
    const y = state.year, W = WH.windowFor(y);
    let list;
    if (state.story) {
      // ストーリー中：今の章の出来事だけ
      const ci = WH.ST.chapterIdx(state.story, y);
      list = WH.ST.events(state.story).filter(e => e.at && WH.ST.chapterIdx(state.story, e.y) === ci);
    } else list = evs.filter(e => e.at && ((e.y2 != null ? e.y2 : e.y) >= y - W && e.y <= y + W));
    const sel = state.sel && byId[state.sel];
    if (sel && sel.at && !list.includes(sel)) list.push(sel);
    WH.map.setPins(list, state.sel);
  }

  function select(id, opts) {
    const e = byId[id];
    if (!e) return;
    if (state.story && !WH.seriesOf(e).includes(state.story)) exitStory({ keep: true });
    state.sel = id;
    state.snapOverride = null;
    WH.ST.selId = id;
    WH.marks.markRead(id);
    WH.timeline.setSelected(id);
    WH.timeline.ensureVisible(e.y);
    WH.panel.showEvent(e);
    // 出来事の勢力の強調・移動ルート・補った範囲
    WH.map.setEventFocus(e.at || null, e.pl || null);
    const routes = (window.WH_ROUTES || []).filter(r => r.ev.includes(id));
    const ovs = (window.WH_OVERLAYS || []).filter(o => o.ev.includes(id));
    WH.map.setRoutes(routes);
    WH.map.setOverlays(ovs);
    updateLegend(routes, ovs);
    setYear(e.y, { keepHash: true, snapY: snapForEvent(e) });
    setHash({ e: id });
    if (!opts || opts.fly !== false) {
      const dur = opts && opts.instant ? 0 : null;
      if (routes.length) WH.map.flyToGeo({ type: "MultiLineString", coordinates: routes.flatMap(r => r.legs).concat(e.at ? [[e.at, e.at]] : []) }, Math.max(e.z || 4, 3), dur);
      else if (ovs.length) WH.map.flyToGeo({ type: "GeometryCollection", geometries: ovs.map(o => o.geo).concat(e.at ? [{ type: "Point", coordinates: e.at }] : []) }, Math.max(e.z || 4, 3), dur);
      else if (e.at) WH.map.flyTo(e.at, e.z || 4, dur);
    }
    if (state.story) WH.panel.renderStory(id);
    updateNav();
  }
  function updateLegend(routes, ovs) {
    const el = $("#maplegend");
    if (!routes.length && !ovs.length) { el.hidden = true; el.innerHTML = ""; return; }
    el.innerHTML = routes.map(r => `<div><i class="rsw" style="--rc:${r.color}"></i>${WH.esc(r.name)}</div>`).join("") +
      ovs.map(o => `<div><i class="osw"></i>${WH.esc(o.name)}</div>`).join("");
    el.hidden = false;
  }

  /* ---------- ストーリーモード ---------- */
  function enterStory(id, opts) {
    const s = WH.ST.def(id);
    if (!s) return;
    stopPlay();
    state.story = WH.ST.cur = id;
    const L = WH.ST.events(id);
    WH.timeline.setEvents(L);
    WH.timeline.setLanes(WH.ST.lanes(id));
    WH.map.setFocus(s.hl || null);
    const [a, b] = WH.ST.range(id);
    WH.timeline.showRange(a, b, opts && opts.instant ? 0 : 600, 0.05);
    document.body.classList.add("in-story");
    if (opts && opts.e && L.some(e => e.id === opts.e)) select(opts.e, { instant: opts.instant });
    else {
      clearSelection();
      state.snapOverride = null;
      setYear(L.length ? L[0].y : a, { keepHash: true });
      if (s.view) WH.map.flyTo(s.view.at, s.view.z, opts && opts.instant ? 0 : null);
      WH.panel.renderStory(null);
      WH.panel.tab("series");
      document.getElementById("pane-series").scrollTop = 0;
      setHash({ s: id });
    }
    updateStoryBands();
    updateNav();
  }
  function exitStory(opts) {
    if (!state.story) return;
    stopPlay();
    state.story = WH.ST.cur = null;
    WH.timeline.setEvents(evs);
    WH.timeline.setLanes(null);
    WH.timeline.setBands(null);
    WH.map.setFocus(null);
    document.body.classList.remove("in-story");
    WH.panel.renderStory(null);
    if (!opts || !opts.keep) {
      updatePins();
      if (state.sel) WH.panel.showEvent(byId[state.sel], { tab: false });
      setHash(state.sel ? { e: state.sel } : { y: state.year });
    }
    updateNav();
  }
  function storyStart() {
    if (!state.story) return;
    const L = WH.ST.events(state.story);
    if (!L.length) return;
    const cur = state.sel && L.find(e => e.id === state.sel);
    select(cur ? cur.id : L[0].id);
    WH.panel.tab("event");
  }
  function updateStoryBands() {
    const id = state.story; if (!id) return;
    const C = WH.ST.chapters(id), ci = WH.ST.chapterIdx(id, state.year);
    WH.timeline.setBands(C.map((c, k) => ({ id: "c" + k, name: `${k + 1}. ${c.t}`, from: c.from, to: c.to, cur: k === ci })));
  }

  /* ---------- 前へ・次へ（地図の下にまとめる） ---------- */
  function navList() {
    return state.story ? WH.ST.events(state.story) : evs.filter(e => (e.k || 2) <= 2 || e.id === state.sel);
  }
  function navIndex(list) {
    if (state.sel) return list.findIndex(e => e.id === state.sel);
    return -1;
  }
  function step(dir) {
    const list = navList();
    let i = navIndex(list), n;
    if (i >= 0) n = list[i + dir];
    else {
      // 選択がないときは、表示中の年の次（前）の出来事へ
      n = dir > 0 ? list.find(e => e.y >= state.year) : list.slice().reverse().find(e => e.y < state.year);
      if (!n) n = dir > 0 ? list[0] : list[list.length - 1];
    }
    if (n) select(n.id);
    return !!n;
  }
  function updateNav() {
    const list = navList(), i = navIndex(list);
    const st = state.story && WH.ST.def(state.story);
    $("#nb-k").textContent = st ? "ストーリー" : "出来事";
    $("#nb-name").textContent = st ? st.name : "";
    if (st) {
      const C = WH.ST.chapters(state.story), ci = WH.ST.chapterIdx(state.story, state.year);
      $("#nb-chap").textContent = ci >= 0 ? `第${ci + 1}章 ${C[ci].t}` : "";
    } else $("#nb-chap").textContent = state.sel ? "" : "重要な出来事を年代順に";
    $("#nb-n").textContent = i >= 0 ? `${i + 1} / ${list.length}` : `${list.length}件`;
    $("#nb-prev").disabled = i === 0;
    $("#nb-next").disabled = i >= 0 && i >= list.length - 1;
    const p = list[i - 1], n = i >= 0 ? list[i + 1] : null;
    $("#nb-prev").title = p ? `前：${p.t}（←）` : "前の出来事（←）";
    $("#nb-next").title = n ? `次：${n.t}（→）` : "次の出来事（→）";
    updatePlayLabel();
  }
  function updatePlayLabel() {
    $("#nb-play").textContent = state.playing ? "❚❚ 停止" : (state.story ? "▶ 自動再生" : "▶ 国境の変化");
    $("#nb-play").title = state.story ? "出来事を7秒ごとに自動で進める（スペース）" : "地図の時点を順に切り替えて、国境の移り変わりを見る（スペース）";
  }

  /* ---------- 再生 ----------
     ストーリー中：出来事を順に自動で進める
     ふだん：地図の時点を順に切り替えて国境の変化を見せる */
  let timer = 0;
  function play(on) {
    state.playing = on;
    clearInterval(timer);
    updatePlayLabel();
    if (!on) return;
    if (state.story) {
      if (!state.sel) storyStart();
      timer = setInterval(() => { if (!step(1)) stopPlay(); }, 7000);
      return;
    }
    clearSelection();
    state.snapOverride = null;
    const snaps = WH.map.snaps();
    let i = snaps.findIndex(x => x.y === state.snapShown);
    if (i < 0 || i >= snaps.length - 1) i = snaps.findIndex(x => x.y >= -3000) - 1;
    const tick = () => {
      i++;
      if (i >= snaps.length) { stopPlay(); return; }
      const y = snaps[i].y;
      setYear(y);
      WH.timeline.ensureVisible(y);
      if (i >= snaps.length - 1) stopPlay();
    };
    tick();
    timer = setInterval(tick, 1900);
  }
  function stopPlay() { if (state.playing) play(false); }

  function buildEras() {
    const nav = $("#eras");
    nav.innerHTML = ERAS.map(e => `<button data-era="${e.id}" title="${WH.fmtYear(e.from)}〜${WH.fmtYear(e.to)}">${e.name}</button>`).join("") +
      `<button class="stories-btn" data-stories title="テーマを選んで順番にたどる">ストーリー</button>`;
    nav.addEventListener("click", ev => {
      const b = ev.target.closest("button"); if (!b) return;
      if (b.dataset.stories != null) { WH.panel.openSeries(); return; }
      const e = ERAS.find(x => x.id === b.dataset.era);
      stopPlay();
      if (state.story) exitStory();
      WH.timeline.showRange(e.from, e.to);
      clearSelection();
      state.snapOverride = null;
      setYear(e.from + Math.round((e.to - e.from) * 0.1));
      WH.panel.showIntro(e.from + 1);
      WH.panel.tab("event");
      updateNav();
    });
  }
  function buildLegend() {
    $("#legend").innerHTML = THEMES.map(t => `<span class="lg th-${t.id}"><i></i>${t.name}</span>`).join("");
  }

  function setMapMode(m) {
    WH.map.setMode(m);
    document.querySelectorAll("#modeseg button").forEach(b => b.classList.toggle("on", b.dataset.mode === m));
    WH.store.set("mapmode", m);
  }
  function setTint(v) {
    $("#mapwrap").style.setProperty("--real-tint", (v / 100).toFixed(2));
    $("#tint").value = v;
    WH.store.set("tint", +v);
  }
  function setTheme(t) {
    document.documentElement.dataset.theme = t;
    WH.map.palette = t === "night" ? "night" : "paper";
    if (WH.map.recolor) WH.map.recolor();
    WH.store.set("theme", t);
  }

  function bindUi() {
    $("#nb-prev").onclick = () => { stopPlay(); step(-1); };
    $("#nb-next").onclick = () => { stopPlay(); step(1); };
    $("#nb-play").onclick = () => play(!state.playing);
    $("#nb-list").onclick = () => { WH.panel.renderStory(state.sel); WH.panel.tab("series"); };
    $("#nb-exit").onclick = () => exitStory();
    $("#snap-prev").onclick = () => shiftSnap(-1);
    $("#snap-next").onclick = () => shiftSnap(1);
    $("#snap-auto").onclick = () => snapAuto();
    $("#btn-theme").onclick = () => setTheme(document.documentElement.dataset.theme === "night" ? "paper" : "night");
    $("#btn-about").onclick = () => { $("#about").hidden = false; };
    $("#about").addEventListener("click", ev => { if (ev.target.id === "about" || ev.target.dataset.close != null) $("#about").hidden = true; });
    document.querySelectorAll("#maptools [data-z]").forEach(b => b.onclick = () => {
      const z = b.dataset.z;
      if (z === "in") WH.map.zoomBy(1.6); else if (z === "out") WH.map.zoomBy(1 / 1.6); else WH.map.home();
    });
    $("#tg-labels").onchange = ev => WH.map.setShowLabels(ev.target.checked);
    $("#tg-pins").onchange = ev => WH.map.setShowPins(ev.target.checked);
    document.querySelectorAll("#modeseg button").forEach(b => b.onclick = () => setMapMode(b.dataset.mode));
    $("#tint").oninput = ev => setTint(ev.target.value);

    document.addEventListener("keydown", ev => {
      const tag = (ev.target.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") { if (ev.key === "Escape") ev.target.blur(); return; }
      if (ev.target.closest && ev.target.closest("#pane-study")) return; // クイズ中のキー操作は quiz.js
      if (ev.key === "ArrowRight") { ev.preventDefault(); stopPlay(); step(1); }
      else if (ev.key === "ArrowLeft") { ev.preventDefault(); stopPlay(); step(-1); }
      else if (ev.key === " ") { ev.preventDefault(); play(!state.playing); }
      else if (ev.key === "/") { ev.preventDefault(); $("#q").focus(); }
      else if (ev.key === "Escape") { if (!$("#about").hidden) $("#about").hidden = true; else if (state.story) exitStory(); }
    });

    // 検索（ひらがな・カタカナ・＝の有無を区別しない）
    const q = $("#q"), res = $("#qres");
    const idx = {
      ev: evs.map(e => ({ e, t: WH.norm(e.t), b: WH.norm(WH.plain((e.b || []).join(" "))) })),
      term: Object.keys(TERMS).map(k => ({ k, s: WH.norm(k + " " + (TERMS[k].r || "") + " " + (TERMS[k].en || "")) , kk: WH.norm(k), r: WH.norm(TERMS[k].r || "") })),
      person: Object.keys(PEOPLE).map(k => ({ k, s: WH.norm(k + " " + (PEOPLE[k].r || "") + " " + (PEOPLE[k].f || "")), kk: WH.norm(k), r: WH.norm(PEOPLE[k].r || "") }))
    };
    const run = () => {
      const s = WH.norm(q.value.trim());
      if (!s) { res.hidden = true; return; }
      const out = [];
      for (const x of idx.ev) if (x.t.includes(s) || x.b.includes(s)) out.push({ kind: "出来事", label: x.e.t, sub: WH.fmtRange(x.e), act: () => { stopPlay(); select(x.e.id); }, score: x.t.startsWith(s) ? -0.5 : x.t.includes(s) ? 0 : 2 });
      for (const x of idx.term) if (x.s.includes(s)) out.push({ kind: "用語", label: x.k, sub: TERMS[x.k].r || "", act: () => WH.panel.openDict("term", x.k), score: x.kk.startsWith(s) || x.r.startsWith(s) ? -1 : 1 });
      for (const x of idx.person) if (x.s.includes(s)) out.push({ kind: "人物", label: x.k, sub: PEOPLE[x.k].role || "", act: () => WH.panel.openDict("person", x.k), score: x.kk.startsWith(s) || x.r.startsWith(s) ? -1 : 1 });
      out.sort((a, b) => a.score - b.score);
      res.innerHTML = out.slice(0, 30).map((o, i) => `<div class="qr" data-i="${i}"><span class="qk">${o.kind}</span><span class="ql">${WH.esc(o.label)}</span><span class="qs">${WH.esc(o.sub)}</span></div>`).join("") || `<div class="qr none">見つかりませんでした</div>`;
      res.hidden = false;
      res.onclick = ev => { const r = ev.target.closest(".qr[data-i]"); if (!r) return; out[+r.dataset.i].act(); res.hidden = true; q.blur(); };
      q.onkeydown = ev => { if (ev.key === "Enter" && out[0]) { out[0].act(); res.hidden = true; q.blur(); } };
    };
    q.addEventListener("input", run);
    q.addEventListener("focus", run);
    document.addEventListener("click", ev => { if (!ev.target.closest(".search")) res.hidden = true; });

    window.addEventListener("hashchange", () => {
      const h = parseHash();
      if (h.s && h.s !== state.story && WH.ST.def(h.s)) enterStory(h.s, { e: h.e });
      else if (h.e && h.e !== state.sel && byId[h.e]) select(h.e);
    });
  }

  function parseHash() {
    const o = {};
    location.hash.replace(/^#/, "").split("&").forEach(kv => {
      const [k, v] = kv.split("=");
      if (k === "e") o.e = decodeURIComponent(v || "");
      if (k === "s") o.s = decodeURIComponent(v || "");
      if (k === "y" && v !== "" && !isNaN(+v)) o.y = +v;
    });
    return o;
  }
  function setHash(o) {
    const st = state.story ? "s=" + encodeURIComponent(state.story) : "";
    const s = "#" + [st, o.e ? "e=" + encodeURIComponent(o.e) : (st ? "" : "y=" + o.y)].filter(Boolean).join("&");
    if (location.hash !== s) history.replaceState(null, "", s);
  }

  WH.app = { select: id => select(id), state };

  window.addEventListener("DOMContentLoaded", () => { start().catch(err => { console.error(err); $("#loading").textContent = "読み込みに失敗しました：" + err.message; $("#loading").classList.add("on", "err"); }); });
})(window.WH);

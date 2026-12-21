/* 全体のつなぎ：年・選択中の出来事を管理する */
(function (WH) {
  "use strict";
  const $ = s => document.querySelector(s);
  const state = { year: -27, sel: null, playing: false, story: null };
  let evs = [], byId = {};

  /* その年の前後に地図へピンを出す幅（年） */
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
    WH.timeline.init($("#timeline"));
    WH.timeline.setEvents(evs);

    const theme = WH.store.get("theme", "paper");
    setTheme(theme);

    await WH.map.init($("#map"));
    setMapMode(WH.store.get("mapmode", "simple"));
    setTint(WH.store.get("tint", 22));

    WH.on("year", y => { if (state.sel) { state.sel = null; WH.timeline.setSelected(null); } setYear(y); });
    WH.on("select", id => select(id));
    WH.on("fly", id => { const e = byId[id]; if (e) WH.map.flyTo(e.at, e.z || 4); });
    WH.on("snap", s => { $("#snapinfo").textContent = `地図：${WH.fmtYear(s.y)}時点の勢力図`; });
    WH.on("polity", info => {
      const s = WH.map.current();
      WH.panel.showPolity(info, state.year, s ? s.y : state.year);
    });
    WH.on("needSame", () => WH.panel.renderSame(state.year));
    WH.on("storyEnter", id => enterStory(id));
    WH.on("storyStart", () => storyStart());
    WH.on("storyAuto", () => { if (!state.sel) storyStart(); play(true); });
    WH.on("storyExit", () => exitStory());

    bindUi();

    // URL の #e=… / #y=… から開始
    const h = parseHash();
    if (h.s && WH.ST.def(h.s)) { enterStory(h.s, { e: h.e, instant: true }); }
    else if (h.e && byId[h.e]) { select(h.e, { fly: true }); WH.timeline.showRange(byId[h.e].y - 300, byId[h.e].y + 300, 0); }
    else {
      const y = h.y != null ? WH.clampYear(h.y) : WH.store.get("year", -27);
      await setYear(y);
      WH.timeline.showRange(-800, 600, 0);
      WH.panel.showIntro(y);
    }
  }

  async function setYear(y, opts) {
    y = WH.clampYear(y);
    state.year = y;
    $("#yearbig").textContent = WH.fmtYear(y);
    const era = WH.eraOf(y);
    $("#erainfo").textContent = `${era.name}・${WH.century(y)}`;
    WH.timeline.setYear(y);
    updatePins();
    if (WH.panel.current === "same") WH.panel.renderSame(y);
    if (!opts || !opts.keepHash) setHash(state.sel ? { e: state.sel } : { y });
    if (state.story) updateStoryBar();
    WH.store.set("year", y);
    await WH.map.setYear(y);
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
    WH.ST.selId = id;
    WH.timeline.setSelected(id);
    WH.timeline.ensureVisible(e.y);
    WH.panel.showEvent(e);
    setYear(e.y, { keepHash: true });
    setHash({ e: id });
    if (e.at && (!opts || opts.fly !== false)) WH.map.flyTo(e.at, e.z || 4, opts && opts.instant ? 0 : null);
    if (state.story) { updateStoryBar(); WH.panel.renderStory(id); }
  }

  /* ---------- ストーリーモード ---------- */
  function enterStory(id, opts) {
    const s = WH.ST.def(id);
    if (!s) return;
    if (state.playing) play(false);
    state.story = WH.ST.cur = id;
    const L = WH.ST.events(id);
    WH.timeline.setEvents(L);
    WH.timeline.setLanes(WH.ST.lanes(id));
    WH.map.setFocus(s.hl || null);
    const [a, b] = WH.ST.range(id), pad = Math.max(5, (b - a) * 0.03);
    WH.timeline.showRange(a - pad, b + pad, opts && opts.instant ? 0 : 600);
    document.body.classList.add("in-story");
    $("#storybar").hidden = false;
    if (opts && opts.e && L.some(e => e.id === opts.e)) select(opts.e, { instant: opts.instant });
    else {
      state.sel = null; WH.ST.selId = null; WH.timeline.setSelected(null);
      setYear(L.length ? L[0].y : a, { keepHash: true });
      if (s.view) WH.map.flyTo(s.view.at, s.view.z, opts && opts.instant ? 0 : null);
      WH.panel.renderStory(null);
      WH.panel.tab("series");
      document.getElementById("pane-series").scrollTop = 0;
      setHash({ s: id });
    }
    updateStoryBar();
  }
  function exitStory(opts) {
    if (!state.story) return;
    if (state.playing) play(false);
    state.story = WH.ST.cur = null;
    WH.timeline.setEvents(evs);
    WH.timeline.setLanes(null);
    WH.timeline.setBands(null);
    WH.map.setFocus(null);
    document.body.classList.remove("in-story");
    $("#storybar").hidden = true;
    WH.panel.renderStory(null);
    if (!opts || !opts.keep) {
      updatePins();
      if (state.sel) WH.panel.showEvent(byId[state.sel], { tab: false });
      setHash(state.sel ? { e: state.sel } : { y: state.year });
    }
  }
  function storyStart() {
    if (!state.story) return;
    const L = WH.ST.events(state.story);
    if (!L.length) return;
    const cur = state.sel && L.find(e => e.id === state.sel);
    select(cur ? cur.id : L[0].id);
    WH.panel.tab("event");
  }
  function updateStoryBar() {
    const id = state.story; if (!id) return;
    const s = WH.ST.def(id), L = WH.ST.events(id), C = WH.ST.chapters(id);
    const ci = WH.ST.chapterIdx(id, state.year);
    const i = state.sel ? L.findIndex(e => e.id === state.sel) : -1;
    $("#sb-name").textContent = s.name;
    $("#sb-chap").textContent = ci >= 0 ? `第${ci + 1}章 ${C[ci].t}` : "";
    $("#sb-n").textContent = i >= 0 ? `${i + 1} / ${L.length}` : `${L.length}件`;
    $("#sb-prev").disabled = i <= 0;
    $("#sb-next").disabled = i >= L.length - 1;
    WH.timeline.setBands(C.map((c, k) => ({ id: "c" + k, name: `${k + 1}. ${c.t}`, from: c.from, to: c.to, cur: k === ci })));
    updatePins();
  }

  /* 前後の出来事へ（重要度3は飛ばす） */
  function step(dir) {
    const list = state.story ? WH.ST.events(state.story) : evs.filter(e => (e.k || 2) <= 2 || e.id === state.sel);
    let i;
    if (state.sel) i = list.findIndex(e => e.id === state.sel);
    else i = dir > 0 ? list.findIndex(e => e.y > state.year) - 1 : list.findIndex(e => e.y >= state.year);
    const n = list[i + dir];
    if (n) select(n.id);
    return !!n;
  }

  /* 再生：時代ごとに速さを変えて年を進める */
  let raf = 0, last = 0, slide = 0;
  function play(on) {
    state.playing = on;
    $("#btn-play").textContent = on ? "❚❚" : "▶";
    $("#sb-play").textContent = on ? "❚❚ 停止" : "▶ 自動再生";
    clearInterval(slide);
    if (on && state.story) {
      // ストーリー：出来事を一つずつ自動で進める
      if (!state.sel) storyStart();
      slide = setInterval(() => { if (!step(1)) play(false); }, 7000);
      return;
    }
    if (on) {
      state.sel = null; WH.timeline.setSelected(null);
      last = performance.now();
      const speed = { pre: 400, anc: 80, cla: 40, med: 30, ear: 16, mod: 6, con: 4 };
      let acc = state.year;
      const tick = t => {
        if (!state.playing) return;
        const dt = Math.min(0.1, (t - last) / 1000); last = t;
        acc += speed[WH.eraOf(acc).id] * dt;
        if (acc >= WH.YMAX) { acc = WH.YMAX; play(false); }
        const y = Math.round(acc);
        if (y !== state.year) { setYear(y); WH.timeline.ensureVisible(y); }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    } else cancelAnimationFrame(raf);
  }

  function buildEras() {
    const nav = $("#eras");
    nav.innerHTML = ERAS.map(e => `<button data-era="${e.id}" title="${WH.fmtYear(e.from)}〜${WH.fmtYear(e.to)}">${e.name}</button>`).join("") +
      `<button class="stories-btn" data-stories title="テーマを選んで順番にたどる">ストーリー</button>`;
    nav.addEventListener("click", ev => {
      const b = ev.target.closest("button"); if (!b) return;
      if (b.dataset.stories != null) { WH.panel.openSeries(); return; }
      const e = ERAS.find(x => x.id === b.dataset.era);
      if (state.story) exitStory();
      WH.timeline.showRange(e.from, e.to);
      state.sel = null; WH.timeline.setSelected(null);
      setYear(e.from + Math.round((e.to - e.from) * 0.1));
      WH.panel.showIntro(e.from + 1);
      WH.panel.tab("event");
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
    $("#btn-play").onclick = () => play(!state.playing);
    $("#btn-prev").onclick = () => step(-1);
    $("#btn-next").onclick = () => step(1);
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
    $("#sb-prev").onclick = () => { if (state.playing) play(false); step(-1); };
    $("#sb-next").onclick = () => { if (state.playing) play(false); step(1); };
    $("#sb-play").onclick = () => play(!state.playing);
    $("#sb-list").onclick = () => { WH.panel.renderStory(state.sel); WH.panel.tab("series"); };
    $("#sb-exit").onclick = () => exitStory();

    document.addEventListener("keydown", ev => {
      const tag = (ev.target.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea") { if (ev.key === "Escape") ev.target.blur(); return; }
      if (ev.key === "ArrowRight") { ev.preventDefault(); step(1); }
      else if (ev.key === "ArrowLeft") { ev.preventDefault(); step(-1); }
      else if (ev.key === " ") { ev.preventDefault(); play(!state.playing); }
      else if (ev.key === "/") { ev.preventDefault(); $("#q").focus(); }
      else if (ev.key === "Escape") { if (!$("#about").hidden) $("#about").hidden = true; else if (state.story) exitStory(); }
    });

    // 検索
    const q = $("#q"), res = $("#qres");
    const run = () => {
      const s = q.value.trim().toLowerCase();
      if (!s) { res.hidden = true; return; }
      const out = [];
      for (const e of evs) if ((e.t + " " + WH.plain((e.b || []).join(" "))).toLowerCase().includes(s)) out.push({ kind: "出来事", label: e.t, sub: WH.fmtRange(e), act: () => select(e.id), score: e.t.toLowerCase().includes(s) ? 0 : 2 });
      for (const k in TERMS) if ((k + " " + (TERMS[k].r || "") + " " + (TERMS[k].en || "")).toLowerCase().includes(s)) out.push({ kind: "用語", label: k, sub: TERMS[k].r || "", act: () => WH.panel.openDict("term", k), score: k.toLowerCase().startsWith(s) ? -1 : 1 });
      for (const k in PEOPLE) if ((k + " " + (PEOPLE[k].r || "") + " " + (PEOPLE[k].f || "")).toLowerCase().includes(s)) out.push({ kind: "人物", label: k, sub: PEOPLE[k].role || "", act: () => WH.panel.openDict("person", k), score: k.toLowerCase().startsWith(s) ? -1 : 1 });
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

  window.addEventListener("DOMContentLoaded", () => { start().catch(err => { console.error(err); $("#loading").textContent = "読み込みに失敗しました：" + err.message; $("#loading").classList.add("on", "err"); }); });
})(window.WH);

/* 年表：地域ごとの列に出来事を並べる。上部の目盛りで年を選ぶ */
(function (WH) {
  "use strict";
  const TL = WH.timeline = {};
  let svg, gAxis, gEra, gLanes, gMarks, gClus, gCursor, scrub, tipEl;
  let W = 800, H = 190, IW = 700, T = d3.zoomIdentity, zoom;
  let GUT = 136;
  const AX = 24, ERA_H = 15, TOP = AX + ERA_H + 5;
  let events = [], year = 0, selectedId = null, laneH = 14;
  // baseLanes：表示しうる地域（ストーリー中は絞る）  lanes：いま見えている範囲に出来事がある地域だけ
  let baseLanes = REGIONS, lanes = REGIONS, bands = null; // bands: 章（ストーリー中）。null なら時代区分
  let laneTimer = 0;

  const X = y => GUT + T.applyX(WH.base(y) * IW);
  const Y = x => WH.base.invert(T.invertX(x - GUT) / IW);

  TL.init = function (svgEl) {
    svg = d3.select(svgEl);
    tipEl = document.createElement("div");
    tipEl.className = "tl-tip"; tipEl.hidden = true;
    svgEl.parentNode.appendChild(tipEl);
    const defs = svg.append("defs");
    defs.append("clipPath").attr("id", "tlclip").append("rect");
    gEra = svg.append("g").attr("class", "eras");
    gLanes = svg.append("g").attr("class", "lanes");
    gAxis = svg.append("g").attr("class", "axis");
    gMarks = svg.append("g").attr("class", "marks").attr("clip-path", "url(#tlclip)");
    gClus = svg.append("g").attr("class", "clusters").attr("clip-path", "url(#tlclip)");
    scrub = svg.append("rect").attr("class", "scrub");
    gCursor = svg.append("g").attr("class", "cursor");
    gCursor.append("line");
    gCursor.append("rect").attr("class", "cur-bg");
    gCursor.append("text");

    zoom = d3.zoom().scaleExtent([1, 400])
      .filter(ev => !(ev.type === "mousedown" && ev.target.classList.contains("scrub")) && !ev.button)
      .on("zoom", ev => { T = ev.transform; draw(); })
      .on("end", () => { clearTimeout(laneTimer); laneTimer = setTimeout(autoLanes, 120); });
    svg.call(zoom).on("dblclick.zoom", null);

    // 目盛り部分をクリック・ドラッグで年を変える
    const setFromPointer = ev => {
      const [x] = d3.pointer(ev, svg.node());
      WH.emit("year", WH.clampYear(Y(Math.max(GUT, Math.min(W, x)))));
    };
    scrub.call(d3.drag().on("start drag", setFromPointer));
    gCursor.call(d3.drag().on("start drag", setFromPointer));

    resize();
    window.addEventListener("resize", () => { resize(); });
  };

  function resize() {
    const box = svg.node().getBoundingClientRect();
    W = Math.max(300, box.width); H = Math.max(100, box.height);
    const oldIW = IW, oldGUT = GUT;
    GUT = W < 640 ? 50 : 136;
    IW = W - GUT - 8;
    // 幅が変わったときは見ている範囲を保つ
    if (oldIW && oldIW !== IW && T.k) T = d3.zoomIdentity.translate(T.x * IW / oldIW, 0).scale(T.k);
    if (oldGUT !== GUT) { /* 何もしない：X() が GUT を使う */ }
    svg.attr("width", W).attr("height", H);
    layoutLanes();
    zoom.extent([[GUT, 0], [W, H]]).translateExtent([[0, 0], [IW, H]]);
    svg.property("__zoom", T);
    svg.select("#tlclip rect").attr("x", GUT).attr("y", 0).attr("width", IW + 8).attr("height", H);
    scrub.attr("x", GUT).attr("y", 0).attr("width", IW + 8).attr("height", AX + ERA_H);
    drawLanes();
    draw();
  }

  function layoutLanes() {
    laneH = Math.max(11, Math.min(40, (H - TOP - 4) / Math.max(1, lanes.length)));
    drawLanes();
  }
  function drawLanes() {
    gLanes.selectAll("*").remove();
    lanes.forEach((r, i) => {
      const y = TOP + i * laneH;
      gLanes.append("rect").attr("class", "lane" + (i % 2 ? " odd" : "")).attr("x", 0).attr("y", y).attr("width", W).attr("height", laneH);
      gLanes.append("text").attr("class", "lane-name").attr("x", GUT - 6).attr("y", y + laneH / 2).attr("dy", "0.35em").text(GUT < 100 ? (r.short || r.name) : r.name);
    });
  }
  /* 見えている範囲に出来事がない地域の列を隠し、残りを広げる */
  function autoLanes() {
    if (!svg) return;
    const [y0, y1] = [Y(GUT), Y(W)];
    const ids = new Set(events.filter(e => (e.y2 != null ? e.y2 : e.y) >= y0 && e.y <= y1).map(e => e.r));
    let next = baseLanes.filter(r => ids.has(r.id));
    if (!next.length) next = baseLanes;
    if (next.length === lanes.length && next.every((r, i) => r === lanes[i])) return;
    lanes = next;
    layoutLanes();
    draw();
  }
  TL.lanesShown = () => lanes.map(r => r.id);
  const laneY = id => { const i = lanes.findIndex(r => r.id === id); return TOP + Math.max(0, i) * laneH + laneH / 2; };

  /* ストーリー用：表示する地域の列と、章の帯 */
  TL.setLanes = function (ids) {
    baseLanes = ids ? REGIONS.filter(r => ids.includes(r.id)) : REGIONS;
    lanes = baseLanes;
    resize();
    clearTimeout(laneTimer); laneTimer = setTimeout(autoLanes, 50);
  };
  TL.setBands = function (b) { bands = b; draw(); };

  TL.setEvents = function (list) { events = list.slice().sort((a, b) => a.y - b.y); draw(); clearTimeout(laneTimer); laneTimer = setTimeout(autoLanes, 50); };
  TL.setYear = function (y) { year = y; drawCursor(); };
  TL.setSelected = function (id) { selectedId = id; draw(); };

  /* 指定の期間が見えるように拡大する */
  TL.showRange = function (y0, y1, dur, padFrac) {
    let u0 = WH.base(y0) * IW, u1 = WH.base(y1) * IW;
    if (padFrac) { const d = (u1 - u0) * padFrac; u0 -= d; u1 += d; }
    const k = Math.max(1, Math.min(400, IW / Math.max(0.5, u1 - u0)));
    const t = d3.zoomIdentity.scale(k).translate(-u0, 0);
    svg.transition().duration(dur == null ? 600 : dur).call(zoom.transform, t);
  };
  /* 年が画面外ならそこまで動かす */
  TL.ensureVisible = function (y) {
    const x = X(y);
    if (x < GUT + 30 || x > W - 30) {
      // 中央に寄せず、端から少し内側に見える所まで最小限だけずらす
      const target = x < GUT + 30 ? GUT + Math.min(120, IW * 0.15) : W - Math.min(120, IW * 0.15);
      const t = d3.zoomIdentity.translate(T.x + (target - x), 0).scale(T.k);
      svg.transition().duration(500).call(zoom.transform, t);
    }
  };
  TL.visibleRange = function () { return [Y(GUT), Y(W)]; };
  /* 画面上で n ピクセルに相当する年数（キー操作の刻み） */
  TL.yearsPerPx = function (y) { return Math.abs(Y(X(y) + 1) - y) || 1; };

  function draw() {
    if (!svg) return;
    drawEras(); drawAxis(); drawMarks(); drawCursor();
  }

  function drawEras() {
    const src = bands || ERAS.map(e => ({ id: e.id, name: e.name, from: e.from, to: e.to }));
    const d = src.map(e => ({ e, x0: X(e.from), x1: X(e.to) }));
    const s = gEra.selectAll("g").data(d).join(en => { const g = en.append("g"); g.append("rect"); g.append("text"); return g; });
    s.attr("class", (d, i) => "era era-" + d.e.id + (bands ? " ch" + (d.e.cur ? " cur" : "") : ""));
    s.select("rect").attr("x", d => Math.max(GUT, d.x0)).attr("y", AX).attr("height", ERA_H)
      .attr("width", d => Math.max(0, Math.min(W, d.x1) - Math.max(GUT, d.x0)));
    s.select("text").attr("y", AX + ERA_H / 2).attr("dy", "0.35em")
      .attr("x", d => (Math.max(GUT, d.x0) + Math.min(W, d.x1)) / 2)
      .text(d => { const w = Math.min(W, d.x1) - Math.max(GUT, d.x0); if (w < 40) return ""; const n = Math.floor(w / 11); return d.e.name.length > n ? d.e.name.slice(0, Math.max(1, n - 1)) + "…" : d.e.name; });
  }

  function drawAxis() {
    gAxis.selectAll("*").remove();
    const [y0, y1] = [Y(GUT), Y(W)];
    const steps = [1000, 500, 100, 50, 25, 10, 5, 1];
    const placed = [];
    for (const st of steps) {
      const a = Math.ceil(y0 / st) * st;
      for (let y = a; y <= y1; y += st) {
        if (y === 0) continue;
        const x = X(y);
        if (x < GUT || x > W) continue;
        if (placed.some(p => Math.abs(p.x - x) < 52)) continue;
        placed.push({ x, y, st });
      }
      if (placed.length > 40) break;
    }
    // 紀元前後の境目
    const x0 = X(0);
    if (x0 > GUT && x0 < W) gAxis.append("line").attr("class", "bcad").attr("x1", x0).attr("x2", x0).attr("y1", AX + ERA_H).attr("y2", H);
    for (const p of placed) {
      gAxis.append("line").attr("class", "tick").attr("x1", p.x).attr("x2", p.x).attr("y1", AX - 6).attr("y2", AX);
      gAxis.append("line").attr("class", "grid").attr("x1", p.x).attr("x2", p.x).attr("y1", TOP).attr("y2", H);
      gAxis.append("text").attr("class", "tick-lab").attr("x", p.x).attr("y", AX - 9).text(WH.fmtYear(p.y).replace("年", ""));
    }
  }

  function drawMarks() {
    const [y0, y1] = [Y(GUT - 20), Y(W + 20)];
    const laneIds = new Set(lanes.map(l => l.id));
    const vis = events.filter(e => laneIds.has(e.r) && (e.y2 != null ? e.y2 : e.y) >= y0 && e.y <= y1);
    const s = gMarks.selectAll("g.m").data(vis, d => d.id);
    s.exit().remove();
    const en = s.enter().append("g").attr("class", "m");
    en.append("rect").attr("class", "span");
    en.append("circle");
    en.append("text").attr("class", "m-lab");
    en.on("click", (ev, d) => { ev.stopPropagation(); WH.emit("select", d.id); })
      .on("mousemove", (ev, d) => {
        tipEl.innerHTML = `<b>${WH.esc(d.t)}</b><span>${WH.fmtRange(d)}・${WH.esc(WH.region(d.r).name)}</span>`;
        tipEl.hidden = false;
        const box = svg.node().getBoundingClientRect();
        const x = ev.clientX - box.left;
        tipEl.style.left = Math.min(x + 12, W - tipEl.offsetWidth - 4) + "px";
        tipEl.style.top = Math.max(0, ev.clientY - box.top - tipEl.offsetHeight - 10) + "px";
      })
      .on("mouseleave", () => { tipEl.hidden = true; });
    const all = en.merge(s);
    all.attr("class", d => `m th-${d.th} k${d.k || 2}` + (d.id === selectedId ? " sel" : ""));
    all.each(function (d) {
      const g = d3.select(this), x = X(d.y), cy = laneY(d.r);
      const hasSpan = d.y2 != null && d.y2 > d.y;
      g.select("rect.span").attr("display", hasSpan ? null : "none")
        .attr("x", x).attr("y", cy - 2.5).attr("height", 5).attr("rx", 2.5)
        .attr("width", hasSpan ? Math.max(0, X(d.y2) - x) : 0);
      g.select("circle").attr("cx", x).attr("cy", cy).attr("r", d.id === selectedId ? 5.5 : d.k === 1 ? 4.6 : d.k === 3 ? 3 : 3.8);
    });
    // ラベル：重要度の高い順に、重ならない範囲で
    const occ = {}, obs = {}, labeled = new Set();
    for (const d of vis) { const x = X(d.y); (obs[d.r] = obs[d.r] || []).push([x - 4, x + 4, d.id]); }
    all.select("text").text("").attr("display", "none");
    const order = vis.slice().sort((a, b) => (a.id === selectedId ? -1 : b.id === selectedId ? 1 : (a.k || 2) - (b.k || 2)));
    for (const d of order) {
      const x = X(d.y), lane = d.r;
      const k = d.k || 2;
      if (k === 3 && T.k < 6 && !bands && d.id !== selectedId) continue;
      if (x < GUT + 2) continue;
      const w = Math.min(d.t.length, 16) * 10 + 8;
      const box = [x + 6, x + 6 + w];
      occ[lane] = occ[lane] || [];
      if (box[1] > W) continue;
      if (occ[lane].some(b => box[0] < b[1] && box[1] > b[0])) continue;
      if ((obs[lane] || []).some(b => b[2] !== d.id && box[0] < b[1] && box[1] > b[0])) continue;
      occ[lane].push([x - 5, box[1]]);
      labeled.add(d.id);
      const t = d.t.length > 16 ? d.t.slice(0, 15) + "…" : d.t;
      all.filter(e => e.id === d.id).select("text").attr("display", null)
        .attr("x", x + 7).attr("y", laneY(lane)).attr("dy", "0.35em").text(t);
    }
    all.filter(d => d.id === selectedId).raise();
    drawClusters(vis, labeled, occ, all);
  }

  /* ラベルのない点が密集しているところは「＋N」にまとめる。クリックでその期間を拡大 */
  function drawClusters(vis, labeled, occ, all) {
    const out = [];
    const byLane = {};
    for (const d of vis) {
      if (labeled.has(d.id) || d.id === selectedId) continue;
      const x = X(d.y);
      if (x < GUT || x > W) continue;
      (byLane[d.r] = byLane[d.r] || []).push({ d, x });
    }
    for (const lane in byLane) {
      const L = byLane[lane].sort((a, b) => a.x - b.x);
      let grp = [];
      const flush = () => {
        if (grp.length >= 3) {
          const mx = (grp[0].x + grp[grp.length - 1].x) / 2;
          const txt = "+" + grp.length, w = 12 + txt.length * 6.5;
          const box = [mx - w / 2, mx + w / 2];
          if (!(occ[lane] || []).some(b => box[0] < b[1] && box[1] > b[0])) {
            out.push({ lane, mx, w, txt, ids: grp.map(g => g.d.id), y0: d3.min(grp, g => g.d.y), y1: d3.max(grp, g => g.d.y2 != null ? g.d.y2 : g.d.y) });
          }
        }
        grp = [];
      };
      for (const g of L) {
        if (grp.length && g.x - grp[grp.length - 1].x > 11) flush();
        grp.push(g);
      }
      flush();
    }
    const hidden = new Set(out.flatMap(c => c.ids));
    all.select("circle").attr("display", d => hidden.has(d.id) ? "none" : null);
    const s = gClus.selectAll("g.cl").data(out, c => c.lane + c.ids[0]);
    s.exit().remove();
    const en = s.enter().append("g").attr("class", "cl");
    en.append("rect"); en.append("text");
    en.on("click", (ev, c) => {
      ev.stopPropagation();
      const pad = Math.max((c.y1 - c.y0) * 0.6, TL.yearsPerPx(c.y0) * 30, 1);
      TL.showRange(c.y0 - pad, c.y1 + pad, 500);
    }).on("mousemove", (ev, c) => {
      const names = c.ids.slice(0, 6).map(id => { const e = events.find(x => x.id === id); return e ? WH.esc(e.t) : ""; });
      tipEl.innerHTML = `<b>${c.ids.length}件の出来事</b><span>${names.join("・")}${c.ids.length > 6 ? " ほか" : ""}<br>クリックで拡大</span>`;
      tipEl.hidden = false;
      const box = svg.node().getBoundingClientRect();
      tipEl.style.left = Math.min(ev.clientX - box.left + 12, W - tipEl.offsetWidth - 4) + "px";
      tipEl.style.top = Math.max(0, ev.clientY - box.top - tipEl.offsetHeight - 10) + "px";
    }).on("mouseleave", () => { tipEl.hidden = true; });
    const m = en.merge(s);
    m.select("rect").attr("x", c => c.mx - c.w / 2).attr("y", c => laneY(c.lane) - 7.5).attr("width", c => c.w).attr("height", 15).attr("rx", 7.5);
    m.select("text").attr("x", c => c.mx).attr("y", c => laneY(c.lane)).attr("dy", "0.35em").text(c => c.txt);
  }

  function drawCursor() {
    if (!gCursor) return;
    const x = X(year);
    const vis = x >= GUT - 1 && x <= W + 1;
    gCursor.attr("display", vis ? null : "none");
    gCursor.select("line").attr("x1", x).attr("x2", x).attr("y1", 0).attr("y2", H);
    const lab = WH.fmtYear(year);
    const tw = lab.length * 11 + 12;
    const tx = Math.max(GUT + tw / 2, Math.min(W - tw / 2, x));
    gCursor.select("rect").attr("x", tx - tw / 2).attr("y", 2).attr("width", tw).attr("height", 18).attr("rx", 9);
    gCursor.select("text").attr("x", tx).attr("y", 11).attr("dy", "0.35em").text(lab);
  }
})(window.WH);

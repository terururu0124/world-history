/* 世界地図：年ごとの勢力図、出来事のピン、国名ラベル */
(function (WH) {
  "use strict";
  const M = WH.map = {};
  let svg, gZoom, gSphere, gLand, gPol, gPins, gLabels, zoom, proj, path;
  let W = 800, H = 500, K = 1, T = d3.zoomIdentity;
  let snapIndex = [], cur = null, curYear = null, feats = [], loadingKey = null;
  const cache = new Map();
  let landFeature = null, pins = [], selectedId = null;
  let showLabels = true, showPins = true;
  // リアル表示（衛星画像）
  let cv = null, ctx = null, relief = null, reliefLoading = null, mode = "simple", rasterRaf = 0;
  const imgs = new Map();
  // ストーリーで強調する勢力
  let focus = null;
  // 選んだ出来事に関係する勢力（場所から自動で判定、または指定の正規表現）
  let evFocus = null, evMain = null; // { at:[lon,lat], re:RegExp|null }
  let gRoutes, gOver, routes = [], overlays = [], hatchEl = d3.select(null);

  const PALETTES = {
    paper: ["#d8a47c", "#c9b36a", "#a7bd79", "#84b198", "#7daebd", "#92a2cd", "#ae94c7", "#cc97b2", "#d3907d", "#bca386",
      "#9db6a2", "#c6bf8c", "#a5bfce", "#cfa79e", "#b5a7cd", "#a0c298", "#d6b98a", "#8fb4b0"],
    night: ["#8a5a3c", "#7d6c30", "#5f7a3a", "#3f6f58", "#3c6878", "#4b5c8c", "#6a4f86", "#864d6c", "#8c4a3c", "#74604a",
      "#56705e", "#7a7446", "#4f6e80", "#80544c", "#655a86", "#4f7a48", "#8a7044", "#3f6e6a"]
  };
  M.palette = "paper";

  function groupOf(p) {
    const s = p.SUBJECTO;
    if (s && s !== p.NAME && !/^\d+$|^\(|^\s*$/.test(s)) return s.trim();
    return (p.NAME || "").trim();
  }
  function colorOf(p) {
    const pal = PALETTES[M.palette];
    return pal[WH.hash(groupOf(p)) % pal.length];
  }

  M.init = async function (svgEl) {
    svg = d3.select(svgEl);
    const root = svg.append("g");
    gZoom = root.append("g").attr("class", "zoomlayer");
    gSphere = gZoom.append("g");
    gLand = gZoom.append("g").attr("class", "land");
    gPol = gZoom.append("g").attr("class", "polities");
    gOver = gZoom.append("g").attr("class", "overlays");
    gRoutes = gZoom.append("g").attr("class", "routes");
    gPins = gZoom.append("g").attr("class", "pins");
    const defs = svg.append("defs");
    defs.append("marker").attr("id", "arrow").attr("viewBox", "0 0 10 10").attr("refX", 6).attr("refY", 5)
      .attr("markerWidth", 5).attr("markerHeight", 5).attr("orient", "auto-start-reverse")
      .append("path").attr("d", "M0,0 L10,5 L0,10 z").attr("class", "arrowhead");
    const pat = hatchEl = defs.append("pattern").attr("id", "hatch").attr("patternUnits", "userSpaceOnUse").attr("width", 8).attr("height", 8)
      .attr("patternTransform", "rotate(45)");
    pat.append("rect").attr("width", 8).attr("height", 8).attr("class", "hatch-bg");
    pat.append("line").attr("x1", 0).attr("y1", 0).attr("x2", 0).attr("y2", 8).attr("class", "hatch-line");
    gLabels = svg.append("g").attr("class", "labels");
    cv = document.createElement("canvas");
    cv.id = "relief";
    svgEl.parentNode.insertBefore(cv, svgEl);
    ctx = cv.getContext("2d");

    zoom = d3.zoom().scaleExtent([1, 40])
      .on("zoom", ev => {
        T = ev.transform; K = T.k;
        hatchEl.attr("patternTransform", `rotate(45) scale(${(1 / K).toFixed(4)})`);
        gZoom.attr("transform", T);
        updatePinSizes();
        scheduleLabels();
        scheduleRaster();
        hideTip();
      });
    svg.call(zoom).on("dblclick.zoom", null);

    const [idx, land] = await Promise.all([
      fetch("data/maps/index.json").then(r => r.json()),
      fetch("data/land.json").then(r => r.json())
    ]);
    snapIndex = idx;
    landFeature = topojson.feature(land, land.objects.land);
    resize();
    window.addEventListener("resize", debounce(resize, 150));
  };

  function resize() {
    const box = svg.node().parentNode.getBoundingClientRect();
    W = Math.max(300, box.width); H = Math.max(200, box.height);
    svg.attr("width", W).attr("height", H).attr("viewBox", `0 0 ${W} ${H}`);
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    cv.style.width = W + "px"; cv.style.height = H + "px";
    proj = d3.geoNaturalEarth1().fitExtent([[8, 8], [W - 8, H - 8]], { type: "Sphere" });
    path = d3.geoPath(proj);
    zoom.translateExtent([[-W * 0.25, -H * 0.25], [W * 1.25, H * 1.25]]).extent([[0, 0], [W, H]]);
    gSphere.selectAll("*").remove();
    gSphere.append("path").attr("class", "sphere").attr("d", path({ type: "Sphere" }));
    gSphere.append("path").attr("class", "graticule").attr("d", path(d3.geoGraticule10()));
    gLand.selectAll("*").remove();
    gLand.append("path").attr("d", path(landFeature));
    if (cur) drawPolities(cur.key, false);
    drawRoutes(); drawOverlays();
    drawPins();
    scheduleLabels();
    scheduleRaster();
  }

  /* ---------- リアル表示：衛星画像タイル ---------- */
  M.setMode = async function (m) {
    mode = m === "real" ? "real" : "simple";
    svg.node().parentNode.classList.toggle("real", mode === "real");
    if (mode === "real") {
      if (!relief) {
        reliefLoading = reliefLoading || fetch("data/relief/meta.json").then(r => r.json()).then(j => {
          relief = j;
          relief.levels.forEach(l => (l.set = new Set(l.tiles)));
        });
        await reliefLoading;
      }
    }
    scheduleRaster();
  };
  M.mode = () => mode;
  function scheduleRaster() {
    if (rasterRaf) return;
    rasterRaf = requestAnimationFrame(() => { rasterRaf = 0; drawRaster(); });
  }
  function tileImg(L, key) {
    const k = L + "/" + key;
    let im = imgs.get(k);
    if (im) return im;
    im = new Image();
    im.decoding = "async";
    im.onload = () => { im.ok = true; scheduleRaster(); };
    im.src = "data/relief/" + k + ".webp";
    imgs.set(k, im);
    if (imgs.size > 500) { // 古いものから捨てる
      for (const [kk, v] of imgs) { if (!kk.startsWith("0/")) { imgs.delete(kk); break; } }
    }
    return im;
  }
  function drawRaster() {
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    if (mode !== "real" || !relief || !proj) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingQuality = "high";
    const s = proj.scale(), [tx, ty] = proj.translate();
    const need = s * K * dpr;
    let Lmax = relief.levels.length - 1, L = Lmax;
    for (let i = 0; i < relief.levels.length; i++) if (relief.levels[i].s >= need * 0.8) { L = i; break; }
    const levels = L > 0 ? [0, L] : [0];
    const TS = relief.tile;
    for (const li of levels) {
      const lv = relief.levels[li], f = s / lv.s;
      // 画面の範囲 → タイル番号
      const u = sx => lv.w / 2 + ((sx - T.x) / K - tx) / f;
      const v = sy => lv.h / 2 + ((sy - T.y) / K - ty) / f;
      const c0 = Math.max(0, Math.floor(u(0) / TS)), c1 = Math.min(lv.cols - 1, Math.floor(u(W) / TS));
      const r0 = Math.max(0, Math.floor(v(0) / TS)), r1 = Math.min(lv.rows - 1, Math.floor(v(H) / TS));
      const size = TS * f * K;
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        const key = c + "_" + r;
        if (!lv.set.has(key)) continue;
        const im = tileImg(li, key);
        if (!im.ok) continue;
        const x = K * (tx + f * (c * TS - lv.w / 2)) + T.x;
        const y = K * (ty + f * (r * TS - lv.h / 2)) + T.y;
        ctx.drawImage(im, x, y, size + 0.6, size + 0.6);
      }
    }
  }

  /* ---------- ストーリーの勢力強調 ---------- */
  M.setFocus = function (re) {
    focus = re ? new RegExp(re) : null;
    applyFocus();
    scheduleLabels();
  };
  function isFocus(d) {
    if (!focus) return false;
    const p = d.p;
    return focus.test(d.name) || (p.SUBJECTO && focus.test(p.SUBJECTO)) || (p.PARTOF && focus.test(p.PARTOF));
  }
  /* 出来事の勢力：re があれば名前が合う勢力、なければ出来事の地点を含む勢力（同じ名前の飛び地も） */
  function evTargets() {
    if (!evFocus) return null;
    if (evFocus.re) {
      const L = feats.filter(d => evFocus.re.test(d.name));
      return L.length ? { names: new Set(L.map(d => d.name)), main: L.slice().sort((a, b) => b.a - a.a)[0] } : null;
    }
    if (!evFocus.at) return null;
    const find = p => feats.find(d => { try { return d3.geoContains(d.f, p); } catch (e) { return false; } });
    // 海岸近くの地点は少しずらして探す（海岸線で切り抜いているため）
    const [x, y] = evFocus.at, off = [[0, 0], [.35, 0], [-.35, 0], [0, .35], [0, -.35], [.35, .35], [-.35, .35], [.35, -.35], [-.35, -.35], [.8, 0], [-.8, 0], [0, .8], [0, -.8]];
    for (const [dx, dy] of off) { const hit = find([x + dx, y + dy]); if (hit) return { names: new Set([hit.name]), main: hit }; }
    return null;
  }
  function applyFocus() {
    if (!gPol) return;
    gPol.classed("focusing", !!focus);
    const tg = evTargets();
    evMain = tg ? tg.main : null;
    for (const d of feats) d.ev = !!(tg && tg.names.has(d.name));
    gPol.selectAll("g.snap path").classed("fc", d => isFocus(d)).classed("dim", d => !!focus && !isFocus(d) && !d.ev)
      .classed("ev", d => d.ev);
  }
  /* 出来事の場所を含む勢力を強調（re を指定するとその勢力） */
  M.setEventFocus = function (at, re) {
    evFocus = at || re ? { at, re: re ? new RegExp(re) : null } : null;
    applyFocus();
    scheduleLabels();
  };
  M.eventPolity = function () {
    return evMain ? (evMain.ja || evMain.name) : null;
  };

  /* ---------- 移動ルート ---------- */
  M.setRoutes = function (list) { routes = list || []; drawRoutes(); };
  function drawRoutes() {
    if (!gRoutes || !path) return;
    const sel = gRoutes.selectAll("g.route").data(routes, d => d.id);
    sel.exit().remove();
    const en = sel.enter().append("g").attr("class", "route");
    en.append("path").attr("class", "r-under");
    en.append("path").attr("class", "r-line");
    const all = en.merge(sel);
    all.style("--rc", d => d.color || "#e2572b");
    all.each(function (d) {
      const g = d3.select(this);
      const segs = d.legs || [d.points];
      const dd = segs.map(pts => path({ type: "LineString", coordinates: pts })).join("");
      g.select(".r-under").attr("d", dd);
      g.select(".r-line").attr("d", dd).attr("marker-end", "url(#arrow)");
    });
    gRoutes.raise(); gPins.raise();
  }

  /* ---------- 特別な地図（手作業で補った範囲） ---------- */
  M.setOverlays = function (list) { overlays = list || []; drawOverlays(); };
  function drawOverlays() {
    if (!gOver || !path) return;
    const sel = gOver.selectAll("path.ov").data(overlays, d => d.id);
    sel.exit().remove();
    sel.enter().append("path").attr("class", "ov").merge(sel).attr("d", d => {
      if (!d._f) { d._f = { type: "Feature", geometry: JSON.parse(JSON.stringify(d.geo)) }; fixWinding(d._f); }
      return path(d._f);
    });
    gOver.raise(); if (gRoutes) gRoutes.raise(); gPins.raise();
  }

  /* 年 → その年以前で最も新しい地図の時点 */
  M.snapFor = function (year) {
    let s = snapIndex[0];
    for (const x of snapIndex) { if (x.y <= year) s = x; else break; }
    return s;
  };

  /* 年にいちばん近い時点（前後どちらでも） */
  M.snapNearest = function (year) {
    let best = snapIndex[0];
    for (const x of snapIndex) if (Math.abs(x.y - year) < Math.abs(best.y - year) || (Math.abs(x.y - year) === Math.abs(best.y - year) && x.y <= year)) best = x;
    return best;
  };
  M.snapByYear = function (y) { return snapIndex.find(x => x.y === y); };
  M.snapNeighbors = function (y) {
    const i = snapIndex.findIndex(x => x.y === y);
    return { prev: snapIndex[i - 1] || null, next: snapIndex[i + 1] || null };
  };
  M.snaps = () => snapIndex;
  /* year：表示する年（国名の呼び方に使う）  snapY：表示する地図の時点（省略時は year 以前の最新） */
  M.setYear = async function (year, snapY) {
    curYear = year;
    const s = snapY != null ? (M.snapByYear(snapY) || M.snapFor(year)) : M.snapFor(year);
    if (!s) return;
    if (cur && cur.key === s.f) {
      for (const d of feats) d.ja = WH.jaName(d.name, year);
      scheduleLabels(); WH.emit("snap", s); return s;
    }
    loadingKey = s.f;
    const data = await load(s.f);
    if (loadingKey !== s.f) return s; // 途中で別の年に変わった
    cur = { key: s.f, y: s.y, data };
    drawPolities(s.f, true);
    WH.emit("snap", s);
    return s;
  };

  async function load(key) {
    if (cache.has(key)) return cache.get(key);
    document.getElementById("loading").classList.add("on");
    try {
      const t = await fetch("data/maps/" + key + ".json").then(r => r.json());
      const obj = t.objects[Object.keys(t.objects)[0]];
      const fc = topojson.feature(t, obj);
      fc.features = fc.features.filter(f => f.geometry && f.geometry.coordinates && f.geometry.coordinates.length);
      for (const f of fc.features) fixWinding(f);
      cache.set(key, fc);
      return fc;
    } finally {
      document.getElementById("loading").classList.remove("on");
    }
  }
  /* 向きが逆の多角形（地球全体を塗ってしまう）を直す */
  function fixWinding(f) {
    const g = f.geometry;
    const fixPoly = rings => { if (d3.geoArea({ type: "Polygon", coordinates: rings }) > 2 * Math.PI) rings.forEach(r => r.reverse()); };
    if (g.type === "Polygon") fixPoly(g.coordinates);
    else if (g.type === "MultiPolygon") g.coordinates.forEach(fixPoly);
  }

  function drawPolities(key, animate) {
    const fc = cache.get(key);
    feats = fc.features.map(f => {
      const p = f.properties;
      // ラベル位置：一番大きな多角形の重心
      let big = f.geometry, bigA = 0;
      if (f.geometry.type === "MultiPolygon") {
        for (const c of f.geometry.coordinates) {
          const g = { type: "Polygon", coordinates: c }, a = path.area(g);
          if (a > bigA) { bigA = a; big = g; }
        }
      } else bigA = path.area(f);
      const c = path.centroid(big);
      return { f, p, name: (p.NAME || "").trim(), ja: WH.jaName((p.NAME || "").trim(), curYear), group: groupOf(p), c, a: bigA, d: path(f) };
    });
    const old = gPol.selectAll("g.snap");
    if (animate) old.attr("class", "old").transition().duration(350).style("opacity", 0).remove();
    else old.remove();
    const g = gPol.append("g").attr("class", "snap");
    g.selectAll("path").data(feats).join("path")
      .attr("d", d => d.d)
      .attr("fill", d => colorOf(d.p))
      .on("mousemove", (ev, d) => showTip(ev, d))
      .on("mouseleave", () => { hideTip(); hoverGroup(null); })
      .on("click", (ev, d) => {
        const ll = proj.invert(T.invert(d3.pointer(ev, svg.node())));
        WH.emit("polity", { name: d.name, ja: d.ja, group: d.group, lonlat: ll });
      });
    if (animate) g.style("opacity", 0).transition().duration(350).style("opacity", 1);
    applyFocus();
    gPins.raise();
    scheduleLabels();
  }

  M.recolor = function () {
    if (!gPol) return;
    gPol.selectAll("g.snap path").attr("fill", d => colorOf(d.p));
  };

  /* ツールチップ */
  const tip = () => document.getElementById("tip");
  function showTip(ev, d) {
    const t = tip();
    const ja = d.ja || d.name;
    const grp = d.group && d.group !== d.name ? (WH.jaName(d.group, curYear) || d.group) : "";
    t.innerHTML = `<b>${WH.esc(ja)}</b>` + (d.ja && d.ja !== d.name ? `<span class="en">${WH.esc(d.name)}</span>` : "") +
      (grp ? `<span class="sub">支配・帰属：${WH.esc(grp)}</span>` : "");
    t.hidden = false;
    const box = svg.node().getBoundingClientRect();
    const x = ev.clientX - box.left, y = ev.clientY - box.top;
    t.style.left = Math.min(x + 14, W - t.offsetWidth - 6) + "px";
    t.style.top = Math.min(y + 14, H - t.offsetHeight - 6) + "px";
    hoverGroup(d.group);
  }
  function hideTip() { const t = tip(); if (t) t.hidden = true; }
  let hovered = null;
  function hoverGroup(g) {
    if (g === hovered) return;
    hovered = g;
    gPol.selectAll("g.snap path").classed("hl", d => g != null && d.group === g);
  }

  /* 国名ラベル（画面座標で描く） */
  let labelRaf = 0;
  function scheduleLabels() {
    if (labelRaf) return;
    labelRaf = requestAnimationFrame(() => { labelRaf = 0; drawLabels(); });
  }
  function drawLabels() {
    gLabels.selectAll("*").remove();
    if (!showLabels || !feats.length) return;
    // 左上の年表示・右上のボタンの下には置かない
    const placed = [[0, 0, 260, 170], [W - 140, 0, W, 300]];
    const selPin = showPins && pins.find(p => p.e.id === selectedId);
    if (selPin) {
      const [px, py] = T.apply(proj(selPin.e.at)), pw = selPin.e.t.length * 13.5;
      placed.push([px - pw / 2 - 4, py - 30, px + pw / 2 + 4, py + 10]);
    }
    const list = feats.filter(d => d.name && d.a > 0).map(d => (d.fc = isFocus(d) || d.ev, d)).sort((a, b) => (b.fc - a.fc) || (b.a - a.a));
    let n = 0;
    for (const d of list) {
      const sa = d.a * K * K;
      if (sa < (d.fc ? 120 : 700)) { if (d.fc) continue; break; }
      if (!d.ja && sa < 2600) continue; // 日本語名のない小さな勢力は、拡大したときだけ
      const txt = d.ja || d.name;
      const fs = Math.max(9.5, Math.min(17, Math.sqrt(sa) * 0.075));
      const w = (d.ja ? txt.length * fs : txt.length * fs * 0.52) + 4, h = fs + 2;
      const [x, y] = T.apply(d.c);
      if (x < -w || x > W + w || y < -h || y > H + h) continue;
      const b = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
      if (placed.some(q => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1])) continue;
      placed.push(b);
      gLabels.append("text").attr("x", x).attr("y", y).attr("dy", "0.35em")
        .attr("class", (d.ja ? "lab" : "lab en") + (d.fc ? " fc" : "")).style("font-size", fs + "px").text(txt);
      if (++n > 140) break;
    }
    // 選択中の出来事の名前
    const sel = pins.find(p => p.e.id === selectedId);
    if (sel && showPins) {
      const [x, y] = T.apply(proj(sel.e.at));
      gLabels.append("text").attr("class", "pinlab").attr("x", x).attr("y", y - 14).text(sel.e.t);
    }
  }

  /* 出来事のピン */
  M.setPins = function (events, selId) {
    pins = events.filter(e => e.at).map(e => ({ e }));
    selectedId = selId;
    drawPins();
    scheduleLabels();
  };
  function drawPins() {
    if (!proj) return;
    const data = showPins ? pins : pins.filter(p => p.e.id === selectedId);
    const sel = gPins.selectAll("g.pin").data(data, d => d.e.id);
    sel.exit().remove();
    const en = sel.enter().append("g").attr("class", "pin");
    en.append("circle").attr("class", "ring");
    en.append("circle").attr("class", "dot");
    en.on("click", (ev, d) => { ev.stopPropagation(); WH.emit("select", d.e.id); })
      .on("mousemove", (ev, d) => {
        const t = tip();
        t.innerHTML = `<b>${WH.esc(d.e.t)}</b><span class="sub">${WH.fmtRange(d.e)}</span>`;
        t.hidden = false;
        const box = svg.node().getBoundingClientRect();
        t.style.left = Math.min(ev.clientX - box.left + 14, W - t.offsetWidth - 6) + "px";
        t.style.top = Math.min(ev.clientY - box.top + 14, H - t.offsetHeight - 6) + "px";
      })
      .on("mouseleave", hideTip);
    const all = en.merge(sel);
    all.attr("class", d => "pin th-" + d.e.th + (d.e.id === selectedId ? " sel" : ""))
      .attr("transform", d => { const p = proj(d.e.at); return `translate(${p[0]},${p[1]})`; });
    all.filter(d => d.e.id === selectedId).raise();
    updatePinSizes();
  }
  function updatePinSizes() {
    const s = 1 / K;
    gPins.selectAll("g.pin").each(function (d) {
      const g = d3.select(this), big = d.e.id === selectedId, r = (big ? 7 : d.e.k === 1 ? 5.2 : 4.2) * s;
      g.select(".dot").attr("r", r).attr("stroke-width", 1.4 * s);
      g.select(".ring").attr("r", r * 2.1).attr("stroke-width", 1.6 * s);
    });
  }

  /* 指定の地点へ移動 */
  M.flyTo = function (lonlat, k, dur) {
    if (!lonlat || !proj) return;
    const p = proj(lonlat);
    k = Math.max(1, Math.min(40, k || 4));
    const t = d3.zoomIdentity.translate(W / 2, H / 2).scale(k).translate(-p[0], -p[1]);
    svg.transition().duration(dur == null ? 900 : dur).call(zoom.transform, t);
  };
  /* 形（ルートなど）全体が入るように移動する */
  M.flyToGeo = function (geo, maxK, dur) {
    if (!proj || !path) return;
    // 多角形の向きをそろえてから範囲を測る（逆向きだと地球全体とみなされる）
    const fix = g => {
      if (!g) return g;
      if (g.type === "GeometryCollection") return { type: g.type, geometries: g.geometries.map(fix) };
      if (g.type === "Polygon" || g.type === "MultiPolygon") { const f = { type: "Feature", geometry: JSON.parse(JSON.stringify(g)) }; fixWinding(f); return f.geometry; }
      return g;
    };
    const [[x0, y0], [x1, y1]] = path.bounds(fix(geo));
    if (!isFinite(x0)) return;
    const pad = 70, w = Math.max(20, x1 - x0), h = Math.max(20, y1 - y0);
    // 地図の左上の年表示・下のボタンを避けて少し余白を多めに
    const k = Math.max(1, Math.min(maxK || 8, (W - pad * 2) / w, (H - pad * 2 - 60) / h));
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const t = d3.zoomIdentity.translate(W / 2, H / 2 - 10).scale(k).translate(-cx, -cy);
    svg.transition().duration(dur == null ? 900 : dur).call(zoom.transform, t);
  };
  M.zoomBy = function (f) { svg.transition().duration(300).call(zoom.scaleBy, f); };
  M.home = function () { svg.transition().duration(700).call(zoom.transform, d3.zoomIdentity); };
  M.setShowLabels = function (v) { showLabels = v; scheduleLabels(); };
  M.setShowPins = function (v) { showPins = v; drawPins(); scheduleLabels(); };
  M.current = function () { return cur; };

  function debounce(f, ms) { let t; return () => { clearTimeout(t); t = setTimeout(f, ms); }; }
})(window.WH);

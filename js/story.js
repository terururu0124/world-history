/* ストーリー（流れ）の補助：出来事の並び・章・範囲 */
(function (WH) {
  "use strict";
  const ST = WH.ST = { cur: null };
  const cache = {};
  ST.def = id => SERIES.find(s => s.id === id);
  ST.events = function (id) {
    if (!cache[id]) cache[id] = EVENTS.filter(e => WH.seriesOf(e).includes(id)).sort((a, b) => a.y - b.y || (a.k || 2) - (b.k || 2));
    return cache[id];
  };
  ST.range = function (id) {
    const s = ST.def(id), L = ST.events(id);
    if (s && s.range) return s.range;
    if (!L.length) return [WH.YMIN, WH.YMAX];
    return [L[0].y, Math.max(...L.map(e => e.y2 != null ? e.y2 : e.y))];
  };
  /* 章：指定がなければ時代区分で自動的に分ける */
  ST.chapters = function (id) {
    const s = ST.def(id);
    if (s && s.chapters) return s.chapters;
    const [a, b] = ST.range(id), L = ST.events(id);
    return ERAS.filter(e => e.to > a && e.from <= b && L.some(x => x.y >= e.from && x.y < e.to))
      .map(e => ({ t: e.name, from: Math.max(e.from, a), to: Math.min(e.to - 1, b), d: "" }));
  };
  ST.chapterIdx = function (id, y) {
    const C = ST.chapters(id);
    for (let i = 0; i < C.length; i++) if (y >= C[i].from && y <= C[i].to) return i;
    // 章のすきま：直前の章
    let best = -1;
    for (let i = 0; i < C.length; i++) if (y >= C[i].from) best = i;
    return best;
  };
  ST.lanes = function (id) {
    const used = new Set(ST.events(id).map(e => e.r));
    return REGIONS.filter(r => used.has(r.id)).map(r => r.id);
  };
})(window.WH);

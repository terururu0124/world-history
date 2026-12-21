/* 共通の小道具 */
window.WH = window.WH || {};
(function (WH) {
  "use strict";

  /* 年の表記：-27 → 前27年 */
  WH.fmtYear = function (y, circa) {
    if (y == null || isNaN(y)) return "";
    y = Math.round(y);
    if (y === 0) y = 1;
    const s = y < 0 ? "前" + (-y) + "年" : y + "年";
    return circa ? s + "ごろ" : s;
  };
  WH.fmtRange = function (e) {
    if (e.y2 != null && e.y2 !== e.y) return WH.fmtYear(e.y) + "〜" + WH.fmtYear(e.y2) + (e.c ? "ごろ" : "");
    return WH.fmtYear(e.y, e.c);
  };
  /* 世紀：-27 → 前1世紀 */
  WH.century = function (y) {
    if (y < 0) return "前" + Math.ceil(-y / 100) + "世紀";
    return Math.ceil(Math.max(1, y) / 100) + "世紀";
  };

  WH.eraOf = function (y) {
    for (const e of ERAS) if (y < e.to) return e;
    return ERAS[ERAS.length - 1];
  };
  WH.region = function (id) { return REGIONS.find(r => r.id === id) || { id, name: id }; };
  WH.theme = function (id) { return THEMES.find(t => t.id === id) || { id, name: id }; };
  WH.series = function (id) { return SERIES.find(s => s.id === id); };
  WH.seriesOf = function (e) { return e.s ? (Array.isArray(e.s) ? e.s : [e.s]) : []; };

  /* HTMLエスケープ */
  WH.esc = function (s) {
    return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  };

  /* 本文の記法 → HTML。[[用語]] {{人物}} [[用語|表示]] */
  WH.markup = function (text) {
    let h = WH.esc(text);
    h = h.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (m, k, d) =>
      `<a class="lk term${TERMS[k] ? "" : " missing"}" data-term="${k}">${d || k}</a>`);
    h = h.replace(/\{\{([^}|]+)(?:\|([^}]+))?\}\}/g, (m, k, d) =>
      `<a class="lk person${PEOPLE[k] ? "" : " missing"}" data-person="${k}">${d || k}</a>`);
    return h;
  };
  /* 本文から用語・人物のキーを抜き出す */
  WH.refs = function (e) {
    const terms = new Set(), people = new Set();
    const all = [e.t].concat(e.b || []).join("\n");
    all.replace(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g, (m, k) => terms.add(k));
    all.replace(/\{\{([^}|]+)(?:\|[^}]+)?\}\}/g, (m, k) => people.add(k));
    return { terms: [...terms], people: [...people] };
  };
  WH.plain = function (text) {
    return String(text).replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (m, k, d) => d || k)
      .replace(/\{\{([^}|]+)(?:\|([^}]+))?\}\}/g, (m, k, d) => d || k);
  };

  /* 国名の日本語化 */
  WH.jaName = function (name, year) {
    if (!name) return "";
    const ov = NAMES_JA_YEAR[name];
    if (ov) for (const [lim, n] of ov) if (year < lim) return n;
    if (NAMES_JA[name]) return NAMES_JA[name];
    const m = name.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
    if (m && NAMES_JA_SUFFIX[m[2]]) {
      const base = NAMES_JA[m[1]] || m[1];
      return base + "（" + NAMES_JA_SUFFIX[m[2]] + "）";
    }
    return null;
  };

  /* 名前から安定した色番号 */
  WH.hash = function (s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  };

  /* 年表の基準尺度：年 → 0〜1（時代ごとに幅を変えた折れ線） */
  (function () {
    const dom = [ERAS[0].from], rng = [0];
    let acc = 0;
    const tot = ERAS.reduce((a, e) => a + e.w, 0);
    for (const e of ERAS) { acc += e.w / tot; dom.push(e.to); rng.push(acc); }
    WH.base = d3.scaleLinear().domain(dom).range(rng).clamp(false);
    WH.YMIN = dom[0]; WH.YMAX = dom[dom.length - 1];
  })();

  WH.clampYear = function (y) { return Math.max(WH.YMIN, Math.min(WH.YMAX, Math.round(y))); };

  WH.store = {
    get(k, d) { try { const v = localStorage.getItem("wh." + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("wh." + k, JSON.stringify(v)); } catch (e) { } }
  };

  /* イベント発行 */
  const subs = {};
  WH.on = function (ev, fn) { (subs[ev] = subs[ev] || []).push(fn); };
  WH.emit = function (ev, a) { (subs[ev] || []).forEach(f => f(a)); };
})(window.WH);

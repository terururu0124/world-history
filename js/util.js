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

  /* 検索用の正規化：カタカナ→ひらがな、全角英数→半角、＝・空白などを除く */
  WH.norm = function (s) {
    return String(s || "").normalize("NFKC").toLowerCase()
      .replace(/[\u30a1-\u30f6]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60))
      .replace(/[=＝・･\s　\-‐－—「」『』（）()]/g, "");
  };

  /* 参考リンク（照合に使ったウィキペディアの記事） */
  WH.srcOf = function (kind, key) {
    const t = window.WH_SRC && WH_SRC[kind] && WH_SRC[kind][key];
    if (!t) return null;
    const search = t[0] === "?", title = search ? t.slice(1) : t;
    const url = search
      ? "https://ja.wikipedia.org/w/index.php?search=" + encodeURIComponent(title) + "&go=" + encodeURIComponent("表示")
      : "https://ja.wikipedia.org/wiki/" + encodeURIComponent(title.replace(/ /g, "_"));
    return { title, url, search };
  };
  WH.srcHtml = function (kind, key) {
    const s = WH.srcOf(kind, key);
    if (!s) return "";
    return `<div class="src">参考：<a href="${s.url}" target="_blank" rel="noopener">ウィキペディア「${WH.esc(s.title)}」${s.search ? "（検索）" : ""}</a></div>`;
  };

  /* 既読・ブックマーク（このブラウザに保存） */
  WH.marks = (function () {
    const read = new Set(WH.store.get("read", []));
    const bm = new Set(WH.store.get("bm", []));
    return {
      isRead: id => read.has(id),
      markRead(id) { if (!read.has(id)) { read.add(id); WH.store.set("read", [...read]); WH.emit("marks"); } },
      readCount: ids => ids.filter(id => read.has(id)).length,
      clearRead() { read.clear(); WH.store.set("read", []); WH.emit("marks"); },
      isBm: key => bm.has(key),
      toggleBm(key) { bm.has(key) ? bm.delete(key) : bm.add(key); WH.store.set("bm", [...bm]); WH.emit("marks"); return bm.has(key); },
      bms: () => [...bm]
    };
  })();
  /* ブックマークのボタン（key：e:出来事ID / t:用語 / p:人物） */
  WH.bmBtn = function (key) {
    const on = WH.marks.isBm(key);
    return `<button class="bm${on ? " on" : ""}" data-bm="${WH.esc(key)}" title="${on ? "ブックマークを外す" : "ブックマークする"}">${on ? "★" : "☆"}</button>`;
  };

  /* 人物の生没年（はっきりしない人物は「ごろ」） */
  WH.lifeOf = function (p) {
    if (!p || !p.l) return "";
    const f = y => y == null ? "?" : WH.fmtYear(y) + (p.lc ? "ごろ" : "");
    return f(p.l[0]) + "〜" + f(p.l[1]);
  };

  /* イベント発行 */
  const subs = {};
  WH.on = function (ev, fn) { (subs[ev] = subs[ev] || []).push(fn); };
  WH.emit = function (ev, a) { (subs[ev] || []).forEach(f => f(a)); };
})(window.WH);

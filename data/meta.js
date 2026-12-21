/* 地域・テーマ・時代区分・流れ（シリーズ）の定義と、データ登録の入口 */
window.EVENTS = [];
window.TERMS = {};
window.PEOPLE = {};

/* 各 events-*.js から呼ぶ：WH_ADD({ events:[...], terms:{...}, people:{...} })
 * 出来事の書式
 *   id  : 固有ID
 *   y   : 年（紀元前はマイナス。前27年 = -27）   y2: 終わりの年（期間の出来事のみ）
 *   c   : 年代に「ごろ」を付ける場合 true
 *   t   : 見出し
 *   r   : 地域（REGIONS の id）  th: テーマ（THEMES の id）
 *   at  : 地図上の位置 [経度, 緯度]   z: 地図の拡大率（省略時 4）
 *   k   : 重要度 1=最重要 2=重要 3=補足
 *   s   : 流れ（SERIES の id）。複数なら配列
 *   b   : 本文（行の配列）。「見出し｜本文」で行頭に小見出し。
 *         [[語句]] は用語、{{人名}} は人物へのリンク。[[語句|表示]] で表示を変えられる
 * 用語の書式  "語句": { r:"よみ", d:"説明", en:"原語など（任意）" }
 * 人物の書式  "人名": { f:"正式名・別名", l:[生年, 没年], role:"肩書き", d:"説明" }
 *   生没年が不明なら null、在位などは d に書く
 */
window.WH_ADD = function (o) {
  if (o.events) EVENTS.push(...o.events);
  if (o.terms) Object.assign(TERMS, o.terms);
  if (o.people) Object.assign(PEOPLE, o.people);
};

window.REGIONS = [
  { id: "gl", name: "世界" },
  { id: "eu", name: "ヨーロッパ" },
  { id: "me", name: "西アジア・北アフリカ" },
  { id: "sa", name: "南アジア" },
  { id: "ca", name: "内陸アジア" },
  { id: "ea", name: "東アジア" },
  { id: "jp", name: "日本" },
  { id: "se", name: "東南アジア" },
  { id: "af", name: "アフリカ" },
  { id: "am", name: "南北アメリカ" }
];

window.THEMES = [
  { id: "pol", name: "政治・国家" },
  { id: "war", name: "戦争・外交" },
  { id: "rel", name: "宗教・思想" },
  { id: "cul", name: "文化・科学" },
  { id: "eco", name: "経済・社会" }
];

/* 時代区分（年表の目盛りの比率もここで決める） */
window.ERAS = [
  { id: "anc", name: "古代文明", from: -3500, to: -800, w: 0.18 },
  { id: "cla", name: "古典古代", from: -800, to: 600, w: 0.22 },
  { id: "med", name: "中世", from: 600, to: 1450, w: 0.18 },
  { id: "ear", name: "近世", from: 1450, to: 1789, w: 0.16 },
  { id: "mod", name: "近代", from: 1789, to: 1914, w: 0.12 },
  { id: "con", name: "現代", from: 1914, to: 2012, w: 0.14 }
];

/* 流れ：特定のテーマを順番に追うためのまとまり */
window.SERIES = [
  { id: "orient", name: "古代オリエント", d: "メソポタミア・エジプトから、アッシリア・アケメネス朝による統一まで" },
  { id: "greece", name: "古代ギリシア・ヘレニズム", d: "ポリスの成立からアレクサンドロスの帝国とヘレニズム世界まで" },
  { id: "rome", name: "ローマの歴史", d: "建国伝説から共和政・帝政を経て、西ローマ帝国の滅亡、ビザンツ帝国の終わり（1453年）まで" },
  { id: "christ", name: "キリスト教の歩み", d: "成立・迫害・公認・国教化から、教会の分裂、宗教改革まで" },
  { id: "china", name: "中国の王朝", d: "殷・周から秦漢、隋唐、宋元明清、そして中華人民共和国まで" },
  { id: "india", name: "インドの歴史", d: "インダス文明からムガル帝国、独立まで" },
  { id: "islam", name: "イスラーム世界", d: "ムハンマドから諸王朝、オスマン帝国まで" },
  { id: "medeu", name: "中世ヨーロッパ", d: "フランク王国から十字軍、百年戦争まで" },
  { id: "early", name: "近世ヨーロッパと大航海", d: "ルネサンス・大航海時代・宗教改革・主権国家体制" },
  { id: "revol", name: "市民革命と国民国家", d: "アメリカ独立・フランス革命から、イタリア・ドイツの統一まで" },
  { id: "wars", name: "二つの世界大戦と冷戦", d: "帝国主義から第一次・第二次世界大戦、冷戦の終結まで" },
  { id: "japan", name: "日本の歩み（世界とのつながり）", d: "世界史と関わる日本の主な出来事" }
];

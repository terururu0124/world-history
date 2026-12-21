# 世界史アトラス

世界地図と年表を同時に見ながら、世界史の流れを学ぶためのサイトです。

- 年表の出来事を選ぶと、地図がその年の勢力図に切り替わり、場所へ移動します
- 本文中の用語・人物はクリックすると解説が開きます（用語・人物の一覧と検索あり）
- 地図は「シンプル」（色分けの地図）と「リアル」（NASA の衛星画像に勢力を重ねる）を切り替えられます
- 「ストーリー」では、ローマの歴史・インダス文明・中国王朝・アメリカ民主主義などのテーマを選ぶと、年表・地図・解説がそのストーリーの出来事だけになり、章ごとにたどれます（自動再生あり）
- 「同時代」タブで、同じ時期にほかの地域で起きたことを比べられます

## データ

| 内容 | 出典 | ライセンス |
|---|---|---|
| 国境・勢力範囲（`data/maps/`） | [historical-basemaps](https://github.com/aourednik/historical-basemaps)（André Ourednik ほか）を mapshaper で簡略化し TopoJSON に変換 | GPL-3.0（`LICENSES/historical-basemaps-GPL-3.0.txt`） |
| 海岸線（`data/land.json`） | Natural Earth（world-atlas 経由） | パブリックドメイン |
| 衛星画像（`data/relief/`） | NASA Earth Observatory「Blue Marble: Shaded Relief and Bathymetry」（NASA GIBS、FreeTiler 配布の z0〜7 タイル）をナチュラルアース図法のタイルに変換 | NASA オープンデータ（自由に利用可・出典表示を推奨） |
| 出来事・用語・人物（`data/events-*.js`） | このサイトのために作成 | — |

地図は約60の時点のものしかないため、その間の年では直前の時点の地図を表示します。境界線はおおよその目安です。

## ファイル

- `index.html` … 画面
- `css/app.css` … 見た目（古地図テーマ／夜テーマ）
- `js/` … 地図（map.js）、年表（timeline.js）、右パネル（panel.js）、全体（app.js）
- `data/meta.js` … 地域・テーマ・時代区分・ストーリー（章・強調する勢力・初期表示）の定義
- `data/events-stories.js` … ストーリー用に追加した出来事（先史・インダス文明・アメリカ民主主義）
- `js/story.js` … ストーリーの章・範囲の計算
- `data/events-*.js` … 出来事と用語・人物（書式は `data/meta.js` の先頭に説明あり）
- `data/names-ja.js` … 地図上の国名の日本語訳

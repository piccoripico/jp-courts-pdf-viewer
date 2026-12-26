# 技術仕様書

日本語 | [English](SPEC.en.md)

本書は、裁判所PDF Viewer のアーキテクチャ、同梱データ、ビルド・検証手順、および既知の制約をまとめた開発者・審査者向け仕様書です。個別関数の閾値や回帰条件の詳細は `src/` の実装および `tests/unit/` の自動テストを正とし、サードパーティ権利表記は [README.md](../README.md#出典ライセンス) を参照してください。

## 1. アーキテクチャと処理パイプライン

### 1.1 モジュール構成

| パス | 役割 |
| --- | --- |
| `extension/` | 静的リソース（`manifest.json`、`_locales/`、`viewer.html`、`viewer.css`、`fonts.css`、`icons/`、`LICENSE`）。`manifest.json` が製品バージョンの唯一の正 |
| `src/background.ts` | 裁判所 PDF URL 向け `declarativeNetRequest` ルール登録 |
| `src/detail.ts` | 詳細ページ（`detail[0-9]+`）の「全文」「要旨」「添付文書」リンクのクリック時ルーティング |
| `src/viewer.ts` | ビューア UI 制御、読解支援読込、設定永続化、Find・書き出し統合 |
| `src/pdf/` | PDF.js 抽出、オンデマンド描画、グリフ座標証明、下線検出、ErrorFont 検出 |
| `src/layout/` | 物理行組立て、約物カーニング判定、余白行番号・フッター分離、空白・字下げ・段落復元、行内・切り抜き画像分類 |
| `src/tables/` | 罫線・塗りつぶし解析、物理表証明、連続ページ表グループ化、セル折り返し復元 |
| `src/support/` | 同梱索引デコード、法令参照マッチング、UTF-16 厳密アンカー検索、9 カテゴリ通知集約 |
| `src/export/` | HTML / Markdown / TXT / JSON（`court-pdf-viewer/3`）の遅延シリアライズと表示スタイル生成 |

- **マルチブラウザ対応**: 追跡ソースでは Chromium MV3 の `extension/manifest.json` のみを管理し、ビルド時に `scripts/assets/firefox_manifest.py` が Firefox MV3 用マニフェストを機械生成します。

### 1.2 URL ルーティングと原本リンク

- **DNR リダイレクト（`src/background.ts`）**: メインフレーム遷移（通常クリック、右クリックによる新タブ遷移、修飾キー付きクリック、URL 直接入力等）について、Rule 1 で全文 PDF（`https://www.courts.go.jp/assets/hanrei/hanrei-pdf-<id>.pdf`）を `viewer.html?id=<id>` へ、Rule 2 で知的財産裁判例の要旨 PDF（`https://www.courts.go.jp/assets/hanrei/hanrei-point_pdf-<id>.pdf`）を `viewer.html?id=<id>&kind=point` へリダイレクトします（要旨 PDF でも読解支援サイドパネルを有効にします）。添付文書 PDF URL（`.../attachmentfile/attachmentfile-file-<num>.pdf`）は DNR の対象外です。
- **詳細ページのクリック時ルーティング（`src/detail.ts`）**: 裁判例詳細ページ（`https://www.courts.go.jp/hanrei/*/detail*/index.html`）の公式 `dl`「全文」行および「要旨」行における信頼された通常左クリック時のみ動作します（事前の DOM 走査や `href` 改変なし）。「全文」リンクおよび「要旨」リンクは元の `&detail=<detailN>` を引き継ぐためにインターセプトし（右クリック等で開いた場合は DNR によりビューアで開きます）、「添付文書」リンクは `&attachment=<url>&detail=<detailN>` を付与してビューアで開きます（右クリック等ではブラウザ標準の PDF 表示になります）。
- **`#source`（`裁判所Web ↗`）の解決順**: ① URL の検証済み `?detail=detail[0-9]+` → ② 同梱索引の代表 `detail`（`2..8`）→ ③ 未収録 PDF 直接アクセス時のフォールバック（要旨 PDF は `detail8`、全文・添付文書は `detail2`）。

### 1.3 抽出・レイアウト復元・読解支援パイプライン

1. **オンデマンド描画と座標証明（`src/pdf/`）**: 各ページでテキスト・演算子・ベクターパス・画像有無を抽出し、画素参照が必要なページのみ 3× ラスタライズします（濃色罫線の証明失敗時のみ 9× 再描画）。プレビュー用 `#pdf` タブは `IntersectionObserver` で 1.45× 遅延描画します。`positionedGlyphs` は 1 ページ最大 1 回のみ計算して共有し、テキスト描画命令上の `ErrorFont` のみを検出します。
2. **物理行とレイアウト復元（`src/layout/`）**: 検証済みの 5 刻み余白行番号・ページ番号フッターを分離し、方向付き全角約物カーニングと真の文字衝突を区別します。ルビ重なりを除外した上付き・下付き文字（`<sup>`/`<sub>`）の検出・書き出し、および `sourceGlyphs` 照合による合成空白の抑制を行います。行頭空白・行内空白・段落の 3 復元スイッチは同一の原本抽出結果から独立して切り替えられ、元の文字を改変しません。行内小画像は白背景モノクロ判定付き（ダークモード反転合成対応）で文章内に保持し、本文と共存するブロック画像は切り抜き画像として直接表示します。全ページスキャン、切り抜き対象外の画像ページ、および列／段組み警告を伴うベクター図ページ（表・画像なし）は、折りたたみなしでページ画像として直接表示します。
3. **物理表の証明（`src/tables/`）**: 閉じた格子（Word コーナー矩形やクリップ外枠を含む）と全セル帰属を幾何学的に証明できた表のみ本文表（視覚的 `<caption>` なし、`aria-label` 付与）へ昇格します。要旨 PDF 冒頭表等に含まれる表内 1 行インライン画像や縦 1 文字見出しセルの水平結合（段落復元 ON 時）にも対応しています。本文表へ昇格できなかった参考物理表や構造未確定の罫線・格子を含むページでは、該当ページ末尾に折りたたみの `<details class="page-table-disclosure">`（見出し: `表の物理構造（参考）`）を挿入し、参考表および展開時に 1.45× 遅延描画する原本ページ画像を保持します。
4. **9 通知カテゴリ（`src/support/messages.ts`）**: 抽出・配置上の注意点は `画像`、`文字抽出なし`、`文字`、`空白・字下げ`、`改行`、`読み順`、`線引き`、`表・罫線`、`その他の描画・配置` の 9 カテゴリへ集約し、閲覧や書き出しを阻害しません。
5. **読解支援・Find・遅延書き出し**: 主判例索引・通称/関連記事リンク・法令リンク・判例解説目次を並列取得し、9 カテゴリで表示します（判例 ID 表記は `hanrei_id` に統一）。`{ property, text }` アンカーは UTF-16 原本オフセットに結合し `CSS.highlights` で強調表示します。書き出しは選択された形式のみを実行時に生成します。
6. **設定の永続化・確認・初期化（`src/viewer.ts`）**: 表示・強調・原文復元の設定はブラウザの `localStorage`（キー `settings`）へ保存します。画面表示またはスタイルのプリセットを `custom`（カスタム設定）から他のプリセットへ切り替える際は、`window.confirm` で上書き確認を行います。設定パネルの「原文復元」の次に「設定のリセット」セクション（右揃えの「初期設定に戻す」赤系ボタン `#reset-settings`、警告色トークン `--error` / `--error-bg`）を配置し、クリック時に `window.confirm` で確認したうえで全設定を初期値（`settingsFrom({})`）へ戻し、保存成功時に操作通知バー（`#operation-status`）へ完了通知を表示します。

### 1.4 不変条件と設計上の対象外

- **完全ローカル・不変依存物**: 外部通信・テレメトリ・実行時フォント取得を行わず、公式 PDF.js `6.5.438`（`useWorkerFetch: false`）と同梱 BIZ UD フォントを未改変・ハッシュ検証済みで使用します。
- **推測の排除**: OCR による文字起こし、未証明の複雑表の補完、明示参照を超える旧版・相対法令の推測は行いません。

## 2. 同梱読解支援データ仕様

### 2.1 ピン留めされた原典入力（`data/inputs.json`）

原典ファイル 7 点は `data/inputs.json`（`name`、`bytes`、`sha256`、`url`）でハッシュピン留めしています。ビルド前にバージョン別ディレクトリ `local/v<version>/`（Git 無視対象）へ配置します。初回（`v0.1.0`）は `local/v0.1.0/` に全 7 ファイルを配置し、以後は追加・更新したファイルのみ該当バージョンフォルダへ配置します。`scripts/raw_inputs.py` が現在の製品バージョン以下の最新フォルダから各ファイルを解決し、ピン不一致時は停止します。

| 区分 | ファイル | 配布元 |
| --- | --- | --- |
| 判例の知識グラフ（2026年12月版） | `hanrei_public.ttl.gz`, `ontology.ttl`, `caseinfo.ttl.gz`, `dbpedia.ttl.gz` | `https://github.com/JurisInformaticsCenter/KGraphNavi/releases/tag/caselaw-data-2026.12` |
| 判例解説刊行物目次リスト（v3.0.0） | `hanrei-publications-toc-list.json.gz` | `https://github.com/piccoripico/hanrei-publications-toc-list/releases/tag/v3.0.0` |
| 実行時依存物 | `pdfjs-6.5.438-dist.zip` | `https://github.com/mozilla/pdf.js/releases/tag/v6.5.438` |
| 実行時依存物 | `BIZ_UDGothic,BIZ_UDMincho,BIZ_UDPGothic,BIZ_UDPMincho.zip` | `https://fonts.google.com/?query=BIZ+UD` |

### 2.2 生成パイプラインとデータセット（`extension/data/`）

1. **RDF 射影（`scripts/data/project_rdf.py`）**: UTF-8 の Turtle（`.ttl` / `.ttl.gz`）の非 PN Unicode ローカル名を明示的 `<IRI>` へ正規化し、`pyoxigraph` で厳格にパースしてソート・重複排除済みの 4 列 TSV（`subject\tpredicate\tobject\ttype`）を出力します。
2. **補正台帳（`data/corrections/laws.json`）**: `raw_sha256` を使用中の `hanrei_public.ttl.gz` にピン留めし、監査済みトリプル補正（現在空: `[]`）を適用します。
3. **索引生成（`scripts/build_data.py`）**: `expand_support.py`、`link_support.py`、`assemble_support.py`、`build_commentaries.py` を実行し、`data/notices/` をコピーして全件検証を通過した後、`extension/data/` をアトミックに更新します。

| ディレクトリ / ファイル | 内容と主な制約 |
| --- | --- |
| `00.json.gz`〜`99.json.gz`, `index-summary.json`, `NOTICE.txt` | 主判例索引（67,825 件、下 2 桁シャード）。`source`、代表 `detail`（`2..8`）、`groups`、`{ property, text }` アンカーを格納。`類似判例` の定数 `similarityMethod` ほか内部管理フィールドは除外 |
| `names/cases.json`, `names/laws.json.gz`, `names/NOTICE.txt` | Wikipedia / DBpedia リンク索引（厳密な 1:1 事件番号結合・法令 1,149 件）。記事本文や `rdfs:comment` は非同梱 |
| `commentaries/cases.json.gz`, `commentaries/NOTICE.txt` | 判例解説目次索引（主索引と PDF URL 一致の 6,983 行 / 3,978 件）。URL は `https://ndlsearch.ndl.go.jp/books/...` のみ許可し、公取委審決項目・出版社 URL・調査官解説の重複 `toc_heading` は除外 |

### 2.3 データ更新手順

1. 更新対象の原典ファイルのみを新バージョンの `local/v<version>/` に配置し、`data/inputs.json`、`data/corrections/laws.json`（`raw_sha256`）、`data/notices/*/NOTICE.txt`、および `extension/viewer.html`（`#about-rights` の版表示・リンク）を更新します。
2. `npm run build:data` を実行し、全データ検証の通過を確認します。
3. `npm test` および `npm run build` を実行し、生成された拡張機能を実ブラウザで確認します。

## 3. ビルド・配布および検証手順

### 3.1 バージョン管理と出力構成

製品バージョンの唯一の正は `extension/manifest.json` の `"version"` です（`package.json` には `version` を置きません）。`npm run build` は既存の `dist/v<version>/` の上書きを拒否し、新規ディレクトリに以下 3 ファイルのみを出力します。

| 出力パス | 用途 |
| --- | --- |
| `dist/v<version>/cpv-v<version>-chromium.zip` | Chrome Web Store / Edge Add-ons 提出用 ZIP（ルート直下に `manifest.json`） |
| `dist/v<version>/cpv-v<version>-firefox.zip` | Firefox Add-ons（AMO）提出用 ZIP（ルート直下に `manifest.json`） |
| `dist/v<version>/manifest.json` | ソースコミット、追跡ソース目録、両ターゲットのペイロード目録、ZIP ハッシュ |

### 3.2 ビルド手順と Firefox 導出規約

Windows PowerShell / Linux / macOS でネイティブ実行できます（要件: Node.js 22+、Python 3.13+、`pip install -r requirements.txt`）。

1. **Stage A（データ生成）**: `npm run build:data`（`python scripts/build_data.py`）で `extension/data/` を生成・検証します。
2. **Stage B（拡張機能ビルド）**: クリーンな Git 作業ツリーで `npm run build`（`python scripts/build.py`）を実行します。一時ステージング領域で PDF.js 展開（`data/vendor.sha256` 照合）、`npm test`、索引検証、BIZ UD フォントの WOFF2 可逆変換（`data/font-assets.json` 照合）を行い、Chromium / Firefox 両提出用 ZIP を決定論的に生成・検証します。

- **Firefox マニフェスト導出（`scripts/assets/firefox_manifest.py`）**: `extension/manifest.json` から `minimum_chrome_version` を除去し、`background` を `{ "scripts": ["js/background.js"], "type": "module" }` に変換し、`browser_specific_settings.gecko`（`id: "jp-courts-pdf-viewer@piccoripico.github.io"`, `strict_min_version: "140.0"`, `data_collection_permissions: { "required": ["none"] }`）を付与します。
- **ZIP 決定論性**: エントリを相対 POSIX パス辞書順に整列し、固定タイムスタンプ `(1980, 1, 1, 0, 0, 0)`、`create_system = 3`、`0o100644`、`ZIP_DEFLATED`（level 6）で格納します。追跡ソース（`src/`, `scripts/`, `tests/`, `docs/`, `local/`, `data/corrections/`）は配布 ZIP に含めません。

### 3.3 検証体系

| 層 | コマンド | 検証対象 |
| --- | --- | --- |
| 単体・契約テスト | `npm test` | TypeScript コンパイルおよび `tests/unit/**/*.test.mjs`（抽出・復元・表・読解支援・UI/WCAG・パッケージ衛生・Firefox 変換） |
| Python 単体テスト | `python -m unittest tests/unit/packaging/test_project_rdf.py tests/verify/verify_expanded_contract.py tests/verify/verify_index_format.py tests/verify/verify_law_build.py` | RDF 射影・データ展開契約・決定論的 gzip/ZIP・Firefox マニフェスト変換 |
| 境界制御テスト | `python tests/verify/test_source_inventory.py` | 追跡ソースと生成ステージの分離契約 |
| データ全件検証 | `npm run build:data` 内で自動実行 | `verify_index.mjs`, `verify_support_projection.mjs`, `verify_nicknames.py`, `verify_law_links.py`, `verify_commentaries.py`, `verify_law_source.py` |
| 配布物検証 | `python tests/verify/verify_local_extension.py dist/v<version>` | Chromium / Firefox 両 ZIP の全ファイル・ハッシュ・マニフェスト一致 |
| バージョン耐性検証 | `python tests/verify/verify_release_version.py dist/v<version>` | バージョン不一致・アーカイブ名改ざんに対する拒否検証（1 positive / 9 negative） |
| ソース目録検証 | `python tests/verify/verify_source_inventory.py --source . --commit <sha> --manifest dist/v<version>/manifest.json` | クリーンな Git コミットと配布マニフェストの完全一致 |
| 静的解析・整形検査 | `npm run lint`（Biome） / `ruff check scripts tests`・`ruff format --check scripts tests` | `src/`・`scripts/`・`tests/` の静的解析およびコード整形の整合性（Markdown は対象外） |
| CI 自動検証 | `.github/workflows/ci.yml`（GitHub Actions） | Push / PR 時に Biome・Ruff・`npm test`・Python 単体／境界テストを自動実行 |

実ブラウザ確認では、Chrome / Edge は `cpv-v<version>-chromium.zip` を一時フォルダへ展開してデベロッパーモードから読み込み、Firefox は `about:debugging` から `cpv-v<version>-firefox.zip` を直接指定して動作確認します。

## 4. 既知の制約

### 4.1 全般的な制約

- **原本優先**: ページ番号はすべて 1 始まりの物理 PDF ページ番号であり、`https://www.courts.go.jp/` 上の元のPDFが常に正となります。
- **未収録 PDF 直接遷移時の `#source` リンク**: 索引未収録の PDF を URL 直接アクセスや右クリック等の DNR リダイレクト経由で開いた場合、`#source` は要旨 PDF で `detail8`、全文・添付文書で `detail2` の URL（`https://www.courts.go.jp/hanrei/<id>/<detailN>/index.html`）へフォールバックします（詳細ページからの通常左クリックおよび索引収録済み 67,825 件は該当の `detailN` を保持・解決します）。
- **OCR 埋め込み表の例**: `https://www.courts.go.jp/hanrei/97248/detail4/index.html` の添付文書 1 は OCR 埋め込み表を含むため構造復元が困難であり、現状のまま許容しています。

### 4.2 個別の既知制約

| PDF / 箇所 | 制約 | 現在の扱い |
| --- | --- | --- |
| 88206 p2 | リテラル境界空白の根拠がない括弧付き裁判官署名の折り返し | 空白を補わず物理改行を保持 |
| 88443 p25/p57 | 右端充填率が 2em 超不足する一部の表セル折り返し | セル帰属と物理根拠を保持 |
| 205663 | ベクター図の意味・接続関係の再構成対象外 | ページ画像として直接表示し生テキストと警告を保持 |
| 91082 p9/p10 | 複合切り抜き図と抽出ラベル（`図１`〜`図４`）の水平比率差 | キャプション行の直後に複合切り抜き画像を直接表示 |
| 93500 p14 | フランス語合字および語間空白幅の差異 | 原本抽出テキストと `空白・字下げ` 警告を保守的に保持 |
| 53000 | 公式 PDF.js における既知の IVS 喪失（非埋め込みフォントは正常） | PDF.js の挙動として許容し誤警告を抑制 |
| 93104 p1/p2 | 行内の非テキスト小記号 | ダークモード反転対応の行内画像（`［画像］`）として表示 |
| 96871 p19/p25 | L 字型ヘッダセル（p19）および 0.01pt 罫線隙間（p25） | 参考プレビュー（`tablePreview`）として保持 |
| 97290 p22 | 階段状の非矩形外枠および淡色罫線 | 参考プレビュー（`tablePreview`）として保持 |
| 5720 | 未認識の表・一覧 | ヒューリスティックを適用せず原本配置を保持 |
| 93177 / 93704 | Find でのリテラル複数一致 | 事例固有フィルタを入れず全一致を保持 |
| 90053 p211 | 真の `dx = 0` 半角 `(` ＋ `【` 重なり（`0.5em`） | 真の非単調重なりとして `読み順` 警告を保持 |

### 4.3 検証済み既知制約台帳（17 件）

公式 PDF.js 6.5.438 の抽出差（IVS 喪失 9 件・未定義 `0x0A` グリフ 4 件）および複雑表幾何（4 ページ）の検証記録です。

| ID | 裁判例・ページ | 原本位置 | 既知の差 |
| --- | --- | --- | --- |
| IVS-01 | [54227 p65](https://www.courts.go.jp/assets/hanrei/hanrei-pdf-54227.pdf) | 命令 59 / operand 0 / byte 44 | 蝕（U+8755）に対する U+E0100 の喪失 |
| IVS-02 | [54227 p72](https://www.courts.go.jp/assets/hanrei/hanrei-pdf-54227.pdf) | 命令 47 / operand 0 / byte 8 | 捗（U+6357）に対する U+E0100 の喪失 |
| IVS-03 | [54227 p77](https://www.courts.go.jp/assets/hanrei/hanrei-pdf-54227.pdf) | 命令 7 / operand 0 / byte 40 | 梗（U+6897）に対する U+E0100 の喪失 |
| IVS-04 | [54227 p84](https://www.courts.go.jp/assets/hanrei/hanrei-pdf-54227.pdf) | 命令 83 / operand 0 / byte 34 | 僅（U+50C5）に対する U+E0100 の喪失 |
| IVS-05 | [53000 p4](https://www.courts.go.jp/assets/hanrei/hanrei-pdf-53000.pdf) | 命令 71 / operand 0 / byte 68 | 兎（U+514E）に対する U+E0100 の喪失 |
| IVS-06 | [53000 p8](https://www.courts.go.jp/assets/hanrei/hanrei-pdf-53000.pdf) | 命令 23 / operand 0 / byte 38 | 梗（U+6897）に対する U+E0100 の喪失 |
| IVS-07 | [53000 p10](https://www.courts.go.jp/assets/hanrei/hanrei-pdf-53000.pdf) | 命令 51 / operand 0 / byte 66 | 汲（U+6C72）に対する U+E0100 の喪失 |
| IVS-08 | [63036 p1](https://www.courts.go.jp/assets/hanrei/hanrei-pdf-63036.pdf) | 命令 23 / operand 0 / byte 48 | 茨（U+8328）に対する U+E0100 の喪失 |
| IVS-09 | [63036 p1](https://www.courts.go.jp/assets/hanrei/hanrei-pdf-63036.pdf) | 命令 23 / operand 0 / byte 58 | 釜（U+91DC）に対する U+E0100 の喪失 |
| 0A-01 | [54227 p9](https://www.courts.go.jp/assets/hanrei/hanrei-pdf-54227.pdf) | 命令 79 / operand 0 / byte 0 | 未定義 0A、座標 [519.87, 421.6] pt、文字対応未確定 |
| 0A-02 | [54227 p26](https://www.courts.go.jp/assets/hanrei/hanrei-pdf-54227.pdf) | 命令 13 / operand 0 / byte 0 | 未定義 0A、座標 [315.87, 733.41] pt、文字対応未確定 |
| 0A-03 | [54227 p28](https://www.courts.go.jp/assets/hanrei/hanrei-pdf-54227.pdf) | 命令 31 / operand 0 / byte 0 | 未定義 0A、座標 [255.87, 648.37] pt、文字対応未確定 |
| 0A-04 | [63036 p4](https://www.courts.go.jp/assets/hanrei/hanrei-pdf-63036.pdf) | 命令 37 / operand 0 / byte 0 | 未定義 0A、座標 [339.87, 620.02] pt、文字対応未確定 |

| ID | 裁判例・ページ | 未復元セル所属 / 制約 |
| --- | --- | --- |
| TABLE-01 | [96871 p19](https://www.courts.go.jp/assets/hanrei/hanrei-pdf-96871.pdf) | 19 組（L 字型結合ヘッダ） |
| TABLE-02 | [96871 p25](https://www.courts.go.jp/assets/hanrei/hanrei-pdf-96871.pdf) | 1 組（0.01pt fill 隙間） |
| TABLE-03 | [97290 p22](https://www.courts.go.jp/assets/hanrei/hanrei-pdf-97290.pdf) | 62 組（非矩形外枠・淡色罫線） |
| TABLE-04 | [97290 p27](https://www.courts.go.jp/assets/hanrei/hanrei-pdf-97290.pdf) | 36 組（座標・表構造の統一証明対象） |

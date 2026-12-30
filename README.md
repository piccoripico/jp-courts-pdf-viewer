# 裁判所PDF Viewer

日本語 | [English](README.en.md)

[裁判所ウェブサイト「裁判例検索」](https://www.courts.go.jp/hanrei/search1/index.html)に掲載されているPDFの閲覧・読解を支援するビューアです。PDFのテキスト化、画面表示の調整、事件に関する情報の表示などの機能を備えています。

<p>
  <a href="https://chromewebstore.google.com/detail/mkimbchadebfmodilldoinchhipljnai"><img src="docs/store/badge-chrome.png" alt="Chrome ウェブストアで入手（Chrome / Edge）" height="58"></a>
  <!-- Firefox 公開後に横並びで追加:
  <a href="FIREFOX_AMO_URL"><img src="docs/store/badge-firefox.png" alt="Firefox Add-ons で入手" height="58"></a>
  -->
</p>

※ Microsoft Edge でも Chrome ウェブストアからインストールできます。Firefox Add-ons は申請中です。

「裁判例検索」の「全文」（または「要旨」「添付文書」）リンクをクリックすると本ビューアで開きます。

| ライトテーマ / 読解支援パネル | ダークテーマ / 設定パネル |
| --- | --- |
| ![ライトテーマと読解支援パネル](docs/store/screenshot-01-main.png) | ![ダークテーマと設定パネル](docs/store/screenshot-02-dark-settings.png) |

## 主な機能

### テキスト変換と画面表示

- PDFの本文をテキストに変換してブラウザに表示し、行頭の空白・行中の空白・段落・下線・変換可能な表などを復元します（必要に応じて元のPDF表示へ切替可能）。
- 「標準表示」「拡大表示」「ゆったり表示」や個別調整した「カスタム表示」、ライト／ダークテーマ、高コントラスト表示などに対応しています。

### 読解支援

- 判例ごとに事件情報、判例解説・記事、争点、参照法令、関連判例、裁判官、論点・キーワード、刑事・知財情報などをサイドパネルに表示します。
- 本文中の法令・判例・法律用語は「下線」「文字色」または対象ごとに調整した「カスタム」でスタイル表示できます。

## アクセシビリティ

- [WCAG 2.2 Level AA](https://www.w3.org/TR/WCAG22/) を目標に設計しています。
- [NVDA 2026.3.3jp (2026.3.3.6951)](https://www.nvda.jp/) で動作を確認しました。
- [BIZ UD フォント](https://fonts.google.com/?query=BIZ+UD)を環境によらず使用できるよう同梱しています。

> [裁判所ウェブアクセシビリティ方針](https://www.courts.go.jp/outline/webaccessibility/index.html)（2026年12月27日閲覧）では PDF ファイルが対象外とされている一方で、判決書などの裁判書は PDF ファイルで提供されています。
> 本拡張機能が、こうした大切な情報にアクセスするための一助となることを望んでいます。

| 拡大表示（ダークテーマ） | ゆったり表示（ライトテーマ） |
| --- | --- |
| ![拡大表示とダークテーマ](docs/store/screenshot-03-low-vision.png) | ![ゆったり表示とライトテーマ](docs/store/screenshot-04-reading.png) |

## 制約

- 画像として取り込まれている部分はそのまま画像として表示します（OCR非対応）。
- 結合や罫線が複雑な表や段組みはテキストの並びが崩れることがあります。
- PDF内部に記録された文字情報により、元のPDFの見た目と一部異なる文字が表示される場合があります。
- 技術的な詳細: [docs/SPEC.md#4-既知の制約](docs/SPEC.md#4-既知の制約)

## 開発・ビルド

要件: Node.js 22+、Python 3.13+（`pip install -r requirements.txt`）。仕様・データ生成・ビルド手順の詳細は [docs/SPEC.md](docs/SPEC.md) を参照してください。

- テスト: `npm test`
- リント・整形確認: `npm run lint`（Python は `ruff check scripts tests`）
- 読解支援データ生成: `npm run build:data`
- 配布用 ZIP 生成: `npm run build`

## 出典・ライセンス

| 対象 | 出典・ライセンス |
| --- | --- |
| 本拡張機能（ソースコード） | piccoripico / [MIT ライセンス](LICENSE) |
| [判例の知識グラフ](https://github.com/JurisInformaticsCenter/KGraphNavi/releases/tag/caselaw-data-2026.12)（2026年12月版） | 情報・システム研究機構 データサイエンス共同利用基盤施設 人工知能法学研究センター / [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)（Wikipedia・DBpediaへのリンクは [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)）。閲覧用の索引に加工しています。 |
| [判例解説刊行物目次リスト](https://github.com/piccoripico/hanrei-publications-toc-list/releases/tag/v3.0.0)（v3.0.0） | piccoripico / 原データ: [国立国会図書館](https://www.ndl.go.jp/sitepolicy/terms)（PDL 1.0 準拠）、加工・補完部分: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。閲覧用の索引に加工しています。 |
| [PDF.js](https://mozilla.github.io/pdf.js/)（6.5.438） | [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0) |
| [BIZ UD フォント](https://fonts.google.com/?query=BIZ+UD) | [SIL Open Font License 1.1](https://openfontlicense.org/open-font-license-official-text/) |

## 利用上の注意

- 情報の正確性については、必要に応じて元のPDFや出典をご確認ください。
- PDFをダウンロードした後のテキスト変換や表示はすべて端末内で行い、利用者データの収集や外部送信は行いません（[PRIVACY.md](PRIVACY.md)）。
- 読解支援用の判例データや UD フォント等はすべて同梱しているため、拡張機能の容量が大きくなります（約 140 MB）。閲覧時に外部へ問い合わせず、端末内で処理を完結させるための設計です。
- ビューア本体は日本語専用です。

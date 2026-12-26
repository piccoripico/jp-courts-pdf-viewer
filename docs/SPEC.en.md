# Technical Specification

[日本語](SPEC.md) | English

This document consolidates the architecture, bundled data specification, build and verification workflows, and known limitations of Court PDF Viewer for developers and store reviewers. Exact per-function thresholds and regression contracts are governed by `src/` and `tests/unit/`; third-party licenses and attribution notices are listed in [README.en.md](../README.en.md#attribution-and-licenses).

## 1. Architecture and Processing Pipeline

### 1.1 Module Structure

| Path | Responsibility |
| --- | --- |
| `extension/` | Static assets (`manifest.json`, `_locales/`, `viewer.html`, `viewer.css`, `fonts.css`, `icons/`, `LICENSE`). `manifest.json` is the sole product version authority |
| `src/background.ts` | Registers `declarativeNetRequest` rules for court PDF URLs |
| `src/detail.ts` | Click-only routing for "全文" (full text), "要旨" (summary), and "添付文書" (attachment) links on detail pages (`detail[0-9]+`) |
| `src/viewer.ts` | Viewer UI controller, reading-support loading, preference persistence, Find, and export wiring |
| `src/pdf/` | PDF.js extraction, on-demand rendering, glyph coordinate proofs, underline detection, and ErrorFont detection |
| `src/layout/` | Physical line assembly, yakumono kerning detection, margin-number and footer separation, space/indent/paragraph restoration, and inline/cropped image classification |
| `src/tables/` | Stroke/fill path analysis, physical table proofs, multi-page table grouping, and cell wrap restoration |
| `src/support/` | Bundled index decoding, statute reference matching, exact UTF-16 anchor Find, and 9-category notification grouping |
| `src/export/` | Lazy serialization for HTML, Markdown, TXT, JSON (`court-pdf-viewer/3`), and presentation CSS |

- **Multi-browser support**: Tracked source maintains only the Chromium MV3 `extension/manifest.json`; `scripts/assets/firefox_manifest.py` deterministically derives the Firefox MV3 manifest at build time.

### 1.2 URL Routing and Source Links

- **DNR redirect (`src/background.ts`)**: For all main-frame navigations (plain clicks, right-click "open in new tab", modified clicks, and direct URL entry), Rule 1 redirects full-text PDFs (`https://www.courts.go.jp/assets/hanrei/hanrei-pdf-<id>.pdf`) to `viewer.html?id=<id>`, and Rule 2 redirects IP decision summary PDFs (`https://www.courts.go.jp/assets/hanrei/hanrei-point_pdf-<id>.pdf`) to `viewer.html?id=<id>&kind=point` (with the reading-support side panel enabled). Attachment PDF URLs (`.../attachmentfile/attachmentfile-file-<num>.pdf`) are outside DNR scope.
- **Detail-page click routing (`src/detail.ts`)**: Runs only on trusted plain left-clicks inside the official `dl` "全文" and "要旨" rows of case detail pages (`https://www.courts.go.jp/hanrei/*/detail*/index.html`) with zero pre-click DOM scans and zero `href` mutations. Full-text and summary links are intercepted solely to carry `&detail=<detailN>` (right-clicks and modified clicks still open in the viewer via DNR), whereas attachment links are routed to the viewer with `&attachment=<url>&detail=<detailN>` (right-clicks and modified clicks retain the browser's default PDF viewer).
- **`#source` (`裁判所Web ↗`) resolution order**: (1) validated `?detail=detail[0-9]+` query parameter -> (2) bundled index representative `detail` (`2..8`) -> (3) fallback for unindexed direct PDF opens (`detail8` for summary PDFs, `detail2` for full-text and attachment PDFs).

### 1.3 Extraction, Layout Restoration, and Reading-Support Pipeline

1. **Demand-driven rendering and coordinate proof (`src/pdf/`)**: Extracts text, operator lists, vector paths, and image flags per page, performing 3× rasterization only when a pixel consumer requires it (with a single 9× retry only when dark-rail proof fails). The `#pdf` preview tab renders lazily at 1.45× via `IntersectionObserver`. `positionedGlyphs` is computed at most once per page and shared; `ErrorFont` is flagged only on executed text-drawing operators.
2. **Physical lines and layout restoration (`src/layout/`)**: Separates verified 5-step margin line numbers and printed footers, distinguishing directional fullwidth yakumono kerning from genuine glyph collisions. Detects and exports superscripts/subscripts (`<sup>`/`<sub>`, excluding ruby overlaps) and suppresses synthetic justification spaces when `sourceGlyphs` proves no space glyph exists. The three restoration switches (leading spaces, internal spaces, paragraphs) toggle independently over the same raw extraction without altering source characters. Inline small images preserve sentence continuity with monochrome white-background detection (for dark-mode blending), and block images coexisting with body text are cropped and displayed directly. Full-page scans, image pages outside cropping criteria, and vector-diagram pages with column/reading-order warnings (and no tables/raster images) render directly as page images without disclosure folding.
3. **Physical table proof (`src/tables/`)**: Only closed grids (including Word corner-square and clipped outer-rail grids) with geometrically proved cell ownership are promoted to inline body tables (no visual `<caption>`, accessible `aria-label` retained), supporting single-line inline images inside cells and horizontal joining of vertical 1-character label cells when paragraph restoration is ON (e.g. IP summary header tables). On pages with unpromoted reference tables or unresolved ruled grids, a collapsed `<details class="page-table-disclosure">` (`表の物理構造（参考）`) is appended at the page boundary containing reference tables and/or a 1.45× lazy-rendered original page canvas.
4. **Nine notification categories (`src/support/messages.ts`)**: Extraction and layout diagnostics are grouped into 9 categories (`画像`, `文字抽出なし`, `文字`, `空白・字下げ`, `改行`, `読み順`, `線引き`, `表・罫線`, `その他の描画・配置`) and never block viewing or exporting.
5. **Reading support, Find, and lazy export**: Fetches the main case shard, case nickname/related links, statute links, and commentary TOC in parallel and renders 9 categories (using `hanrei_id` consistently). `{ property, text }` anchors bind to exact UTF-16 source offsets highlighted via `CSS.highlights`. Exports serialize only the requested format on demand.
6. **Settings persistence, confirmation, and reset (`src/viewer.ts`)**: Display, highlight, and restoration settings persist in browser `localStorage` (key `settings`). Switching either the display or style preset from `custom` to a named preset prompts via `window.confirm` before overwriting custom values. The settings panel places a "設定のリセット" (Reset Settings) section after "原文復元" with a right-aligned "初期設定に戻す" danger button (`#reset-settings`, styled with `--error` / `--error-bg`); clicking it prompts via `window.confirm`, resets all settings to `settingsFrom({})`, persists them, and displays a completion notice in `#operation-status` on success.

### 1.4 Invariants and Out of Scope

- **Local-only and immutable dependencies**: Zero external telemetry or runtime font downloads; uses unmodified official PDF.js `6.5.438` (`useWorkerFetch: false`) and hash-verified bundled BIZ UD fonts.
- **No speculative inference**: Excludes OCR transcription, heuristic completion of unproved tables, and speculative statute resolution beyond explicit provisions.

## 2. Bundled Reading-Support Data Specification

### 2.1 Pinned Upstream Inputs (`data/inputs.json`)

All 7 upstream files are hash-pinned in `data/inputs.json` (`name`, `bytes`, `sha256`, `url`). Place them under versioned directories `local/v<version>/` (gitignored) before building: place all 7 files in `local/v0.1.0/` initially, and for later versions place only added or updated files in the corresponding version folder. `scripts/raw_inputs.py` resolves each file from the newest folder at or below the current product version and halts on pin mismatch.

| Category | Files | Upstream Source |
| --- | --- | --- |
| Case Law Knowledge Graph (Dec 2026) | `hanrei_public.ttl.gz`, `ontology.ttl`, `caseinfo.ttl.gz`, `dbpedia.ttl.gz` | `https://github.com/JurisInformaticsCenter/KGraphNavi/releases/tag/caselaw-data-2026.12` |
| Case Commentary TOC List (v3.0.0) | `hanrei-publications-toc-list.json.gz` | `https://github.com/piccoripico/hanrei-publications-toc-list/releases/tag/v3.0.0` |
| Runtime dependency | `pdfjs-6.5.438-dist.zip` | `https://github.com/mozilla/pdf.js/releases/tag/v6.5.438` |
| Runtime dependency | `BIZ_UDGothic,BIZ_UDMincho,BIZ_UDPGothic,BIZ_UDPMincho.zip` | `https://fonts.google.com/?query=BIZ+UD` |

### 2.2 Generation Pipeline and Datasets (`extension/data/`)

1. **RDF projection (`scripts/data/project_rdf.py`)**: Normalizes non-PN Unicode local names on known prefixes in UTF-8 Turtle (`.ttl` / `.ttl.gz`) to explicit `<IRI>` form, parses strictly with `pyoxigraph`, and emits sorted, deduplicated 4-column TSV (`subject\tpredicate\tobject\ttype`).
2. **Correction ledger (`data/corrections/laws.json`)**: Pins `raw_sha256` to the active `hanrei_public.ttl.gz` and applies audited triple corrections (currently empty: `[]`).
3. **Index generation (`scripts/build_data.py`)**: Runs `expand_support.py`, `link_support.py`, `assemble_support.py`, and `build_commentaries.py`, copies `data/notices/`, runs full-dataset verifiers, and atomically replaces `extension/data/`.

| Directory / Files | Contents and Key Constraints |
| --- | --- |
| `00.json.gz`–`99.json.gz`, `index-summary.json`, `NOTICE.txt` | Main case index (67,825 cases, 100 shards by last 2 digits). Stores `source`, representative `detail` (`2..8`), `groups`, and `{ property, text }` anchors; omits constant `similarityMethod` and internal administrative fields |
| `names/cases.json`, `names/laws.json.gz`, `names/NOTICE.txt` | Wikipedia / DBpedia link index (strict 1:1 case-number join; 1,149 laws). No article text or `rdfs:comment` is bundled |
| `commentaries/cases.json.gz`, `commentaries/NOTICE.txt` | Case commentary TOC index (6,983 rows / 3,978 cases matching main index PDF URLs). Allows only `https://ndlsearch.ndl.go.jp/books/...` URLs; excludes JFTC fields, publisher URLs, and duplicate `toc_heading` on `調査官解説` |

### 2.3 Data Update Procedure

1. Place only added or updated upstream files into the new `local/v<version>/` folder and update `data/inputs.json`, `data/corrections/laws.json` (`raw_sha256`), `data/notices/*/NOTICE.txt`, and `extension/viewer.html` (`#about-rights` version labels/links).
2. Run `npm run build:data` and confirm all data verifiers pass.
3. Run `npm test` and `npm run build`, then verify the built extension in a browser.

## 3. Build, Packaging, and Verification Guide

### 3.1 Version Authority and Outputs

`extension/manifest.json` `"version"` is the sole product version authority (`package.json` must not declare `version`). `npm run build` refuses to overwrite an existing `dist/v<version>/` directory and writes only the following 3 files:

| Output Path | Purpose |
| --- | --- |
| `dist/v<version>/cpv-v<version>-chromium.zip` | Chrome Web Store / Edge Add-ons submission ZIP (`manifest.json` at ZIP root) |
| `dist/v<version>/cpv-v<version>-firefox.zip` | Firefox Add-ons (AMO) submission ZIP (`manifest.json` at ZIP root) |
| `dist/v<version>/manifest.json` | Source commit, tracked source inventory, per-target payload inventories, and ZIP hashes |

### 3.2 Build Workflow and Firefox Derivation

Runs natively on Windows PowerShell, Linux, and macOS (requirements: Node.js 22+, Python 3.13+, `pip install -r requirements.txt`).

1. **Stage A (data)**: Run `npm run build:data` (`python scripts/build_data.py`) to build and verify `extension/data/`.
2. **Stage B (extension)**: On a clean Git working tree, run `npm run build` (`python scripts/build.py`). In a temporary staging directory, it extracts PDF.js (verified against `data/vendor.sha256`), runs `npm test` and index checks, losslessly converts BIZ UD fonts to WOFF2 (verified against `data/font-assets.json`), and deterministically builds and verifies both Chromium and Firefox submission ZIPs.

- **Firefox manifest derivation (`scripts/assets/firefox_manifest.py`)**: Removes `minimum_chrome_version`, converts `background` to `{ "scripts": ["js/background.js"], "type": "module" }`, and adds `browser_specific_settings.gecko` (`id: "jp-courts-pdf-viewer@piccoripico.github.io"`, `strict_min_version: "140.0"`, `data_collection_permissions: { "required": ["none"] }`).
- **ZIP determinism**: Entries are sorted lexicographically by relative POSIX path with fixed timestamp `(1980, 1, 1, 0, 0, 0)`, `create_system = 3`, permissions `0o100644`, and `ZIP_DEFLATED` (level 6). Tracked source (`src/`, `scripts/`, `tests/`, `docs/`, `local/`, `data/corrections/`) is never included in distribution ZIPs.

### 3.3 Verification Suite

| Layer | Command | Scope |
| --- | --- | --- |
| Unit & contract tests | `npm test` | TypeScript compilation and `tests/unit/**/*.test.mjs` (extraction, restoration, tables, support, UI/WCAG, packaging hygiene, Firefox transform) |
| Python unit tests | `python -m unittest tests/unit/packaging/test_project_rdf.py tests/verify/verify_expanded_contract.py tests/verify/verify_index_format.py tests/verify/verify_law_build.py` | RDF projection, data expansion contract, deterministic gzip/ZIP, Firefox manifest transform |
| Boundary controls | `python tests/verify/test_source_inventory.py` | Isolation between committed source and generated staging payload |
| Full-dataset verifiers | Executed automatically by `npm run build:data` | `verify_index.mjs`, `verify_support_projection.mjs`, `verify_nicknames.py`, `verify_law_links.py`, `verify_commentaries.py`, `verify_law_source.py` |
| Distribution audit | `python tests/verify/verify_local_extension.py dist/v<version>` | Complete file, hash, and manifest verification of both Chromium and Firefox ZIPs |
| Version tamper controls | `python tests/verify/verify_release_version.py dist/v<version>` | Rejection checks for mismatched versions and archive names (1 positive / 9 negative) |
| Source inventory audit | `python tests/verify/verify_source_inventory.py --source . --commit <sha> --manifest dist/v<version>/manifest.json` | Exact match between clean Git commit and distribution manifest |
| Lint & format check | `npm run lint` (Biome) / `ruff check scripts tests` & `ruff format --check scripts tests` | Static analysis and formatting consistency across `src/`, `scripts/`, and `tests/` (Markdown excluded) |
| CI workflow | `.github/workflows/ci.yml` (GitHub Actions) | Automatically runs Biome, Ruff, `npm test`, and Python unit/boundary tests on push and PR |

For real-browser verification, extract `cpv-v<version>-chromium.zip` to a temporary folder to load unpacked in Chrome / Edge, and select `cpv-v<version>-firefox.zip` directly via "Load Temporary Add-on" in Firefox (`about:debugging`).

## 4. Known Limitations

### 4.1 General Limitations

- **Authoritative original**: All page numbers are 1-based physical PDF page numbers, and the original judicial decision PDF on `https://www.courts.go.jp/` always remains authoritative.
- **`#source` fallback on unindexed direct PDF opens**: When opening an unindexed PDF directly by URL or via right-click DNR redirect, `#source` falls back to `detail8` for summary PDFs and `detail2` for full-text/attachment PDFs (`https://www.courts.go.jp/hanrei/<id>/<detailN>/index.html`); plain left-clicks from detail pages and all 67,825 indexed cases preserve or resolve their exact `detailN`.
- **OCR-embedded table example**: Attachment 1 of `https://www.courts.go.jp/hanrei/97248/detail4/index.html` contains an OCR-embedded table where exact structural reconstruction is inherently difficult and is accepted as-is.

### 4.2 Individual Known Constraints

| PDF / Location | Limitation | Current Treatment |
| --- | --- | --- |
| 88206 p2 | Parenthesized judicial signature wrap without proved literal boundary space | Preserves physical break without inventing spacing |
| 88443 p25/p57 | Some table-cell wraps exceed 2em right-edge deficit | Preserves cell ownership and physical evidence |
| 205663 | Vector chart semantics and connections are out of scope | Displayed directly as a page image; raw text and warnings preserved |
| 91082 p9/p10 | Horizontal scale difference between composite cropped figure and labels (`図１`–`図４`) | Displays composite cropped image directly after caption lines |
| 93500 p14 | French ligature and inter-word space-width variance | Conservatively preserves extracted text and the `空白・字下げ` warning |
| 53000 | Known IVS loss in official PDF.js (non-embedded font is normal) | Accepted PDF.js behavior; false font-error warning suppressed |
| 93104 p1/p2 | Small inline non-text marks | Displayed as dark-mode-blended inline image (`［画像］`) |
| 96871 p19/p25 | L-shaped header cell (p19) and 0.01pt fill-rail gap (p25) | Retained as conservative reference preview (`tablePreview`) |
| 97290 p22 | Stair-step non-rectangular outer contour and light borders | Retained as conservative reference preview (`tablePreview`) |
| 5720 | Unrecognized table/list | Preserves original text layout without heuristics |
| 93177 / 93704 | Multiple literal matches in Find | Preserves all literal matches without case-specific filters |
| 90053 p211 | Genuine `dx = 0` halfwidth `(` + `【` overlap (`0.5em`) | Retains `読み順` warning as genuine non-monotonic overlap |

### 4.3 Verified Known-Constraint Ledger (17 Items)

Verified extraction differences in official PDF.js 6.5.438 (9 IVS losses and 4 undefined `0x0A` glyphs) and complex table geometry (4 pages).

| ID | Case / Page | Original Position | Known Difference |
| --- | --- | --- | --- |
| IVS-01 | [54227 p65](https://www.courts.go.jp/assets/hanrei/hanrei-pdf-54227.pdf) | Op 59 / operand 0 / byte 44 | Loss of U+E0100 for 蝕 (U+8755) |
| IVS-02 | [54227 p72](https://www.courts.go.jp/assets/hanrei/hanrei-pdf-54227.pdf) | Op 47 / operand 0 / byte 8 | Loss of U+E0100 for 捗 (U+6357) |
| IVS-03 | [54227 p77](https://www.courts.go.jp/assets/hanrei/hanrei-pdf-54227.pdf) | Op 7 / operand 0 / byte 40 | Loss of U+E0100 for 梗 (U+6897) |
| IVS-04 | [54227 p84](https://www.courts.go.jp/assets/hanrei/hanrei-pdf-54227.pdf) | Op 83 / operand 0 / byte 34 | Loss of U+E0100 for 僅 (U+50C5) |
| IVS-05 | [53000 p4](https://www.courts.go.jp/assets/hanrei/hanrei-pdf-53000.pdf) | Op 71 / operand 0 / byte 68 | Loss of U+E0100 for 兎 (U+514E) |
| IVS-06 | [53000 p8](https://www.courts.go.jp/assets/hanrei/hanrei-pdf-53000.pdf) | Op 23 / operand 0 / byte 38 | Loss of U+E0100 for 梗 (U+6897) |
| IVS-07 | [53000 p10](https://www.courts.go.jp/assets/hanrei/hanrei-pdf-53000.pdf) | Op 51 / operand 0 / byte 66 | Loss of U+E0100 for 汲 (U+6C72) |
| IVS-08 | [63036 p1](https://www.courts.go.jp/assets/hanrei/hanrei-pdf-63036.pdf) | Op 23 / operand 0 / byte 48 | Loss of U+E0100 for 茨 (U+8328) |
| IVS-09 | [63036 p1](https://www.courts.go.jp/assets/hanrei/hanrei-pdf-63036.pdf) | Op 23 / operand 0 / byte 58 | Loss of U+E0100 for 釜 (U+91DC) |
| 0A-01 | [54227 p9](https://www.courts.go.jp/assets/hanrei/hanrei-pdf-54227.pdf) | Op 79 / operand 0 / byte 0 | Undefined 0A, coordinates [519.87, 421.6] pt, undetermined character mapping |
| 0A-02 | [54227 p26](https://www.courts.go.jp/assets/hanrei/hanrei-pdf-54227.pdf) | Op 13 / operand 0 / byte 0 | Undefined 0A, coordinates [315.87, 733.41] pt, undetermined character mapping |
| 0A-03 | [54227 p28](https://www.courts.go.jp/assets/hanrei/hanrei-pdf-54227.pdf) | Op 31 / operand 0 / byte 0 | Undefined 0A, coordinates [255.87, 648.37] pt, undetermined character mapping |
| 0A-04 | [63036 p4](https://www.courts.go.jp/assets/hanrei/hanrei-pdf-63036.pdf) | Op 37 / operand 0 / byte 0 | Undefined 0A, coordinates [339.87, 620.02] pt, undetermined character mapping |

| ID | Case / Page | Unrestored Cell Ownership / Constraint |
| --- | --- | --- |
| TABLE-01 | [96871 p19](https://www.courts.go.jp/assets/hanrei/hanrei-pdf-96871.pdf) | 19 pairs (L-shaped merged header) |
| TABLE-02 | [96871 p25](https://www.courts.go.jp/assets/hanrei/hanrei-pdf-96871.pdf) | 1 pair (0.01pt fill gap) |
| TABLE-03 | [97290 p22](https://www.courts.go.jp/assets/hanrei/hanrei-pdf-97290.pdf) | 62 pairs (non-rectangular outer frame and light borders) |
| TABLE-04 | [97290 p27](https://www.courts.go.jp/assets/hanrei/hanrei-pdf-97290.pdf) | 36 pairs (subject of unified coordinate and table-structure proof) |

# Court PDF Viewer

[日本語](README.md) | English

A viewer that supports browsing and reading PDFs published on the [Courts in Japan "Case Search"](https://www.courts.go.jp/hanrei/search1/index.html) website. It provides PDF text conversion, display adjustments, and case-related information display.

<p>
  <a href="https://chromewebstore.google.com/detail/mkimbchadebfmodilldoinchhipljnai"><img src="docs/store/badge-chrome.png" alt="Available in the Chrome Web Store (Chrome / Edge)" height="58"></a>
  <!-- Add side-by-side after Firefox publication:
  <a href="FIREFOX_AMO_URL"><img src="docs/store/badge-firefox.png" alt="Get the Add-on for Firefox" height="58"></a>
  -->
</p>

Microsoft Edge users can also install from the Chrome Web Store. Firefox Add-ons is currently under review.

Click a "全文" (full text), "要旨" (summary), or "添付文書" (attachment) link on the Case Search website to open it in this viewer.

| Light Theme / Reading Support Panel | Dark Theme / Settings Panel |
| --- | --- |
| ![Light theme and reading support panel](docs/store/screenshot-01-main.png) | ![Dark theme and settings panel](docs/store/screenshot-02-dark-settings.png) |

## Features

### Text Conversion and Display

- Converts PDF body text for display in your browser and restores leading spaces, internal spaces, paragraphs, underlines, and convertible tables (you can switch back to the original PDF view whenever needed).
- Supports Normal, Low-Vision, Reading, and individually adjusted Custom displays, as well as Light/Dark themes and High-Contrast mode.

### Reading Support

- Displays related information per case in the side panel, including case details, case commentaries and articles, issues, cited statutes, related cases, judges, topics and keywords, and criminal/IP details.
- Styles cited statutes, cases, and legal terms in the body text with underline, text color, or per-target Custom styles.

## Accessibility

- Designed with [WCAG 2.2 Level AA](https://www.w3.org/TR/WCAG22/) as the target.
- Verified with [NVDA 2026.3.3jp (2026.3.3.6951)](https://www.nvda.jp/).
- Bundles [BIZ UD fonts](https://fonts.google.com/?query=BIZ+UD) so they are available regardless of your environment.

> While the [Courts in Japan Web Accessibility Policy](https://www.courts.go.jp/outline/webaccessibility/index.html) (accessed December 27, 2026) excludes PDF files from its scope, judicial decisions are provided as PDF files.
> I hope this extension can be of even a small help in accessing these important public records.

| Low-Vision Preset (Dark Theme) | Reading Preset (Light Theme) |
| --- | --- |
| ![Low-vision preset in dark theme](docs/store/screenshot-03-low-vision.png) | ![Reading preset in light theme](docs/store/screenshot-04-reading.png) |

## Limitations

- Content embedded as images inside PDFs is displayed directly as images rather than converted to text (no OCR).
- Tables with complex spans or borders and multi-column layouts may have disrupted text order.
- Depending on character information recorded inside the PDF, some displayed characters may differ from the visual appearance of the original PDF.
- Technical details: [docs/SPEC.en.md#4-known-limitations](docs/SPEC.en.md#4-known-limitations)

## Development and Build

Requirements: Node.js 22+ and Python 3.13+ (`pip install -r requirements.txt`). See [docs/SPEC.en.md](docs/SPEC.en.md) for architecture, data generation, and build instructions.

- Tests: `npm test`
- Lint & format check: `npm run lint` (`ruff check scripts tests` for Python)
- Reading-support data: `npm run build:data`
- Distribution ZIPs: `npm run build`

## Attribution and Licenses

| Component | Source and License |
| --- | --- |
| This extension (source code) | piccoripico / [MIT License](LICENSE) |
| [Case Law Knowledge Graph](https://github.com/JurisInformaticsCenter/KGraphNavi/releases/tag/caselaw-data-2026.12) (Dec 2026) | Center of Juris-Informatics, Joint Support-Center for Data Science Research, ROIS / [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (Wikipedia and DBpedia links under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)). Processed into viewing indexes. |
| [Case Commentary TOC List](https://github.com/piccoripico/hanrei-publications-toc-list/releases/tag/v3.0.0) (v3.0.0) | piccoripico / Original data: [National Diet Library](https://www.ndl.go.jp/sitepolicy/terms) (PDL 1.0 compliant); processing and supplementation: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Processed into a viewing index. |
| [PDF.js](https://mozilla.github.io/pdf.js/) (6.5.438) | [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0) |
| [BIZ UD fonts](https://fonts.google.com/?query=BIZ+UD) | [SIL Open Font License 1.1](https://openfontlicense.org/open-font-license-official-text/) |

## Notes on Use

- Please verify accuracy against the original PDF and cited sources as needed.
- After downloading a PDF, all text conversion and rendering run entirely on your device. No user data is collected or transmitted externally ([PRIVACY.md](PRIVACY.md#english)).
- Because the case-law reading-support data, UD fonts, and runtime assets are all bundled inside the extension, the package size is large (approx. 140 MB). This design allows the extension to complete all processing on your device without querying external servers while reading.
- The viewer interface is in Japanese only.

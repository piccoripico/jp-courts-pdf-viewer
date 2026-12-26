r"""Generate Chrome Web Store, Edge Add-ons, Firefox AMO, and README image assets via Playwright.

Requires `playwright` and `pillow` installed in the local dev virtualenv (not in requirements.txt):
  .venv\Scripts\python.exe -m pip install playwright pillow
  .venv\Scripts\playwright.exe install chromium

Tracked image outputs (under docs/store/, referenced directly by README and store submissions):
  - screenshot-01-main.png            (1280x800, 24-bit RGB PNG, light + 事件情報)
  - screenshot-02-dark-settings.png   (1280x800, 24-bit RGB PNG, dark + settings)
  - screenshot-03-low-vision.png      (1280x800, 24-bit RGB PNG, dark + low-vision, side panel closed)
  - screenshot-04-reading.png         (1280x800, 24-bit RGB PNG, light + reading, side panel closed)
  - screenshot-05-pdf-preview.png     (1280x800, 24-bit RGB PNG, original PDF preview)
  - icon-128.png                      (128x128, RGBA PNG)
  - icon-300.png                      (300x300, RGBA PNG for Edge Add-ons)
  - promo-small-440x280.png           (440x280, 24-bit RGB PNG)
  - promo-marquee-1400x560.png        (1400x560, 24-bit RGB PNG)

Untracked AMO submission source archive (under dist/amo/):
  - cpv-v<version>-source.zip         (clean tracked Git source archive via `git archive HEAD`)
"""

from __future__ import annotations

import argparse
import base64
import io
import subprocess
import sys
import tempfile
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from scripts.raw_inputs import product_version as _read_product_version


def product_version() -> str:
    return _read_product_version(ROOT)


def ensure_rgb_png(png_bytes: bytes, expected_size: tuple[int, int], out_path: Path) -> None:
    from PIL import Image

    with Image.open(io.BytesIO(png_bytes)) as img:
        if img.size != expected_size:
            raise ValueError(f'{out_path.name}: expected {expected_size}, got {img.size}')
        rgb = Image.new('RGB', img.size, (255, 255, 255))
        if img.mode in ('RGBA', 'LA'):
            rgb.paste(img, mask=img.getchannel('A'))
        else:
            rgb.paste(img.convert('RGB'))
        rgb.save(out_path, format='PNG', optimize=True)


def ensure_rgba_png(png_bytes: bytes, expected_size: tuple[int, int], out_path: Path) -> None:
    from PIL import Image

    with Image.open(io.BytesIO(png_bytes)) as img:
        if img.size != expected_size:
            raise ValueError(f'{out_path.name}: expected {expected_size}, got {img.size}')
        img.convert('RGBA').save(out_path, format='PNG', optimize=True)


def data_uri(path: Path, mime: str) -> str:
    return f'data:{mime};base64,' + base64.b64encode(path.read_bytes()).decode('ascii')


def font_face_css(ext_dir: Path) -> str:
    rules = []
    for weight, fname in (
        (400, 'BIZUDGothic-Regular.woff2'),
        (700, 'BIZUDGothic-Bold.woff2'),
        (400, 'BIZUDPGothic-Regular.woff2'),
        (700, 'BIZUDPGothic-Bold.woff2'),
    ):
        fpath = ext_dir / 'fonts' / fname
        if fpath.is_file():
            family = 'BIZ UDPGothic' if 'UDP' in fname else 'BIZ UDGothic'
            rules.append(
                f"@font-face {{ font-family: '{family}'; font-weight: {weight}; "
                f"src: url('{data_uri(fpath, 'font/woff2')}') format('woff2'); }}"
            )
    return '\n'.join(rules)


def render_svg_icon(page, svg_text: str, size: int, out_path: Path) -> None:
    page.set_viewport_size({'width': size, 'height': size})
    html = (
        '<!doctype html><html><head><meta charset="utf-8"><style>'
        'html,body{margin:0;padding:0;width:100%;height:100%;background:transparent;overflow:hidden;}'
        f'svg{{display:block;width:{size}px;height:{size}px;}}'
        f'</style></head><body>{svg_text}</body></html>'
    )
    page.set_content(html, wait_until='load')
    png = page.screenshot(type='png', omit_background=True)
    ensure_rgba_png(png, (size, size), out_path)


def render_small_promo(page, svg_text: str, fonts_css: str, out_path: Path) -> None:
    page.set_viewport_size({'width': 440, 'height': 280})
    html = f"""<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><style>
{fonts_css}
* {{ box-sizing: border-box; }}
html, body {{
  margin: 0; padding: 0; width: 440px; height: 280px; overflow: hidden;
  font-family: 'BIZ UDPGothic', 'Yu Gothic UI', sans-serif;
  background: linear-gradient(135deg, #0d2b45 0%, #103554 55%, #184e68 100%);
  color: #f7fbfc;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  text-align: center;
}}
.accent {{
  position: absolute; top: 0; left: 0; right: 0; height: 5px;
  background: linear-gradient(90deg, #26b9ba, #a8e3e1, #4c9eb9);
}}
.logo svg {{ width: 88px; height: 88px; display: block; filter: drop-shadow(0 6px 16px rgba(0,0,0,0.35)); }}
h1 {{ margin: 18px 0 10px; font-size: 26px; font-weight: 700; letter-spacing: 0.02em; }}
p {{ margin: 0; font-size: 15px; color: #d7eef0; letter-spacing: 0.04em; line-height: 1.5; }}
</style></head><body>
<div class="accent"></div>
<div class="logo">{svg_text}</div>
<h1>裁判所PDF Viewer</h1>
<p>テキスト表示・読解支援</p>
</body></html>"""
    page.set_content(html, wait_until='load')
    page.evaluate('() => document.fonts.ready')
    ensure_rgb_png(page.screenshot(type='png'), (440, 280), out_path)


def render_marquee_promo(page, svg_text: str, fonts_css: str, main_shot: Path, out_path: Path) -> None:
    page.set_viewport_size({'width': 1400, 'height': 560})
    shot_uri = data_uri(main_shot, 'image/png')
    html = f"""<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><style>
{fonts_css}
* {{ box-sizing: border-box; }}
html, body {{
  margin: 0; padding: 0; width: 1400px; height: 560px; overflow: hidden;
  font-family: 'BIZ UDPGothic', 'Yu Gothic UI', sans-serif;
  background: linear-gradient(130deg, #0b243b 0%, #103554 52%, #19536e 100%);
  color: #f7fbfc;
  display: flex; align-items: center; justify-content: space-between;
  padding: 25px 28px 25px 52px;
  gap: 36px;
}}
.accent {{
  position: absolute; top: 0; left: 0; right: 0; height: 5px;
  background: linear-gradient(90deg, #26b9ba, #a8e3e1, #4c9eb9);
}}
.left {{
  flex: 1 1 460px; min-width: 0;
  display: flex; flex-direction: column; align-items: flex-start; justify-content: center;
}}
.logo svg {{ width: 88px; height: 88px; display: block; margin-bottom: 22px; filter: drop-shadow(0 6px 16px rgba(0,0,0,0.35)); }}
h1 {{ margin: 0 0 12px; font-size: 38px; font-weight: 700; letter-spacing: 0.02em; line-height: 1.2; white-space: nowrap; }}
.sub {{ margin: 0; font-size: 20px; color: #d8f0f2; letter-spacing: 0.05em; line-height: 1.5; }}
.right {{
  flex: 0 0 816px;
  background: #ffffff;
  border-radius: 10px;
  overflow: hidden;
  box-shadow: 0 20px 44px rgba(0, 0, 0, 0.42);
  border: 1px solid rgba(255, 255, 255, 0.22);
}}
.right img {{ display: block; width: 816px; height: 510px; }}
</style></head><body>
<div class="accent"></div>
<div class="left">
  <div class="logo">{svg_text}</div>
  <h1>裁判所PDF Viewer</h1>
  <p class="sub">テキスト表示・読解支援</p>
</div>
<div class="right"><img src="{shot_uri}" alt=""></div>
</body></html>"""
    page.set_content(html, wait_until='load')
    page.evaluate('() => document.fonts.ready')
    ensure_rgb_png(page.screenshot(type='png'), (1400, 560), out_path)


def build_amo_source_archive(out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        ['git', '-C', str(ROOT), 'archive', '--format=zip', f'--output={out_path}', 'HEAD'],
        check=True,
    )


def capture_extension_screenshots(
    ext_dir: Path,
    out_dir: Path,
    case_id: str,
    local_pdf: Path | None,
) -> dict[str, Path]:
    from playwright.sync_api import sync_playwright

    shots: dict[str, Path] = {}
    with tempfile.TemporaryDirectory(prefix='cpv-pw-profile-') as profile_dir, sync_playwright() as p:
        context = p.chromium.launch_persistent_context(
            profile_dir,
            channel='chromium',
            headless=True,
            viewport={'width': 1280, 'height': 800},
            locale='ja-JP',
            args=[
                f'--disable-extensions-except={ext_dir}',
                f'--load-extension={ext_dir}',
            ],
        )
        try:
            if local_pdf is not None:
                pdf_bytes = local_pdf.read_bytes()
                context.route(
                    f'https://www.courts.go.jp/assets/hanrei/hanrei-pdf-{case_id}.pdf',
                    lambda route: route.fulfill(status=200, content_type='application/pdf', body=pdf_bytes),
                )

            workers = context.service_workers
            sw = workers[0] if workers else context.wait_for_event('serviceworker', timeout=15000)
            ext_id = sw.url.split('/')[2]

            page = context.pages[0] if context.pages else context.new_page()
            page.set_viewport_size({'width': 1280, 'height': 800})
            page.goto(f'chrome-extension://{ext_id}/viewer.html?id={case_id}', wait_until='domcontentloaded')

            # Wait for PDF parsing and export controls to become ready
            page.wait_for_selector(
                '#save-menu button[data-save="html"]:not([disabled])', state='attached', timeout=60000
            )
            page.evaluate('() => document.fonts.ready')
            page.wait_for_timeout(400)

            # Ensure side panel (読解支援) is open with 事件情報 (1st category) expanded
            if page.locator('#support').get_attribute('aria-expanded') != 'true':
                page.click('#support')
            page.wait_for_function(
                "() => { const el = document.querySelector('#support-content'); return el && el.children.length > 0; }",
                timeout=20000,
            )
            page.evaluate("""() => {
                const details = Array.from(document.querySelectorAll('#support-content > details'));
                details.forEach((d, idx) => { d.open = idx === 0; });
            }""")
            page.wait_for_timeout(300)

            # 1. Main view (light theme + 事件情報 in reading-support side panel)
            s1 = out_dir / 'screenshot-01-main.png'
            ensure_rgb_png(page.screenshot(type='png'), (1280, 800), s1)
            shots['main'] = s1
            print('CAPTURE', s1.name, flush=True)

            # 2. Dark theme + settings panel
            page.click('#settings')
            page.select_option('#theme', 'dark')
            page.wait_for_timeout(300)
            s2 = out_dir / 'screenshot-02-dark-settings.png'
            ensure_rgb_png(page.screenshot(type='png'), (1280, 800), s2)
            shots['dark'] = s2
            print('CAPTURE', s2.name, flush=True)

            def scroll_to_body() -> None:
                page.evaluate(r"""() => {
                    const pane = document.querySelector('#document-pane');
                    const nodes = Array.from(document.querySelectorAll('#text h2, #text h3, #text p'));
                    const heading = nodes.find(
                        (el) => el.tagName !== 'P' && /^理[\s\u3000]*由$/.test((el.textContent || '').trim()),
                    );
                    const target =
                        heading ||
                        nodes.find((el) => el.tagName === 'P' && (el.textContent || '').trim().length >= 40) ||
                        nodes[0];
                    if (target) {
                        target.scrollIntoView({ block: 'start', behavior: 'instant' });
                        if (pane && pane.scrollTop > 20) pane.scrollTop = Math.max(0, pane.scrollTop - 20);
                    }
                }""")
                page.wait_for_timeout(250)

            # 3. Dark theme + low-vision preset (拡大表示, side panel closed, scrolled to body)
            if page.locator('#settings').get_attribute('aria-expanded') == 'true':
                page.click('#settings')
            page.select_option('#quick-reading-mode', 'low-vision')
            page.wait_for_timeout(250)
            scroll_to_body()
            s3 = out_dir / 'screenshot-03-low-vision.png'
            ensure_rgb_png(page.screenshot(type='png'), (1280, 800), s3)
            shots['low_vision'] = s3
            print('CAPTURE', s3.name, flush=True)

            # 4. Light theme + reading preset (ゆったり表示, side panel closed, scrolled to body)
            page.click('#settings')
            page.select_option('#theme', 'light')
            page.click('#settings')
            page.select_option('#quick-reading-mode', 'reading')
            page.wait_for_timeout(250)
            scroll_to_body()
            s4 = out_dir / 'screenshot-04-reading.png'
            ensure_rgb_png(page.screenshot(type='png'), (1280, 800), s4)
            shots['reading'] = s4
            print('CAPTURE', s4.name, flush=True)

            # 5. PDF preview tab
            page.select_option('#quick-reading-mode', 'normal')
            page.click('button[data-view="pdf"]')
            page.wait_for_function(
                """() => {
                    const c = document.querySelector('#pdf canvas.pdf-page-canvas');
                    return c && c.width > 100 && c.height > 100;
                }""",
                timeout=30000,
            )
            page.evaluate("""() => {
                const pane = document.querySelector('#document-pane');
                if (pane) pane.scrollTop = 0;
                window.scrollTo(0, 0);
            }""")
            page.wait_for_timeout(500)
            s5 = out_dir / 'screenshot-05-pdf-preview.png'
            ensure_rgb_png(page.screenshot(type='png'), (1280, 800), s5)
            shots['pdf'] = s5
            print('CAPTURE', s5.name, flush=True)

            # Render icons & promotional tiles using a clean page
            svg_text = (ROOT / 'extension/icons/logo.svg').read_text(encoding='utf-8')
            fonts_css = font_face_css(ext_dir)
            asset_page = context.new_page()
            render_svg_icon(asset_page, svg_text, 128, out_dir / 'icon-128.png')
            render_svg_icon(asset_page, svg_text, 300, out_dir / 'icon-300.png')
            render_small_promo(asset_page, svg_text, fonts_css, out_dir / 'promo-small-440x280.png')
            render_marquee_promo(asset_page, svg_text, fonts_css, s1, out_dir / 'promo-marquee-1400x560.png')
            print('RENDERED icons (128, 300) and promo tiles (440x280, 1400x560)', flush=True)
        finally:
            context.close()
    return shots


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--case-id', default='63036', help='Public court case ID to capture (default: 63036)')
    parser.add_argument('--pdf', type=Path, default=None, help='Optional local PDF path to serve offline')
    parser.add_argument(
        '--skip-source-zip',
        action='store_true',
        help='Only regenerate docs/store/ images without writing dist/amo/cpv-v<version>-source.zip',
    )
    args = parser.parse_args()

    version = product_version()
    chromium_zip = ROOT / 'dist' / f'v{version}' / f'cpv-v{version}-chromium.zip'
    if not chromium_zip.is_file():
        raise SystemExit(f'Missing built Chromium ZIP: {chromium_zip}. Run `npm run build` first.')

    out_dir = ROOT / 'docs/store'
    out_dir.mkdir(parents=True, exist_ok=True)
    for stale in out_dir.glob('screenshot-*.png'):
        stale.unlink()

    with tempfile.TemporaryDirectory(prefix='cpv-ext-unpacked-') as tmp_dir:
        ext_dir = Path(tmp_dir)
        with ZipFile(chromium_zip) as z:
            z.extractall(ext_dir)
        capture_extension_screenshots(ext_dir, out_dir, args.case_id, args.pdf)

    if not args.skip_source_zip:
        amo_zip = ROOT / 'dist/amo' / f'cpv-v{version}-source.zip'
        build_amo_source_archive(amo_zip)
        print('PACKED AMO source archive:', amo_zip, flush=True)

    print('PASS store assets:', out_dir, flush=True)


if __name__ == '__main__':
    main()

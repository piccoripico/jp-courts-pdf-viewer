import { fonts, settingsFrom, type Settings } from '../support/support.js';
/** One validated body presentation contract for the viewer and standalone HTML. */
export function bodyPresentation(input: Settings) {
  if (!Object.hasOwn(fonts, input.fontFamily)) throw new Error('Invalid font selection');
  const s = settingsFrom(input);
  return {
    theme: s.theme,
    contrast: s.highContrast ? 'high' : 'normal',
    properties: {
      '--body-font': fonts[s.fontFamily],
      '--body-size': `${s.fontSize}px`,
      '--body-line': String(s.lineHeight),
      '--body-letter': `${s.letterSpacing}em`,
      '--body-paragraph': `${s.paragraphSpacing}em`,
      '--body-width': s.readingWidth === 'standard' ? '52em' : s.readingWidth === 'narrow' ? '34em' : 'none',
    },
  };
}
/** Self-contained document only: no extension controls or font binaries. */
export const documentStyle = `
:root{color-scheme:light;--bg:#fff;--fg:#18232e;--line:#7d8995;--sub:#475563;background:var(--bg);color:var(--fg)}
:root[data-theme=dark]{color-scheme:dark;--bg:#151c25;--fg:#f0f4f8;--line:#798997;--sub:#c2cbd5}
@media(prefers-color-scheme:dark){:root[data-theme=auto]{color-scheme:dark;--bg:#151c25;--fg:#f0f4f8;--line:#798997;--sub:#c2cbd5}}
:root[data-contrast=high]{--bg:#fff;--fg:#000;--line:#444;--sub:#202020}
:root[data-contrast=high][data-theme=dark]{--bg:#000;--fg:#fff;--line:#bbb;--sub:#eee}
@media(prefers-color-scheme:dark){:root[data-contrast=high][data-theme=auto]{--bg:#000;--fg:#fff;--line:#bbb;--sub:#eee}}
*{box-sizing:border-box}body{margin:0;padding:0 clamp(14px,3vw,54px)}
main{margin-inline:auto;padding:clamp(18px,3vw,38px) 0;max-width:var(--body-width);font-family:var(--body-font);font-size:var(--body-size);line-height:var(--body-line);letter-spacing:var(--body-letter);overflow-wrap:anywhere}
h2{font-size:1.18em;font-weight:650;text-align:center;margin:1em 0 .6em;white-space:pre-wrap}p{margin:0 0 var(--body-paragraph);white-space:pre-wrap}p.centered{text-align:center}u{text-underline-offset:.15em}
figure{margin:0 auto 20px}figure.cropped-image{margin:.75em auto;text-align:center}img{max-width:100%;height:auto}figcaption{color:var(--sub);font-size:16px;margin-top:7px}
:root[data-theme=dark] .inline-image.mono{filter:invert(1);mix-blend-mode:screen}
@media(prefers-color-scheme:dark){:root[data-theme=auto] .inline-image.mono,:root:not([data-theme]) .inline-image.mono{filter:invert(1);mix-blend-mode:screen}}
.physical-table-scroll{overflow-x:auto;margin:.75em 0 1.25em}.physical-table-scroll table{width:100%;border-collapse:collapse;table-layout:auto;font-size:var(--body-size);line-height:var(--body-line)}.physical-table-scroll td{border-color:var(--line);padding:.4em .6em;vertical-align:top;white-space:pre-wrap;overflow-wrap:anywhere;min-width:3em}
`;

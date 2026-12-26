/** Parse explicit statute references without changing source text or guessing context. */
const digitValues: Record<string, string> = {
  〇: '0',
  零: '0',
  一: '1',
  二: '2',
  三: '3',
  四: '4',
  五: '5',
  六: '6',
  七: '7',
  八: '8',
  九: '9',
};
// Recognize unsupported traditional numerals lexically too, so a longer reference is not shortened.
const numeralChars = '0-9〇零一二三四五六七八九十百千万億兆壱壹弐貳弍参參叁肆伍陸漆柒捌玖拾廿卅卌佰陌仟阡萬';
const numeralRun = new RegExp(`^[${numeralChars}]+`, 'u');
const component = new RegExp(`^第?([${numeralChars}]+)([条項号])`, 'u');
const provisionSpan = new RegExp(
  `^第?[${numeralChars}]+条(?:[第条項号${numeralChars}]|の(?=[第${numeralChars}]))*`,
  'u',
);
const titleSpan = new RegExp(`^(.+?(?:法|令|規則|条例))(?=第?[${numeralChars}]+条|$)`, 'u');
const otherNumberedReference = new RegExp(`^第?[${numeralChars}]+[条項号編章節款目]`, 'u');
const referenceBoundary = /^(?:$|[\s\p{P}]|の|に|を|が|は|と|で|も|へ|から|より|まで|及び|並びに|又は|若しくは)/u;
const bareLegalSuffix = /^(?:上|所定|違反|違背|等)/u;
const units: Record<string, number> = { 千: 1000, 百: 100, 十: 10 };
const positive = (s: string) => s.replace(/^0+/u, '') || null;
function smallNumber(text: string): number | null {
  if (
    !text ||
    !/^(?:[一二三四五六七八九]?千)?(?:[一二三四五六七八九]?百)?(?:[一二三四五六七八九]?十)?[一二三四五六七八九]?$/u.test(
      text,
    )
  )
    return null;
  let value = 0,
    pending = 0;
  for (const char of text) {
    if (Object.hasOwn(units, char)) {
      value += (pending || 1) * units[char];
      pending = 0;
    } else pending = Number(digitValues[char]);
  }
  return value + pending;
}
function canonicalNumber(text: string): string | null {
  if (/^[0-9]+$/u.test(text)) return positive(text);
  if (/^[〇零一二三四五六七八九]+$/u.test(text)) return positive(Array.from(text, (c) => digitValues[c]).join(''));
  const groups = text.split('万');
  if (groups.length === 1) {
    const value = smallNumber(text);
    return value === null ? null : String(value);
  }
  if (groups.length !== 2) return null;
  const high = smallNumber(groups[0]),
    low = groups[1] ? smallNumber(groups[1]) : 0;
  return high === null || low === null ? null : String(high * 10000 + low);
}
const componentOrder = ['条', '項', '号'];
/** Canonical identity: each explicit component and branch is retained, only numbers and 第 are normalized. */
function canonicalProvision(text: string): string | null {
  let cursor = 0,
    level = -1,
    result = '';
  while (cursor < text.length) {
    if (text[cursor] === 'の') {
      if (level < 0) return null;
      // An explicit 第 after の introduces a lower numbered component, not a branch.
      if (text[cursor + 1] === '第') {
        cursor++;
        continue;
      }
      const run = numeralRun.exec(text.slice(cursor + 1))?.[0];
      if (!run) return null;
      const next = cursor + 1 + run.length,
        marker = text[next],
        nextLevel = componentOrder.indexOf(marker);
      if (nextLevel >= 0) {
        // Without 第, e.g. 一条の二三項: accept only one syntactically valid division.
        if (nextLevel <= level) return null;
        let division: string | null = null;
        for (let split = 1; split < run.length; split++) {
          const branch = canonicalNumber(run.slice(0, split)),
            number = canonicalNumber(run.slice(split));
          if (!branch || !number) continue;
          if (division !== null) return null;
          division = `の${branch}第${number}${marker}`;
        }
        if (division === null) return null;
        result += division;
        level = nextLevel;
        cursor = next + 1;
        continue;
      }
      const number = canonicalNumber(run);
      if (!number) return null;
      result += `の${number}`;
      cursor = next;
      continue;
    }
    const match = component.exec(text.slice(cursor));
    if (!match) return null;
    const nextLevel = componentOrder.indexOf(match[2]),
      number = canonicalNumber(match[1]);
    if (!number || nextLevel <= level || (level < 0 && nextLevel !== 0)) return null;
    result += `第${number}${match[2]}`;
    level = nextLevel;
    cursor += match[0].length;
  }
  return level < 0 ? null : result;
}
export interface StatuteLabel {
  name: string;
  suffix: string;
  identity: string;
}
export function statuteLabel(text: string): StatuteLabel | null {
  const name = titleSpan.exec(text)?.[1];
  if (!name || /^(?:同|前|本|該)(?:法|令|規則|条例)$/u.test(name)) return null;
  const suffix = text.slice(name.length),
    identity = suffix ? canonicalProvision(suffix) : '';
  return identity === null ? null : { name, suffix, identity };
}
/** A complete explicit suffix, or an unresolved span that must not fall back to a title link. */
export function statuteSuffix(text: string): { length: number; identity: string | null } {
  const suffix = provisionSpan.exec(text)?.[0];
  if (!suffix) {
    const other = otherNumberedReference.exec(text)?.[0];
    return {
      length: other?.length ?? 0,
      identity: other || !(referenceBoundary.test(text) || bareLegalSuffix.test(text)) ? null : '',
    };
  }
  const rest = text.slice(suffix.length);
  // A branch number followed by a lexical continuation (e.g. の一部) is ambiguous.
  const branchEnd = new RegExp(`の[${numeralChars}]+$`, 'u').test(suffix);
  const boundary = referenceBoundary.test(rest);
  return { length: suffix.length, identity: branchEnd && !boundary ? null : canonicalProvision(suffix) };
}
export function historicalQualifier(prefix: string): boolean {
  return /(?:旧|新|改正前(?:の)?|改正後(?:の)?|施行前(?:の)?|施行後(?:の)?)$/u.test(prefix);
}

/** A directly adjacent, explicitly qualified version, not an arbitrary mention of an amendment. Input is ASCII-width folded. */
export function versionQualifier(text: string): number {
  const parenthesis = /^\s*\(([^()]*)\)/u.exec(text);
  if (!parenthesis) return 0;
  return /(?:改正|施行|廃止)[前後](?:の(?:もの|規定))?\s*。?\s*(?:以下同じ\s*。?)?\s*$/u.test(parenthesis[1])
    ? parenthesis[0].length
    : 0;
}

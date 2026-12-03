// Control characters except tab (\x09), newline (\x0A) and carriage return (\x0D).
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/** Normalise free text from users: strip control characters, normalise newlines, trim. */
export function cleanText(value) {
  return String(value).replace(CONTROL_CHARS, '').replace(/\r\n?/g, '\n').trim();
}

// Chat formatting marks (same rules as the app's richText.js): ```code```, `code`, *bold*, _italic_, ~strike~,
// and at the start of a line "> " (quote) and "- " / "* " (bullets; "1. " lists read fine as they are).
const FENCE = /```(?:[\w+#.-]{1,20}\n)?([\s\S]*?)```/g;
const QUOTE_LINE = /^>\s?/gm;
const BULLET_LINE = /^(\s{0,3})[-*•]\s+/gm;
const LINE_MARKS = /(^|\n)(>|\s{0,3}[-*•]\s)/;
const INLINE_CODE = /`([^`\n]+)`/g;
const LINK = /(https?:\/\/\S+|\bwww\.\S+)/i;
const EDGE = '[\\s\\p{P}\\p{S}]';
const STYLE = new RegExp(`(^|${EDGE})([*_~])(?=\\S)([^\\n]*?\\S)\\2(?=$|${EDGE})`, 'gu');

function stripStyles(text) {
  // Quote marks go, bullets become "•". Links are left exactly as typed (an "_" in a URL is not italics).
  return text
    .replace(QUOTE_LINE, '')
    .replace(BULLET_LINE, '$1• ')
    .split(LINK)
    .map((part, i) => {
      if (i % 2 === 1) return part;
      let out = part.replace(INLINE_CODE, '$1');
      for (let pass = 0; pass < 3; pass += 1) {
        const next = out.replace(STYLE, '$1$3');
        if (next === out) break;
        out = next;
      }
      return out;
    })
    .join('');
}

/** Message text without formatting marks, for notifications ("*Meeting* at `5`" → "Meeting at 5"). */
export function plainMessage(body) {
  if (!body || (!/[`*_~]/.test(body) && !LINE_MARKS.test(body))) return body ?? '';
  const parts = [];
  let last = 0;
  for (const match of body.matchAll(FENCE)) {
    if (!match[1].trim()) continue;
    parts.push(stripStyles(body.slice(last, match.index)), match[1].trim()); // code is kept as is
    last = match.index + match[0].length;
  }
  parts.push(stripStyles(body.slice(last)));
  return parts
    .filter((p) => p.trim())
    .map((p) => p.trim())
    .join('\n');
}

/** Escape LIKE wildcards so user input is matched literally. */
export function escapeLike(value) {
  return String(value).replace(/[\\%_]/g, (char) => `\\${char}`);
}

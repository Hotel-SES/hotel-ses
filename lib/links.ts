/** A piece of plain text: words, or a web address to show as a link. */
export type TextPart = { text: string; href?: string };

// http(s)://… or www.…, up to the next space
const ADDRESS = /\b(?:https?:\/\/|www\.)[^\s<>"]+/gi;
// punctuation that ends a sentence, not the address
const TRAILING = /[.,;:!?…»”’'"]+$/;

/** Drops a closing bracket the address did not open: « (voir https://x.tn/a) ». */
function trimBrackets(url: string): string {
  for (const [open, close] of [["(", ")"], ["[", "]"]]) {
    while (url.endsWith(close) && url.split(open).length < url.split(close).length) url = url.slice(0, -1);
  }
  return url;
}

/** Splits text into plain parts and http(s) links; any other scheme stays plain text. */
export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  for (const match of text.matchAll(ADDRESS)) {
    let url = match[0];
    let previous;
    do {
      previous = url;
      url = trimBrackets(url.replace(TRAILING, ""));
    } while (url !== previous);
    const href = /^www\./i.test(url) ? `https://${url}` : url;
    if (!URL.canParse(href) || url.length < 5) continue;
    const start = match.index;
    if (start > last) parts.push({ text: text.slice(last, start) });
    parts.push({ text: url, href });
    last = start + url.length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

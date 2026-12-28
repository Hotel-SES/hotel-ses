import { fold } from "./search";

export const EVERYONE = "tous";

type Person = { id: number; full_name: string };

const opens = (text: string, at: number) => at === 0 || /[\s([{«"'’]/.test(text[at - 1]);
const ends = (text: string, at: number) => at >= text.length || !/[\p{L}\p{N}_]/u.test(text[at]);

export function splitMentions(text: string, names: readonly string[]): { text: string; name?: string }[] {
  const byLength = [...new Set(names)].filter(Boolean).sort((a, b) => b.length - a.length);
  const parts: { text: string; name?: string }[] = [];
  let last = 0;
  for (let at = text.indexOf("@"); at >= 0; at = text.indexOf("@", at + 1)) {
    if (at < last || !opens(text, at)) continue;
    const name = byLength.find((n) => text.startsWith(n, at + 1) && ends(text, at + 1 + n.length));
    if (!name) continue;
    if (at > last) parts.push({ text: text.slice(last, at) });
    last = at + 1 + name.length;
    parts.push({ text: text.slice(at, last), name });
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

export function findMentions(text: string, people: readonly Person[]): { ids: number[]; everyone: boolean } {
  const named = new Set(splitMentions(text, [...people.map((p) => p.full_name), EVERYONE]).flatMap((p) => p.name ?? []));
  return { ids: people.filter((p) => named.has(p.full_name)).map((p) => p.id), everyone: named.has(EVERYONE) };
}

export function mentionQuery(text: string, caret: number): { start: number; query: string } | null {
  const start = caret > 0 ? text.lastIndexOf("@", caret - 1) : -1;
  if (start < 0 || !opens(text, start)) return null;
  const query = text.slice(start + 1, caret);
  return query.length > 60 || /^\s|\n/.test(query) ? null : { start, query };
}

export function mentionMatches(name: string, query: string): boolean {
  const typed = fold(query) + (/\s$/.test(query) ? " " : "");
  const words = fold(name).split(" ");
  return words.some((_, i) => words.slice(i).join(" ").startsWith(typed));
}

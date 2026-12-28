import { stripAccents } from "./search";

export const OTHER_PROBLEM = "Other";
export const OTHER_PROBLEM_LABEL = "Autre";
export const PROBLEM_LABEL_MIN = 2;
export const PROBLEM_LABEL_MAX = 60;

export interface ProblemItem {
  id: number;
  department: string | null;
  code: string;
  label: string;
  position: number;
  archived_at: string | null;
}

export const PROBLEM_COLUMNS = "id, department, code, label, position, archived_at";

export interface ProblemSubject {
  category: string;
  other_problem?: string | null;
}

export const tidyLabel = (text: string) => text.replace(/\s+/g, " ").trim();

export function labelProblem(text: string): string | null {
  const t = tidyLabel(text);
  if (t.length < PROBLEM_LABEL_MIN) return "Écrivez au moins 2 caractères.";
  if (t.length > PROBLEM_LABEL_MAX) return `${PROBLEM_LABEL_MAX} caractères au plus.`;
  return null;
}

export const byPosition = (a: ProblemItem, b: ProblemItem) => a.position - b.position || a.label.localeCompare(b.label, "fr");

export interface ProblemCatalog {
  items: readonly ProblemItem[];
  label: (subject: ProblemSubject) => string;
  codeLabel: (code: string) => string;
  options: (department: string, current?: string) => { value: string; label: string }[];
  first: (department: string) => string;
  offered: (department: string, code: string) => boolean;
}

export function problemCatalog(items: readonly ProblemItem[]): ProblemCatalog {
  const labels = new Map(items.map((i) => [i.code, i.label]));
  const active = (department: string) => items.filter((i) => i.department === department && !i.archived_at).sort(byPosition);
  const codeLabel = (code: string) => (code === OTHER_PROBLEM ? OTHER_PROBLEM_LABEL : (labels.get(code) ?? code));
  return {
    items,
    codeLabel,
    label: ({ category, other_problem }) => {
      if (!category) return "";
      if (category === OTHER_PROBLEM) return other_problem ? `${OTHER_PROBLEM_LABEL} · ${other_problem}` : OTHER_PROBLEM_LABEL;
      return codeLabel(category);
    },
    options: (department, current) => {
      const options = active(department).map((i) => ({ value: i.code, label: i.label }));
      if (current && current !== OTHER_PROBLEM && !options.some((o) => o.value === current)) options.push({ value: current, label: codeLabel(current) });
      return [...options, { value: OTHER_PROBLEM, label: OTHER_PROBLEM_LABEL }];
    },
    first: (department) => active(department)[0]?.code ?? OTHER_PROBLEM,
    offered: (department, code) => code === OTHER_PROBLEM || active(department).some((i) => i.code === code),
  };
}

export const foldLabel = (text: string) =>
  stripAccents(tidyLabel(text))
    .replace(/[’‘`´]/g, "'")
    .toLowerCase();

export function problemKey({ category, other_problem }: ProblemSubject): string {
  return category === OTHER_PROBLEM && other_problem ? `${OTHER_PROBLEM}:${foldLabel(other_problem)}` : category;
}

export interface ProblemCount extends ProblemSubject {
  key: string;
  other_problem: string | null;
  count: number;
  departments: string[];
  lastAt: string | null;
}

export function countProblems(tickets: readonly (ProblemSubject & { department?: string | null; created_at?: string | null })[]): ProblemCount[] {
  const groups = new Map<string, ProblemCount & { services: Map<string, number> }>();
  for (const t of tickets) {
    if (!t.category) continue;
    const key = problemKey(t);
    let g = groups.get(key);
    if (!g) {
      g = { key, category: t.category, other_problem: t.category === OTHER_PROBLEM ? (t.other_problem ?? null) : null, count: 0, departments: [], lastAt: null, services: new Map() };
      groups.set(key, g);
    }
    g.count++;
    if (t.department) g.services.set(t.department, (g.services.get(t.department) ?? 0) + 1);
    if (t.created_at && (!g.lastAt || t.created_at > g.lastAt)) {
      g.lastAt = t.created_at;
      if (g.category === OTHER_PROBLEM && t.other_problem) g.other_problem = t.other_problem;
    }
  }
  return [...groups.values()]
    .map(({ services, ...g }) => ({ ...g, departments: [...services].sort((a, b) => b[1] - a[1]).map(([d]) => d) }))
    .sort((a, b) => b.count - a.count || (b.lastAt ?? "").localeCompare(a.lastAt ?? ""));
}

export function codeFor(label: string, taken: ReadonlySet<string>, fallback = "probleme"): string {
  const base =
    stripAccents(tidyLabel(label))
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 50) || fallback;
  let code = base;
  for (let n = 2; taken.has(code) || code === OTHER_PROBLEM.toLowerCase(); n++) code = `${base}-${n}`;
  return code;
}

export interface OtherName {
  other_problem: string;
  department: string;
  total: number;
  recent: number;
  last_at: string | null;
}

export interface OtherSuggestion {
  key: string;
  label: string;
  department: string;
  recent: number;
  total: number;
  names: { text: string; count: number }[];
  existing: ProblemItem | null;
}

const FILLER = new Set(["a", "au", "aux", "d", "de", "des", "du", "en", "et", "l", "la", "le", "les", "un", "une", "sur", "dans", "par", "pour"]);

const meaningful = (text: string) => new Set(foldLabel(text).split(/[^a-z0-9]+/).filter((w) => w && !FILLER.has(w)));

export function sameProblem(a: string, b: string): boolean {
  const x = meaningful(a);
  const y = meaningful(b);
  if (!x.size || !y.size) return foldLabel(a) === foldLabel(b);
  let common = 0;
  for (const w of x) if (y.has(w)) common++;
  return common / (x.size + y.size - common) >= 0.8;
}

export function suggestOtherProblems(names: readonly OtherName[], items: readonly ProblemItem[], min = 3): OtherSuggestion[] {
  const spellings = new Map<string, { text: string; total: number; recent: number; last: string; services: Map<string, number> }>();
  for (const n of names) {
    const text = n.other_problem;
    if (!tidyLabel(text)) continue;
    const s = spellings.get(text) ?? { text, total: 0, recent: 0, last: "", services: new Map() };
    s.total += n.total;
    s.recent += n.recent;
    if (n.last_at && n.last_at > s.last) s.last = n.last_at;
    s.services.set(n.department, (s.services.get(n.department) ?? 0) + n.recent + n.total / 1000);
    spellings.set(text, s);
  }
  const list = [...spellings.values()].sort((a, b) => b.recent - a.recent || b.total - a.total || b.last.localeCompare(a.last));
  const groups: (typeof list)[] = [];
  for (const s of list) {
    const group = groups.find((g) => g.some((other) => sameProblem(other.text, s.text)));
    if (group) group.push(s);
    else groups.push([s]);
  }

  const suggestions: OtherSuggestion[] = [];
  for (const group of groups) {
    const recent = group.reduce((sum, s) => sum + s.recent, 0);
    if (recent < min) continue;
    const services = new Map<string, number>();
    for (const s of group) for (const [d, n] of s.services) services.set(d, (services.get(d) ?? 0) + n);
    const department = [...services].sort((a, b) => b[1] - a[1])[0][0];
    const head = tidyLabel(group[0].text);
    const label = head.charAt(0).toLocaleUpperCase("fr") + head.slice(1);
    const existing = items.find((i) => i.department === department && !i.archived_at && sameProblem(i.label, head)) ?? null;
    suggestions.push({
      key: foldLabel(head),
      label: label.slice(0, PROBLEM_LABEL_MAX),
      department,
      recent,
      total: group.reduce((sum, s) => sum + s.total, 0),
      names: group.map((s) => ({ text: s.text, count: s.total })),
      existing,
    });
  }
  return suggestions.sort((a, b) => b.recent - a.recent || b.total - a.total);
}

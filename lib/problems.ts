/**
 * The problems a request is about: the hotel's own list (table list_items, list
 * 'problem'), managed on the « Configuration » page, plus « Autre », always offered, which
 * then needs its own words (reclamations.other_problem).
 * A request stores the problem's code, never its words: labels come from here.
 * Plain module: the server, the pages and the tests.
 */

/** The code of « Autre »: not an item of the list. */
export const OTHER_PROBLEM = "Other";
export const OTHER_PROBLEM_LABEL = "Autre";
/** Length of an item's label, and of the words given with « Autre ». */
export const PROBLEM_LABEL_MIN = 2;
export const PROBLEM_LABEL_MAX = 60;

/** One item of the list, as the database keeps it. */
export interface ProblemItem {
  id: number;
  /** The service it is offered under (department code); null: under none. */
  department: string | null;
  code: string;
  label: string;
  position: number;
  archived_at: string | null;
}

/** The columns the app reads (also the select string). */
export const PROBLEM_COLUMNS = "id, department, code, label, position, archived_at";

/** What a request says its problem is. */
export interface ProblemSubject {
  category: string;
  other_problem?: string | null;
}

/** Words typed by someone, tidied: trimmed, single spaces. */
export const tidyLabel = (text: string) => text.replace(/\s+/g, " ").trim();

/** Why a label (an item's, or the words with « Autre ») is refused, or null. */
export function labelProblem(text: string): string | null {
  const t = tidyLabel(text);
  if (t.length < PROBLEM_LABEL_MIN) return "Écrivez au moins 2 caractères.";
  if (t.length > PROBLEM_LABEL_MAX) return `${PROBLEM_LABEL_MAX} caractères au plus.`;
  return null;
}

/** Items in the order of the list: position, then label. */
export const byPosition = (a: ProblemItem, b: ProblemItem) => a.position - b.position || a.label.localeCompare(b.label, "fr");

export interface ProblemCatalog {
  /** Every item, archived ones included (old requests still name them). */
  items: readonly ProblemItem[];
  /** "Climatisation inefficace", "Autre · Odeur d’humidité"; an unknown code as stored. */
  label: (subject: ProblemSubject) => string;
  /** The label of a code alone (« Autre » for Other). */
  codeLabel: (code: string) => string;
  /** The choices of a service, in order, « Autre » last; `current` stays offered (an old request's). */
  options: (department: string, current?: string) => { value: string; label: string }[];
  /** The first choice of a service (« Autre » when it has none). */
  first: (department: string) => string;
  /** Whether a new request may use this code under this service. */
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

/** Words compared as one: case, accents, apostrophes and spacing ignored (« odeur d'HUMIDITE » = « Odeur d’humidité »). */
export const foldLabel = (text: string) =>
  tidyLabel(text)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’‘`´]/g, "'")
    .toLowerCase();

/**
 * What requests are counted and filtered by: the code; for « Autre », its words as well,
 * so each unlisted problem is seen on its own ("Other:odeur de fumee"). Also the
 * `problem` filter of /requests.
 */
export function problemKey({ category, other_problem }: ProblemSubject): string {
  return category === OTHER_PROBLEM && other_problem ? `${OTHER_PROBLEM}:${foldLabel(other_problem)}` : category;
}

/** How often one problem was reported. */
export interface ProblemCount extends ProblemSubject {
  /** `problemKey`: the code, or « Autre » and its words. */
  key: string;
  other_problem: string | null;
  count: number;
  /** The services it was reported under, most frequent first. */
  departments: string[];
  /** The latest report (ISO), or null when no request has a date. */
  lastAt: string | null;
}

/**
 * Requests per problem, most reported first (then the latest). « Autre » is counted per
 * name, spelled as it was last written.
 */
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

/** A code for a new item, from its label: "Odeur d’humidité" -> "odeur-d-humidite" ("-2"… when taken; `fallback` when no letter is left). */
export function codeFor(label: string, taken: ReadonlySet<string>, fallback = "probleme"): string {
  const base =
    tidyLabel(label)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 50) || fallback;
  let code = base;
  for (let n = 2; taken.has(code) || code === OTHER_PROBLEM.toLowerCase(); n++) code = `${base}-${n}`;
  return code;
}

/** One « Autre » name as written, per service, with its counts (database function other_problem_names). */
export interface OtherName {
  other_problem: string;
  department: string;
  /** Requests with these words, ever. */
  total: number;
  /** …of which in the recent window. */
  recent: number;
  last_at: string | null;
}

/** An « Autre » that keeps coming back, proposed for the problem list. */
export interface OtherSuggestion {
  /** The folded words of its most used spelling (stable key for the page). */
  key: string;
  /** The proposed label: its most used spelling, first letter capitalised. */
  label: string;
  /** The service it is reported under most. */
  department: string;
  /** Requests in the recent window, all its names together. */
  recent: number;
  /** Requests ever, all its names together. */
  total: number;
  /** Each spelling as written, with how many requests use it: the ones a person may move. */
  names: { text: string; count: number }[];
  /** An item of that service's list with the same words: the requests can go onto it. */
  existing: ProblemItem | null;
}

/** Words that carry no meaning of their own in a problem's name. */
const FILLER = new Set(["a", "au", "aux", "d", "de", "des", "du", "en", "et", "l", "la", "le", "les", "un", "une", "sur", "dans", "par", "pour"]);

/** The meaningful words of a name, folded: « Bruit au niveau du plafond » -> {bruit, niveau, plafond}. */
const meaningful = (text: string) => new Set(foldLabel(text).split(/[^a-z0-9]+/).filter((w) => w && !FILLER.has(w)));

/**
 * Whether two « Autre » names say the same thing: their meaningful words are the same,
 * give or take one in five. Small words, case, accents and spacing do not count
 * (« au niveau de / du plafond » are one); other words do (« odeur / odeurs » are two).
 */
export function sameProblem(a: string, b: string): boolean {
  const x = meaningful(a);
  const y = meaningful(b);
  if (!x.size || !y.size) return foldLabel(a) === foldLabel(b);
  let common = 0;
  for (const w of x) if (y.has(w)) common++;
  return common / (x.size + y.size - common) >= 0.8;
}

/**
 * The « Autre » names worth adding to the list: those given `min` times or more in the
 * recent window, names that say the same thing counted together. Most frequent first.
 */
export function suggestOtherProblems(names: readonly OtherName[], items: readonly ProblemItem[], min = 3): OtherSuggestion[] {
  // one group per spelling first, then spellings that say the same thing are joined
  const spellings = new Map<string, { text: string; total: number; recent: number; last: string; services: Map<string, number> }>();
  for (const n of names) {
    // kept exactly as stored: the move matches the requests on these words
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

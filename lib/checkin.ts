export const CHECKIN_LANGUAGES = ["fr", "en", "ar", "de", "it", "ru"] as const;
export type CheckinLanguage = (typeof CHECKIN_LANGUAGES)[number];

export const DOCUMENT_TYPES = ["PASSPORT", "ID_CARD", "RESIDENCE_PERMIT"] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export const GUEST_PATH = "/checkin/";

export const WAITING_DAYS = 2;
export const KEPT_MONTHS = 6;
export const CHILDREN_MAX = 9;
export const NAME_MAX = 80;
export const ADULT_AGE = 18;
export const LONGEST_STAY_DAYS = 365;
export const GROUP_MAX = 9;
export const CONSENT_VERSION = 1;
export const ADDRESS_MAX = 200;

export interface GuestForm {
  last_name: string;
  first_name: string;
  birth_date: string;
  nationality: string;
  document_type: DocumentType;
  document_number: string;
  phone: string | null;
  home_address: string | null;
  departure_date: string | null;
  child_count: number;
}

export type GuestField = keyof GuestForm;

export interface GuestCheckin extends GuestForm {
  id: number;
  status: "WAITING" | "CHECKED_IN" | "DISMISSED";
  source: "guest" | "reception";
  party_id: string;
  is_lead: boolean;
  code: string | null;
  signature: string | null;
  language: CheckinLanguage;
  created_at: string;
  checked_in_at: string | null;
  room?: { room_number: string } | null;
}

export type GuestDraft = Record<Exclude<GuestField, "child_count">, string> & { child_count: number };

export const EMPTY_GUEST: GuestDraft = { last_name: "", first_name: "", birth_date: "", nationality: "", document_type: "PASSPORT", document_number: "", phone: "", home_address: "", departure_date: "", child_count: 0 };

export const GUEST_FIELDS = Object.keys(EMPTY_GUEST) as GuestField[];

export const guestDraft = (guest: GuestForm): GuestDraft => ({
  last_name: guest.last_name,
  first_name: guest.first_name,
  birth_date: guest.birth_date,
  nationality: guest.nationality,
  document_type: guest.document_type,
  document_number: guest.document_number,
  phone: guest.phone ?? "",
  home_address: guest.home_address ?? "",
  departure_date: guest.departure_date ?? "",
  child_count: guest.child_count,
});

export const guestForm = (guest: GuestForm): GuestForm => Object.fromEntries(GUEST_FIELDS.map((f) => [f, guest[f]])) as unknown as GuestForm;

const COUNTRY_CODES =
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW".split(
    " "
  );
const COUNTRIES: ReadonlySet<string> = new Set(COUNTRY_CODES);

export function countryOptions(language: string): { value: string; label: string }[] {
  const names = new Intl.DisplayNames([language], { type: "region" });
  return COUNTRY_CODES.map((value) => ({ value, label: names.of(value) ?? value })).sort((a, b) => a.label.localeCompare(b.label, language));
}

const tidy = (value: unknown) => (typeof value === "string" ? value.normalize("NFC").replace(/\s+/g, " ").trim() : "");
const latinDigits = (value: string) => value.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));

export function isDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * 864e5).toISOString().slice(0, 10);

export const latestAdultBirth = (today: string) => {
  const [year, rest] = [Number(today.slice(0, 4)) - ADULT_AGE, today.slice(4)];
  return `${year}${rest === "-02-29" ? "-02-28" : rest}`;
};

export type GuestProblem = "missing" | "invalid" | "adult";
export type GuestProblems = Partial<Record<GuestField, GuestProblem>>;

export function checkGuest(input: unknown, today: string, { adultsOnly = false, companion = false }: { adultsOnly?: boolean; companion?: boolean } = {}): { form: GuestForm } | { problems: GuestProblems } {
  const raw = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const problems: GuestProblems = {};
  const need = (field: GuestField, value: string, valid: (v: string) => boolean) => {
    if (!value) problems[field] = "missing";
    else if (!valid(value)) problems[field] = "invalid";
    return value;
  };
  const optional = (field: GuestField, value: string, valid: (v: string) => boolean) => {
    if (value && !valid(value)) problems[field] = "invalid";
    return value || null;
  };
  const isName = (v: string) => v.length <= NAME_MAX && /\p{L}/u.test(v) && !/[\p{C}<>]/u.test(v);
  const children = Number(raw.child_count ?? 0);
  if (!Number.isInteger(children) || children < 0 || children > CHILDREN_MAX) problems.child_count = "invalid";

  const form: GuestForm = {
    last_name: need("last_name", tidy(raw.last_name), isName),
    first_name: need("first_name", tidy(raw.first_name), isName),
    birth_date: need("birth_date", tidy(raw.birth_date), (v) => isDay(v) && v >= "1900-01-01" && v <= today),
    nationality: need("nationality", tidy(raw.nationality), (v) => COUNTRIES.has(v)),
    document_type: need("document_type", tidy(raw.document_type), (v) => (DOCUMENT_TYPES as readonly string[]).includes(v)) as DocumentType,
    document_number: need("document_number", latinDigits(tidy(raw.document_number)).toUpperCase().replace(/[ ./-]/g, ""), (v) => /^[A-Z0-9]{4,30}$/.test(v)),
    phone: optional("phone", latinDigits(tidy(raw.phone)), (v) => /^\+?[0-9 ().-]{6,30}$/.test(v)),
    home_address: (adultsOnly && !companion ? need : optional)("home_address", tidy(raw.home_address), (v) => v.length >= 3 && v.length <= ADDRESS_MAX && !/[\p{C}<>]/u.test(v)) || null,
    departure_date: optional("departure_date", tidy(raw.departure_date), (v) => isDay(v) && (adultsOnly ? v >= today && v <= addDays(today, LONGEST_STAY_DAYS) : v >= "2020-01-01")),
    child_count: children,
  };
  if (adultsOnly && !problems.birth_date && form.birth_date > latestAdultBirth(today)) problems.birth_date = "adult";
  return Object.keys(problems).length ? { problems } : { form };
}

export function preferredLanguage(accepted: readonly string[]): CheckinLanguage {
  for (const tag of accepted) {
    const base = tag.trim().slice(0, 2).toLowerCase();
    if ((CHECKIN_LANGUAGES as readonly string[]).includes(base)) return base as CheckinLanguage;
  }
  return "en";
}

export const isCheckinLanguage = (value: unknown): value is CheckinLanguage => typeof value === "string" && (CHECKIN_LANGUAGES as readonly string[]).includes(value);

const CODE_LETTERS = "abcdefghijkmnpqrstuvwxyz23456789";
export const isCheckinCode = (value: string) => /^[a-z0-9]{20}$/.test(value);
export const checkinCode = (bytes: Uint8Array) => Array.from(bytes.slice(0, 20), (b) => CODE_LETTERS[b % 32]).join("");

const plain = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export function matchesGuest(guest: GuestCheckin, search: string): boolean {
  const text = plain(`${guest.last_name} ${guest.first_name} ${guest.last_name} ${guest.document_number} ${guest.code ?? ""} ${guest.room?.room_number ?? ""}`);
  return plain(search).split(/\s+/).every((word) => text.includes(word));
}

export type PartyCheck = { people: GuestForm[] } | { problems: GuestProblems[] };

export function checkParty(input: unknown, today: string): PartyCheck {
  const list = Array.isArray(input) ? input.slice(0, GROUP_MAX + 1) : [];
  if (!list.length || list.length > GROUP_MAX) return { problems: [{ last_name: "missing" }] };
  const checked = list.map((person, i) => checkGuest(person, today, { adultsOnly: true, companion: i > 0 }));
  if (checked.some((c) => "problems" in c)) return { problems: checked.map((c) => ("problems" in c ? c.problems : {})) };
  const [lead, ...others] = checked.map((c) => (c as { form: GuestForm }).form);
  return { people: [lead, ...others.map((p) => ({ ...p, phone: null, home_address: lead.home_address, departure_date: lead.departure_date, child_count: 0 }))] };
}

export const SIGNATURE_WIDTH = 600;
export const SIGNATURE_HEIGHT = 200;
export const SIGNATURE_MAX = 20000;
export const isSignature = (value: unknown): value is string => typeof value === "string" && value.length >= 10 && value.length <= SIGNATURE_MAX && /^(M\d{1,3} \d{1,3}(L\d{1,3} \d{1,3})+)+$/.test(value);

export type Point = readonly [number, number];
export const signaturePath = (strokes: readonly (readonly Point[])[]) =>
  strokes
    .filter((s) => s.length > 1)
    .map((s) => s.map(([x, y], i) => `${i ? "L" : "M"}${Math.min(SIGNATURE_WIDTH, Math.max(0, Math.round(x)))} ${Math.min(SIGNATURE_HEIGHT, Math.max(0, Math.round(y)))}`).join(""))
    .join("");

export interface GuestParty {
  id: string;
  lead: GuestCheckin;
  others: GuestCheckin[];
}

export function partiesOf(guests: readonly GuestCheckin[]): GuestParty[] {
  const parties = new Map<string, GuestCheckin[]>();
  for (const g of guests) parties.set(g.party_id, [...(parties.get(g.party_id) ?? []), g]);
  return [...parties].map(([id, people]) => {
    const lead = people.find((p) => p.is_lead) ?? people[0];
    return { id, lead, others: people.filter((p) => p !== lead) };
  });
}

type Identity = Pick<GuestForm, "nationality" | "document_type" | "document_number">;
export const documentKey = (g: Identity) => `${g.nationality}|${g.document_type}|${g.document_number}`;

const FRENCH_COUNTRIES = new Intl.DisplayNames(["fr"], { type: "region" });
export const countryName = (code: string) => FRENCH_COUNTRIES.of(code) ?? code;

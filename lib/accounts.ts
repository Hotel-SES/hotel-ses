/**
 * Account rules shared by the login form, the admin screens and the server.
 * (Plain module: no "use client", no server-only imports.)
 *
 * Staff sign in with a username. Supabase Auth needs an email, so each username
 * maps to an internal address on a reserved domain: never shown, never mailed.
 */

/** 3–32 characters: lowercase letters, digits, dot, dash, underscore; starts with a letter or digit. */
export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,31}$/;
export const PASSWORD_MIN_LENGTH = 10;

const AUTH_EMAIL_DOMAIN = "staff.hotel-ses.local";

/** "S.Trabelsi " -> "s.trabelsi". */
export const normalizeUsername = (value: string) => value.trim().toLowerCase();

export const isValidUsername = (value: string) => USERNAME_PATTERN.test(value);

/** "Élodie Ben Saïd" -> "elodie", "ben", "said": lowercase ASCII words. */
function nameWords(fullName: string): string[] {
  return fullName
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/**
 * Proposed sign-in name for a person: first name, a dot, the rest of the name
 * ("Sami Ben Salah" -> "sami.bensalah"). When it is taken, a number is added
 * ("sami.bensalah2"). Empty when the name has no usable letter.
 */
export function proposeUsername(fullName: string, taken: Iterable<string> = []): string {
  const [first, ...rest] = nameWords(fullName);
  if (!first) return "";
  // room for the number: a username is at most 32 characters
  const base = (rest.length ? `${first}.${rest.join("")}` : first).slice(0, 29).padEnd(3, "0");
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let n = 2; ; n++) if (!used.has(`${base}${n}`)) return `${base}${n}`;
}

/**
 * The access role a new employee gets from their service, until the IT manager
 * gives another: the front desk and the two team services have their own, everyone
 * else the basic one. Never a role that manages people, accounts or the hotel.
 */
export function defaultAccessRole(department: string): "reception" | "maintenance" | "housekeeping" | "staff" {
  if (department === "RECEPTION") return "reception";
  if (department === "TECHNICAL") return "maintenance";
  if (department === "HOUSEKEEPING") return "housekeeping";
  return "staff";
}

/** A temporary password not used to sign in within this many days stops working. */
export const TEMPORARY_PASSWORD_DAYS = 7;

/** Deadline of a temporary password given at `from`. */
export const temporaryPasswordExpiry = (from: Date = new Date()) => new Date(from.getTime() + TEMPORARY_PASSWORD_DAYS * 864e5).toISOString();

/**
 * True when a temporary password's deadline has passed. A password with no deadline
 * (given before the rule existed) is not treated as expired.
 */
export function temporaryPasswordExpired(expiresAt: unknown, now: number = Date.now()): boolean {
  if (typeof expiresAt !== "string") return false;
  const deadline = Date.parse(expiresAt);
  return Number.isFinite(deadline) && deadline <= now;
}

/** Internal sign-in address of a username. */
export const authEmail = (username: string) => `${normalizeUsername(username)}@${AUTH_EMAIL_DOMAIN}`;

/** Why a new password is refused, or null when it is acceptable. */
export function passwordProblem(password: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) return `Au moins ${PASSWORD_MIN_LENGTH} caractères.`;
  if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) return "Mélangez des lettres et des chiffres.";
  return null;
}

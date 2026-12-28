import { stripAccents } from "./search";

export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,31}$/;
export const PASSWORD_MIN_LENGTH = 6;

const AUTH_EMAIL_DOMAIN = "staff.hotel-ses.local";

export const normalizeUsername = (value: string) => value.trim().toLowerCase();

export const isValidUsername = (value: string) => USERNAME_PATTERN.test(value);

function nameWords(fullName: string): string[] {
  return stripAccents(fullName)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

export function proposeUsername(fullName: string, taken: Iterable<string> = []): string {
  const [first, ...rest] = nameWords(fullName);
  if (!first) return "";
  const base = (rest.length ? `${first}.${rest.join("")}` : first).slice(0, 29).padEnd(3, "0");
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let n = 2; ; n++) if (!used.has(`${base}${n}`)) return `${base}${n}`;
}

export const TEMPORARY_PASSWORD_DAYS = 7;

export const temporaryPasswordExpiry = (from: Date = new Date()) => new Date(from.getTime() + TEMPORARY_PASSWORD_DAYS * 864e5).toISOString();

export function temporaryPasswordExpired(expiresAt: unknown, now: number = Date.now()): boolean {
  if (typeof expiresAt !== "string") return false;
  const deadline = Date.parse(expiresAt);
  return Number.isFinite(deadline) && deadline <= now;
}

export const authEmail = (username: string) => `${normalizeUsername(username)}@${AUTH_EMAIL_DOMAIN}`;

export function passwordProblem(password: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) return `Au moins ${PASSWORD_MIN_LENGTH} caractères.`;
  if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) return "Mélangez des lettres et des chiffres.";
  return null;
}

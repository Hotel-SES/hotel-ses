export const AVATAR_SEED_PATTERN = /^u[a-z0-9][a-z0-9._-]{2,31}$/;

const STYLE_VERSION = 2;

export interface AvatarPerson {
  username?: string | null;
  staffId?: number | null;
}

export function avatarSrc(person: AvatarPerson): string | null {
  return person.username ? `/avatars/u${person.username.toLowerCase()}.svg?v=${STYLE_VERSION}` : null;
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  const letters = words.length === 1 ? [words[0]] : [words[0], words[words.length - 1]];
  return letters.map((w) => Array.from(w)[0].toLocaleUpperCase("fr")).join("");
}

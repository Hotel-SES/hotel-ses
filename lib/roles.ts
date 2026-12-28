export const ROLES = ["reception", "rh", "gm", "maintenance", "housekeeping", "staff", "it", "marketing", "admin"] as const;
export type Role = (typeof ROLES)[number];

export const isRole = (value: unknown): value is Role => typeof value === "string" && (ROLES as readonly string[]).includes(value);

export const ROLE_LABEL: Record<Role, string> = {
  reception: "Accès réception",
  rh: "Accès RH",
  gm: "Accès direction",
  maintenance: "Accès technique",
  housekeeping: "Accès gouvernance",
  staff: "Accès employé",
  it: "Accès informatique",
  marketing: "Accès marketing",
  admin: "Administrateur",
};

export const ROLE_BADGE: Record<Role, { code: string; tone: "muted" | "success" | "special" }> = {
  reception: { code: "Réception", tone: "muted" },
  rh: { code: "RH", tone: "success" },
  gm: { code: "Direction", tone: "muted" },
  maintenance: { code: "Technique", tone: "muted" },
  housekeeping: { code: "Gouvernance", tone: "muted" },
  staff: { code: "Employé", tone: "muted" },
  it: { code: "IT", tone: "special" },
  marketing: { code: "Marketing", tone: "success" },
  admin: { code: "Admin", tone: "special" },
};

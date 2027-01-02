export const NOTE_MAX = 500;

export interface RequestNote {
  id: number;
  body: string;
  created_at: string;
  edited_at: string | null;
  created_by: { full_name: string } | null;
}

export function cleanNote(body: unknown): string | null {
  const text = typeof body === "string" ? body.trim() : "";
  return text && text.length <= NOTE_MAX ? text : null;
}

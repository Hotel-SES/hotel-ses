export const LOST_ITEMS_PATH = "/objets-trouves";
export const LOST_OBJECT_MAX = 100;
export const LOST_PLACE_MAX = 120;
const TEXT_MIN = 2;

export interface LostItem {
  id: number;
  object: string;
  found_where: string;
  left_where: string;
  photo_path: string | null;
  created_at: string;
  reported_on: string | null;
  returned_at: string | null;
  returned_to: string | null;
  created_by: { full_name: string } | null;
  returned_by: { full_name: string } | null;
}

export interface LostItemDraft {
  object: string;
  found_where: string;
  left_where: string;
}

const tidy = (value: unknown) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "");

export const lostItemText = (item: LostItemDraft): LostItemDraft => ({ object: item.object, found_where: item.found_where, left_where: item.left_where });

export function checkLostItem(draft: LostItemDraft): { row: LostItemDraft } | { problem: string } {
  const row = { object: tidy(draft?.object), found_where: tidy(draft?.found_where), left_where: tidy(draft?.left_where) };
  if (row.object.length < TEXT_MIN) return { problem: "Décrivez l’objet." };
  if (row.found_where.length < TEXT_MIN) return { problem: "Indiquez où l’objet a été trouvé." };
  if (row.left_where.length < TEXT_MIN) return { problem: "Indiquez où l’objet a été laissé." };
  if (row.object.length > LOST_OBJECT_MAX) return { problem: `Objet : ${LOST_OBJECT_MAX} caractères au plus.` };
  if (row.found_where.length > LOST_PLACE_MAX || row.left_where.length > LOST_PLACE_MAX) return { problem: `Lieu : ${LOST_PLACE_MAX} caractères au plus.` };
  return { row };
}

export function checkReturnedTo(name: unknown): { name: string } | { problem: string } {
  const text = tidy(name);
  if (text.length < TEXT_MIN) return { problem: "Indiquez à qui l’objet est remis." };
  return text.length > LOST_OBJECT_MAX ? { problem: `${LOST_OBJECT_MAX} caractères au plus.` } : { name: text };
}

export const lostPhotoFolder = (id: number) => `lost-${id}`;
export const lostPhotoUrl = (item: Pick<LostItem, "id" | "photo_path">) => (item.photo_path ? `/lost-photos/${item.id}?v=${item.photo_path.slice(-12, -5)}` : null);

export const itemsOfReport = (items: readonly LostItem[], day: string) => items.filter((i) => i.reported_on === day || (i.reported_on === null && i.returned_at === null)).sort((a, b) => a.id - b.id);

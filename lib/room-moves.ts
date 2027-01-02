export const CAUSE_MIN = 3;
export const CAUSE_MAX = 300;

export interface RoomMove {
  id: number;
  cause: string;
  was_used: boolean;
  moved_at: string;
  from: { id: number; room_number: string };
  to: { id: number; room_number: string };
  moved_by: { full_name: string } | null;
}

export const tidyCause = (text: string) => text.replace(/\s+/g, " ").trim();

export function causeProblem(text: string): string | null {
  const length = tidyCause(text).length;
  if (length < CAUSE_MIN) return "Écrivez la cause du délogement.";
  return length > CAUSE_MAX ? `${CAUSE_MAX} caractères au plus.` : null;
}

export const MOVE_REFUSED: Record<string, string> = {
  room_gone: "L’une des deux chambres a été supprimée entre-temps.",
  from_free: "Cette chambre est déjà libre : aucun client à déloger.",
  to_occupied: "La nouvelle chambre vient d’être occupée. Choisissez-en une autre.",
  to_out: "La nouvelle chambre est hors service. Choisissez-en une autre.",
};

export function openMovesByRoom(moves: readonly RoomMove[]): Map<number, RoomMove> {
  const byRoom = new Map<number, RoomMove>();
  for (const move of moves) {
    const known = byRoom.get(move.from.id);
    if (!known || known.id < move.id) byRoom.set(move.from.id, move);
  }
  return byRoom;
}

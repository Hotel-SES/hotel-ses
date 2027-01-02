export const ROOM_TYPES = {
  DOUBLE: { label: "Double", many: "Doubles", letter: "D", ready: "chambres doubles prêtes", slots: 5 },
  TRIPLE: { label: "Triple", many: "Triples", letter: "T", ready: "chambres triples prêtes", slots: 3 },
  QUADRUPLE: { label: "Quadruple", many: "Quadruples", letter: "Q", ready: "chambres quadruples prêtes", slots: 3 },
} as const;
export type RoomType = keyof typeof ROOM_TYPES;
export const ROOM_TYPE_ORDER = Object.keys(ROOM_TYPES) as RoomType[];
export const isRoomType = (value: unknown): value is RoomType => typeof value === "string" && Object.hasOwn(ROOM_TYPES, value);

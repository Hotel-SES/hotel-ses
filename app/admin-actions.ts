"use server";

import { isRoomType, ROOM_TYPE_ORDER, type RoomType } from "@/lib/room-types";
import { createHash } from "node:crypto";
import { authEmail, isValidUsername, normalizeUsername } from "@/lib/accounts";
import { isRole, type Role } from "@/lib/roles";
import { blockRefusal, db, failed, ok, record, refuse, revalidateApp, type Db } from "@/lib/server/actions-kit";
import { floorProblem, rangeNumbers, roomNumberProblem, type RoomRange } from "@/lib/rooms";
import { stale, stillAs } from "@/lib/server/clash";
import { loadHotel } from "@/lib/server/hotel";
import { deny, getSession } from "@/lib/server/session";
import { ACCOUNT_COLUMNS, toAccount, type AccountRow } from "@/lib/server/accounts";
import { CLOSED, leaveLiveMeetings, otherActiveAdmins, renewPassword, setAppMetadata } from "@/lib/server/people";
import { createAdminClient } from "@/utils/supabase/admin";
import { notifyRequestsReleased } from "@/lib/server/notify";

type Admin = ReturnType<typeof createAdminClient>;

async function accountRow(admin: Admin, userId: string) {
  const { data } = await admin.from("staff").select(ACCOUNT_COLUMNS).eq("user_id", userId).maybeSingle();
  return (data as AccountRow | null) ?? null;
}

const ADMIN_ONLY = "Seul un administrateur peut gérer le compte d’un administrateur.";

export type AccountSeen = { app_role: string; username: string };

async function accountClash(admin: Admin, id: string, username: string) {
  const changed = await accountRow(admin, id);
  if (!changed) return stale(`Le compte ${username} a été supprimé entre-temps. Rien n’a été enregistré.`);
  return stale(`Le compte ${username} a été modifié entre-temps. Rien n’a été enregistré : voici la version à jour.`);
}

export async function updateAccount(id: string, input: { role: Role; username?: string }, seen: AccountSeen) {
  const denied = await deny("accounts.manage");
  if (denied) return denied;
  if (!isRole(input.role)) return refuse("Accès non valide.");
  if (typeof seen?.app_role !== "string" || typeof seen?.username !== "string" || Object.keys(seen).length !== 2) return refuse("Compte non valide.");
  const session = await getSession();
  const admin = createAdminClient();

  const current = await accountRow(admin, id);
  if (!current || current.app_role !== seen.app_role || current.username !== seen.username) return accountClash(admin, id, seen.username);
  const username = input.username === undefined ? current.username : normalizeUsername(input.username);
  const renamed = username !== current.username;
  if (renamed) {
    if (!isValidUsername(username)) return refuse("Identifiant non valide : 3 à 32 caractères, lettres minuscules, chiffres, point, tiret ou tiret bas.");
    const { data: taken } = await admin.from("staff").select("id").eq("username", username).maybeSingle();
    if (taken) return refuse("Cet identifiant est déjà utilisé.");
  }
  if ((current.app_role === "admin" || input.role === "admin") && session?.role !== "admin") return refuse(ADMIN_ONLY);
  if (current.app_role === "admin" && input.role !== "admin") {
    if (id === session?.userId) return refuse("Vous ne pouvez pas retirer votre propre accès administrateur.");
    if ((await otherActiveAdmins(admin, id)) === 0) return refuse("Il doit toujours rester au moins un administrateur actif.");
  }

  const { data: saved, error } = await stillAs(admin.from("staff").update({ app_role: input.role, username }).eq("user_id", id), seen).select("id");
  if (error) return failed("update account", error);
  if (!saved?.length) return accountClash(admin, id, seen.username);
  const undo = async () => {
    const { error: undoError } = await stillAs(admin.from("staff").update({ app_role: seen.app_role, username: seen.username }).eq("user_id", id), { app_role: input.role, username }).select("id");
    if (undoError) console.error("Failed to put the account back after a sign-in error:", undoError);
  };
  if (renamed) {
    const { error: renameError } = await admin.auth.admin.updateUserById(id, { email: authEmail(username), email_confirm: true });
    if (renameError) {
      await undo();
      return failed("rename account", renameError);
    }
  }
  const metaError = await setAppMetadata(admin, id, { role: input.role, username });
  if (metaError) {
    await undo();
    if (renamed) {
      const { error: backError } = await admin.auth.admin.updateUserById(id, { email: authEmail(seen.username), email_confirm: true });
      if (backError) console.error("Failed to put the sign-in address back:", backError);
    }
    return failed("update account role", metaError);
  }
  await record("account.edit", current.id, {
    username,
    role: input.role,
    previous_role: current.app_role,
    ...(renamed ? { previous_username: current.username } : {}),
  });
  return ok({ username });
}

export async function resetAccountPassword(id: string) {
  const denied = await deny("accounts.manage");
  if (denied) return denied;
  const session = await getSession();
  const admin = createAdminClient();
  const current = await accountRow(admin, id);
  if (!current) return refuse("Compte introuvable.");
  if (current.app_role === "admin" && session?.role !== "admin") return refuse(ADMIN_ONLY);
  const renewed = await renewPassword(admin, id);
  if ("error" in renewed) return failed("reset password", renewed.error);
  await record("account.reset_password", current.id, { username: current.username });
  return ok({ temporaryPassword: renewed.password, expiresAt: renewed.expiresAt });
}

export async function setAccountActive(id: string, active: boolean) {
  const denied = await deny("accounts.manage");
  if (denied) return denied;
  const session = await getSession();
  const admin = createAdminClient();
  const current = await accountRow(admin, id);
  if (!current) return refuse("Compte introuvable.");
  if (current.app_role === "admin" && session?.role !== "admin") return refuse(ADMIN_ONLY);
  if (current.approval_requested_at) return refuse("Ce compte attend la validation des RH.");
  if (!active) {
    if (id === session?.userId) return refuse("Vous ne pouvez pas désactiver votre propre compte.");
    if (current.app_role === "admin" && (await otherActiveAdmins(admin, id)) === 0) return refuse("Il doit toujours rester au moins un administrateur actif.");
  }
  const { error } = await admin.auth.admin.updateUserById(id, { ban_duration: active ? "none" : CLOSED });
  if (error) return failed("change account status", error);
  const { count: released } = active
    ? { count: 0 }
    : await admin.from("reclamations").select("id", { count: "exact", head: true }).eq("assigned_staff_id", current.id).in("status", ["OPEN", "ACKNOWLEDGED", "IN_PROGRESS"]);
  const { error: staffError } = await admin.from("staff").update({ is_active: active }).eq("user_id", id);
  if (staffError) return failed("change account status", staffError);
  if (!active) {
    await leaveLiveMeetings(admin, id);
    await notifyRequestsReleased(current.department, released ?? 0);
  }
  await record(active ? "account.enable" : "account.disable", current.id, { username: current.username });
  return ok();
}

const ROOM_TYPES_AT_ONCE = 2000;
const ROOMS_PER_UPDATE = 300;

export type RoomInput = { room_number: string; floor: number; block: string };

const roomQrCode = (number: string, block: string) =>
  `QR-${number}-${createHash("sha256").update(`HOTEL_DOOR_${number}_${block}`).digest("hex").slice(0, 16)}`;

function checkRoom(input: RoomInput) {
  const number = input.room_number.trim();
  const problem = roomNumberProblem(number) ?? floorProblem(input.floor);
  if (problem) return { valid: false as const, refusal: refuse(problem) };
  return { valid: true as const, number, floor: input.floor };
}

export async function createRoom(input: RoomInput) {
  const denied = await deny("rooms.inventory");
  if (denied) return denied;
  const checked = checkRoom(input);
  if (!checked.valid) return checked.refusal;
  const supabase = await db();
  const blockProblem = await blockRefusal(supabase, input.block);
  if (blockProblem) return refuse(blockProblem);
  const { data: taken } = await supabase.from("rooms").select("id").eq("room_number", checked.number).maybeSingle();
  if (taken) return refuse(`La chambre ${checked.number} existe déjà.`);
  const { data, error } = await supabase
    .from("rooms")
    .insert({ room_number: checked.number, floor: checked.floor, block: input.block, is_occupied: false, cleaning_status: "CLEAN", qr_code_hash: roomQrCode(checked.number, input.block) })
    .select("*")
    .single();
  if (error) return failed("create room", error);
  await record("room.create", data.id, { room_number: checked.number, floor: checked.floor, block: input.block });
  revalidateApp();
  return ok(data);
}

export async function createRoomRange(input: RoomRange & { floor: number; block: string }) {
  const denied = await deny("rooms.inventory");
  if (denied) return denied;
  const floor = floorProblem(input.floor);
  if (floor) return refuse(floor);
  const run = rangeNumbers(input);
  if ("problem" in run) return refuse(run.problem);
  const supabase = await db();
  const blockProblem = await blockRefusal(supabase, input.block);
  if (blockProblem) return refuse(blockProblem);

  const { data: existing, error: readError } = await supabase.from("rooms").select("room_number").in("room_number", run.numbers);
  if (readError) return failed("read existing rooms", readError);
  const taken = new Set((existing ?? []).map((r) => r.room_number as string));
  const fresh = run.numbers.filter((n) => !taken.has(n));
  if (!fresh.length) return refuse("Toutes ces chambres existent déjà.");

  const { error } = await supabase
    .from("rooms")
    .insert(fresh.map((n) => ({ room_number: n, floor: input.floor, block: input.block, is_occupied: false, cleaning_status: "CLEAN", qr_code_hash: roomQrCode(n, input.block) })));
  if (error) return failed("create rooms", error);
  await record("room.create_range", null, { floor: input.floor, block: input.block, first: fresh[0], last: fresh[fresh.length - 1], created: fresh.length, skipped: taken.size });
  revalidateApp();
  return ok({ created: fresh.length, skipped: taken.size });
}

export type RoomSeen = RoomInput;

const isRoomSeen = (v: unknown): v is RoomSeen => {
  if (typeof v !== "object" || v === null) return false;
  const s = v as Record<string, unknown>;
  return typeof s.room_number === "string" && Number.isSafeInteger(s.floor) && typeof s.block === "string" && Object.keys(s).length === 3;
};

async function roomInventoryClash(supabase: Db, id: number, seen: RoomSeen) {
  const { data } = await supabase.from("rooms").select("id").eq("id", id).maybeSingle();
  if (!data) return stale(`La chambre ${seen.room_number} a été supprimée entre-temps. Rien n’a été enregistré.`);
  return stale(`La chambre ${seen.room_number} a été modifiée entre-temps. Rien n’a été enregistré : voici sa version à jour.`);
}

export async function updateRoom(id: number, input: RoomInput, seen: RoomSeen) {
  const denied = await deny("rooms.inventory");
  if (denied) return denied;
  if (!isRoomSeen(seen)) return refuse("Chambre non valide.");
  const checked = checkRoom(input);
  if (!checked.valid) return checked.refusal;
  const supabase = await db();
  const blockProblem = await blockRefusal(supabase, input.block, seen.block);
  if (blockProblem) return refuse(blockProblem);
  const { data: taken } = await supabase.from("rooms").select("id").eq("room_number", checked.number).neq("id", id).maybeSingle();
  if (taken) return refuse(`La chambre ${checked.number} existe déjà.`);
  const renumbered = seen.room_number !== checked.number;
  const { data: saved, error } = await stillAs(
    supabase
      .from("rooms")
      .update({ room_number: checked.number, floor: checked.floor, block: input.block, ...(renumbered ? { qr_code_hash: roomQrCode(checked.number, input.block) } : {}) })
      .eq("id", id),
    seen
  ).select("id");
  if (error) return failed("update room", error);
  if (!saved?.length) return roomInventoryClash(supabase, id, seen);
  await record("room.edit", id, { room_number: checked.number, floor: checked.floor, block: input.block });
  revalidateApp();
  return ok();
}

export async function setRoomSidesByParity(on: boolean) {
  const denied = await deny("rooms.inventory");
  if (denied) return denied;
  const hotel = await loadHotel();
  const { error } = await (await db()).from("hotels").update({ room_sides_by_parity: on }).eq("id", hotel.id);
  if (error) return failed("set the room plan", error);
  await record("room.layout", hotel.id, { sides_by_parity: on });
  revalidateApp();
  return ok();
}

const isTypeChange = (v: unknown): v is { id: number; type: RoomType | null } => {
  if (typeof v !== "object" || v === null) return false;
  const { id, type } = v as Record<string, unknown>;
  return Number.isSafeInteger(id) && (type === null || isRoomType(type));
};

export async function setRoomTypes(changes: { id: number; type: RoomType | null }[]) {
  const denied = await deny("rooms.inventory");
  if (denied) return denied;
  if (!Array.isArray(changes) || !changes.length || changes.length > ROOM_TYPES_AT_ONCE || !changes.every(isTypeChange)) return refuse("Types de chambres non valides.");
  const supabase = await db();
  let changed = 0;
  for (const type of [...ROOM_TYPE_ORDER, null]) {
    const ids = changes.filter((c) => c.type === type).map((c) => c.id);
    for (let at = 0; at < ids.length; at += ROOMS_PER_UPDATE) {
      const { data, error } = await supabase.from("rooms").update({ room_type: type }).in("id", ids.slice(at, at + ROOMS_PER_UPDATE)).select("id");
      if (error) return failed("set the room types", error);
      changed += data?.length ?? 0;
    }
  }
  if (!changed) return refuse("Ces chambres n’existent plus.");
  await record("room.types", null, { changed });
  revalidateApp();
  return ok({ changed });
}

export async function deleteRoom(id: number, seen: RoomSeen) {
  const denied = await deny("rooms.inventory");
  if (denied) return denied;
  if (!isRoomSeen(seen)) return refuse("Chambre non valide.");
  const supabase = await db();
  const [{ count: requests }, { count: stays }] = await Promise.all([
    supabase.from("reclamations").select("id", { count: "exact", head: true }).eq("room_id", id),
    supabase.from("residents").select("id", { count: "exact", head: true }).eq("room_id", id),
  ]);
  if (requests || stays)
    return refuse(
      `Cette chambre a ${[requests ? `${requests} requête${requests > 1 ? "s" : ""}` : "", stays ? `${stays} séjour${stays > 1 ? "s" : ""}` : ""].filter(Boolean).join(" et ")} : suppression impossible.`
    );
  const { data: deleted, error } = await stillAs(supabase.from("rooms").delete().eq("id", id), seen).select("id");
  if (error) return failed("delete room", error);
  if (!deleted?.length) return roomInventoryClash(supabase, id, seen);
  await record("room.delete", id, { room_number: seen.room_number });
  revalidateApp();
  return ok();
}

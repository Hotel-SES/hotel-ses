/**
 * Makes demo data coherent and current. Each rule looks for rows that are wrong and
 * fixes only those, so running it again changes nothing. Used by
 * scripts/refresh_demo_data.mjs (existing data) and by scripts/seed_demo_data.mjs
 * (right after generating), so both end in the same state: every employee with an
 * account, a phone, skills and a usual week; every request with its people and its
 * times in order; a couple of recent requests in each person's hands, older ones resolved; a few recent requests waiting to be taken in each team service; guests
 * who have not already left; something in the calendar and in the messaging.
 *
 * Demo data only: it invents phone numbers, picks who took a request, and moves
 * guests' departure dates. Never run it on a hotel's real data.
 */
import { createAccount, giveSignIn, jobAccess, proposeUsername } from "./accounts_lib.mjs";
import { ISSUES } from "./demo_issues_data.mjs";
import { scheduleRows, startingWeek, writeSchedule } from "./schedule_lib.mjs";
import { FIRST_NAMES, LAST_NAMES } from "./tunisian_names_data.mjs";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** The services whose own members take and resolve their requests (lib/workspaces.ts). */
const TEAM_SERVICES = ["TECHNICAL", "HOUSEKEEPING"];
/** Requests nobody has taken yet that each team service keeps, so « À prendre » has work in it. */
const WAITING_PER_SERVICE = 3;
/** Requests in hand that each person keeps; older ones left open are resolved. */
const IN_HAND_PER_PERSON = 2;

const SKILLS = {
  manager: ["operations", "guest relations"],
  receptionist: ["check-in", "languages", "billing"],
  hr_specialist: ["recruitment", "payroll", "scheduling"],
  it_manager: ["accounts", "network", "support"],
  accountant: ["billing", "reporting"],
};
/** Who leads a service, by job, most senior first. */
const SENIOR_JOBS = ["manager", "governance", "chef", "hr_specialist", "it_manager", "accountant", "concierge", "receptionist"];
/** The job preferred for the first employee of a service that has none, when the service has it. */
const FIRST_JOB = { FINANCE_AND_ACCOUNTING: "accountant", HUMAN_RESOURCES: "hr_specialist" };

async function must(label, promise) {
  const { data, error } = await promise;
  if (error) throw new Error(`${label}: ${error.message}`);
  return data;
}
async function all(db, table, columns) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const page = await must(`read ${table}`, db.from(table).select(columns).order("id").range(from, from + 999));
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}
const iso = (t) => new Date(t).toISOString();
/** A number that depends only on the row, so the same row always gets the same pick. */
const stable = (id, salt = 0) => Math.abs(Math.imul(id * 2654435761 + salt * 40503, 2246822519) >>> 0);
const pickStable = (list, id, salt = 0) => list[stable(id, salt) % list.length];

export async function refreshDemoData(db, log = console.log) {
  const report = {};
  const count = (key, n = 1) => (report[key] = (report[key] ?? 0) + n);

  /* ───────────── people ───────────── */
  const STAFF_COLUMNS = "id, full_name, role, department, phone_number, skill_tags, user_id, username, app_role";
  let staff = await all(db, "staff", STAFF_COLUMNS);
  // every employee has an account (a password nobody knows: the IT manager resets it to hand one over)
  const usernames = new Set(staff.map((s) => s.username).filter(Boolean));
  for (const person of staff.filter((s) => !s.user_id && s.full_name !== "Ancien collaborateur")) {
    const username = proposeUsername(person.full_name, usernames);
    const result = await giveSignIn(db, { staffId: person.id, username, role: await jobAccess(db, person.role), displayName: person.full_name });
    if (!result.created) throw new Error(`account for ${person.full_name}: ${result.reason}`);
    usernames.add(username);
    count("employees given their account");
  }
  if (report["employees given their account"]) staff = await all(db, "staff", STAFF_COLUMNS);
  const scheduled = new Set((await must("read hours", db.from("work_schedule").select("staff_id"))).map((r) => r.staff_id));
  for (const [index, person] of staff.entries()) {
    const patch = {};
    if (!person.phone_number) patch.phone_number = `+216 ${20 + (stable(person.id, 1) % 79)} ${100 + (stable(person.id, 2) % 900)} ${100 + (stable(person.id, 3) % 900)}`;
    if (!person.skill_tags?.length && SKILLS[person.role]) patch.skill_tags = SKILLS[person.role];
    if (Object.keys(patch).length) {
      await must(`complete ${person.full_name}`, db.from("staff").update(patch).eq("id", person.id));
      count("employees completed (phone, skills)");
    }
    if (!scheduled.has(person.id) && person.full_name !== "Ancien collaborateur") {
      await writeSchedule(db, scheduleRows(person.id, startingWeek(index, person.role)));
      count("employees given a usual week");
    }
  }

  /* ───────────── services ───────────── */
  const services = await must("read services", db.from("departments").select("id, code, name, head_of_department"));
  const jobs = await must("read jobs", db.from("list_items").select("department, code, position").eq("list", "job").is("archived_at", null).order("position"));
  for (const service of services) {
    let members = staff.filter((s) => s.department === service.code);
    if (members.length === 0) {
      // a service with a head named but nobody in it: the head becomes its first employee
      const name = service.head_of_department && !staff.some((s) => s.full_name === service.head_of_department) ? service.head_of_department : null;
      if (!name) continue;
      // only a job of the service itself (Configuration); a service with none stays empty
      const own = jobs.filter((j) => j.department === service.code).map((j) => j.code);
      const job = own.includes(FIRST_JOB[service.code]) ? FIRST_JOB[service.code] : own[0];
      if (!job) {
        count("services left empty (no job of theirs in Configuration)");
        continue;
      }
      const result = await createAccount(db, { role: await jobAccess(db, job), displayName: name, job, department: service.code });
      if (!result.created) throw new Error(`first employee of ${service.code}: ${result.reason}`);
      count("services given their first employee");
      staff = await all(db, "staff", STAFF_COLUMNS);
      members = staff.filter((s) => s.department === service.code);
    }
    if (!members.some((s) => s.full_name === service.head_of_department)) {
      const head = [...members].sort((a, b) => (SENIOR_JOBS.indexOf(a.role) + 99) % 99 - (SENIOR_JOBS.indexOf(b.role) + 99) % 99 || a.id - b.id)[0];
      await must(`head of ${service.code}`, db.from("departments").update({ head_of_department: head.full_name, updated_at: iso(Date.now()) }).eq("id", service.id));
      count("service heads set to an employee of the service");
    }
  }
  // (employees added just above have no phone, skills or hours yet)
  if (report["services given their first employee"]) {
    const again = await refreshPeopleOnly(db, staff);
    for (const [key, n] of Object.entries(again)) count(key, n);
  }

  /* ───────────── requests ───────────── */
  const byService = new Map();
  for (const person of staff) byService.set(person.department, [...(byService.get(person.department) ?? []), person]);
  const staffById = new Map(staff.map((s) => [s.id, s]));
  const frontDesk = byService.get("RECEPTION") ?? [];
  const guests = await all(db, "residents", "id, room_id, check_in_date, check_out_date, status");
  const guestsByRoom = new Map();
  for (const guest of guests) guestsByRoom.set(guest.room_id, [...(guestsByRoom.get(guest.room_id) ?? []), guest]);
  const now = Date.now();

  // work in hand: each person keeps their newest few, from today; what was left open before is done
  {
    const stale = await must(
      "read requests in hand",
      db.from("reclamations").select("id, room_id, assigned_staff_id, created_at").neq("status", "RESOLVED").not("assigned_staff_id", "is", null).lt("created_at", iso(now - DAY)).order("created_at", { ascending: false }).order("id", { ascending: false }),
    );
    const recentIn = await must("read recent requests in hand", db.from("reclamations").select("assigned_staff_id").neq("status", "RESOLVED").not("assigned_staff_id", "is", null).gte("created_at", iso(now - DAY)));
    const kept = new Map();
    for (const r of recentIn) kept.set(r.assigned_staff_id, (kept.get(r.assigned_staff_id) ?? 0) + 1);
    for (const r of stale) {
      const n = kept.get(r.assigned_staff_id) ?? 0;
      if (n < IN_HAND_PER_PERSON) {
        kept.set(r.assigned_staff_id, n + 1);
        const created = now - (90 + n * 70 + (stable(r.id, 19) % 30)) * MINUTE;
        const guest = guests.find((g) => g.room_id === r.room_id && g.status === "ACTIVE");
        // (taken is set again below, after the new creation time)
        await must(`request ${r.id}`, db.from("reclamations").update({ created_at: iso(created), sla_deadline: iso(created + 30 * MINUTE), acknowledged_at: null, resident_id: guest?.id ?? null }).eq("id", r.id));
        count("requests in hand: brought to today");
      } else {
        const created = Date.parse(r.created_at);
        await must(`request ${r.id}`, db.from("reclamations").update({ status: "RESOLVED", resolved_at: iso(Math.min(created + (20 + (stable(r.id, 3) % 70)) * MINUTE, now - MINUTE)) }).eq("id", r.id));
        count("requests in hand: old ones resolved");
      }
    }
  }

  const requests = await all(db, "reclamations", "id, room_id, resident_id, created_by_staff_id, assigned_staff_id, acknowledged_by_staff_id, resolved_by_staff_id, department, status, created_at, acknowledged_at, resolved_at, sla_deadline");
  for (const r of requests) {
    const patch = {};
    const team = byService.get(r.department) ?? [];
    const created = Date.parse(r.created_at);

    // someone at the front desk wrote it down
    let author = r.created_by_staff_id;
    if (!author && frontDesk.length) author = patch.created_by_staff_id = pickStable(frontDesk, r.id, 1).id;

    // someone of the request's own service has it, once it is past "open"
    let assignee = r.assigned_staff_id;
    const outside = assignee && staffById.get(assignee)?.department !== r.department;
    if (team.length && (outside || (!assignee && r.status !== "OPEN"))) assignee = patch.assigned_staff_id = pickStable(team, r.id, 2).id;

    // created, then taken, then resolved, in that order
    let taken = r.acknowledged_at ? Date.parse(r.acknowledged_at) : null;
    let resolved = r.resolved_at ? Date.parse(r.resolved_at) : null;
    if (r.status !== "OPEN") {
      if (resolved !== null && resolved <= created) resolved = Math.min(created + (20 + (stable(r.id, 3) % 70)) * MINUTE, now - MINUTE);
      const latest = resolved ?? now;
      if (taken === null || taken <= created || taken >= latest) taken = created + Math.max(MINUTE, Math.round((latest - created) * (0.15 + (stable(r.id, 4) % 25) / 100)));
      if (iso(taken) !== (r.acknowledged_at && iso(Date.parse(r.acknowledged_at)))) patch.acknowledged_at = iso(taken);
      if (resolved !== null && iso(resolved) !== iso(Date.parse(r.resolved_at))) patch.resolved_at = iso(resolved);
    }

    // who clicked: the team member for the two team services, the front desk for the others
    const clicker = TEAM_SERVICES.includes(r.department) ? assignee ?? author : author ?? assignee;
    if (taken !== null && !r.acknowledged_by_staff_id && clicker) patch.acknowledged_by_staff_id = clicker;
    if (resolved !== null && !r.resolved_by_staff_id && clicker) patch.resolved_by_staff_id = clicker;

    // 30 minutes to react, counted from when it was created
    if (!r.sla_deadline || Math.abs(Date.parse(r.sla_deadline) - (created + 30 * MINUTE)) > MINUTE) patch.sla_deadline = iso(created + 30 * MINUTE);

    // the guest who was staying in that room at the time; for an old request with nobody
    // on file, a guest who has since left (a stay of a few days around the request)
    if (!r.resident_id) {
      let guest = (guestsByRoom.get(r.room_id) ?? []).find((g) => Date.parse(g.check_in_date) <= created && (g.check_out_date ? Date.parse(g.check_out_date) : now) >= created);
      const arrival = created - (1 + (stable(r.id, 6) % 4)) * DAY;
      const departure = created + (1 + (stable(r.id, 7) % 5)) * DAY;
      if (!guest && departure < now) {
        const row = {
          room_id: r.room_id,
          first_name: pickStable(FIRST_NAMES, r.id, 8),
          last_name: pickStable(LAST_NAMES, r.id, 9),
          phone_number: stable(r.id, 10) % 10 < 7 ? `+216 ${20 + (stable(r.id, 11) % 79)} ${100 + (stable(r.id, 12) % 900)} ${100 + (stable(r.id, 13) % 900)}` : null,
          check_in_date: iso(arrival),
          check_out_date: iso(departure),
          status: "CHECKED_OUT",
        };
        guest = await must("add past guest", db.from("residents").insert(row).select("id, room_id, check_in_date, check_out_date, status").single());
        guestsByRoom.set(r.room_id, [...(guestsByRoom.get(r.room_id) ?? []), guest]);
        count("guests: past stays added");
      }
      if (guest) patch.resident_id = guest.id;
    }

    if (Object.keys(patch).length) {
      await must(`request ${r.id}`, db.from("reclamations").update(patch).eq("id", r.id));
      for (const key of Object.keys(patch)) count(`requests: ${key} set`);
    }
  }

  /* ───────────── stays: a request falls within its guest's stay, and stays in a room follow one another ───────────── */
  {
    const HOURS = 60 * MINUTE;
    const stays = await all(db, "residents", "id, room_id, check_in_date, check_out_date, status");
    const linked = await all(db, "reclamations", "id, room_id, resident_id, created_at");
    const stayById = new Map(stays.map((g) => [g.id, { ...g, from: Date.parse(g.check_in_date), to: g.check_out_date ? Date.parse(g.check_out_date) : Infinity, requests: [] }]));
    for (const r of linked) stayById.get(r.resident_id)?.requests.push({ id: r.id, at: Date.parse(r.created_at) });
    const changed = new Set();
    const moved = new Map(); // request id -> guest id
    const removed = new Set();
    const give = (request, to) => {
      to.requests.push(request);
      moved.set(request.id, to.id);
    };

    // the stay covers the requests made during it
    for (const stay of stayById.values()) {
      for (const request of stay.requests) {
        if (request.at < stay.from) (stay.from = request.at - 2 * HOURS), changed.add(stay.id);
        if (request.at > stay.to) (stay.to = request.at + 2 * HOURS), changed.add(stay.id);
      }
    }
    // in each room, a guest who has left does not overlap the next one
    const byRoom = new Map();
    for (const stay of stayById.values()) byRoom.set(stay.room_id, [...(byRoom.get(stay.room_id) ?? []), stay]);
    for (const list of byRoom.values()) {
      list.sort((a, b) => a.from - b.from || a.id - b.id);
      for (let i = 0; i < list.length - 1; ) {
        const a = list[i];
        const b = list[i + 1];
        if (a.status !== "CHECKED_OUT" || a.to <= b.from) {
          i++;
          continue;
        }
        if (b.status === "CHECKED_OUT") {
          // two past stays on top of each other were one stay: keep the first
          a.to = Math.max(a.to, b.to);
          for (const request of b.requests) give(request, a);
          changed.add(a.id);
          removed.add(b.id);
          list.splice(i + 1, 1);
          continue;
        }
        // a past stay running into a current one: it ended before the current guest arrived
        const late = a.requests.filter((request) => request.at >= b.from);
        a.requests = a.requests.filter((request) => request.at < b.from);
        for (const request of late) give(request, b);
        a.to = b.from - 2 * HOURS;
        if (a.to <= a.from) a.from = a.to - DAY;
        changed.add(a.id);
        i++;
      }
    }
    for (const [requestId, guestId] of moved) await must(`request ${requestId}`, db.from("reclamations").update({ resident_id: guestId }).eq("id", requestId));
    for (const id of removed) await must(`guest ${id}`, db.from("residents").delete().eq("id", id));
    for (const id of changed) {
      if (removed.has(id)) continue;
      const stay = stayById.get(id);
      await must(`guest ${id}`, db.from("residents").update({ check_in_date: iso(stay.from), ...(Number.isFinite(stay.to) ? { check_out_date: iso(stay.to) } : {}) }).eq("id", id));
    }
    if (changed.size - [...changed].filter((id) => removed.has(id)).length) count("guests: stays adjusted", changed.size - [...changed].filter((id) => removed.has(id)).length);
    if (removed.size) count("guests: duplicate past stays merged", removed.size);
    // the list read earlier is stale for the rule below
    guests.length = 0;
    guests.push(...(await all(db, "residents", "id, room_id, check_in_date, check_out_date, status")));
  }

  /* ───────────── guests: nobody "staying" has already left ───────────── */
  const hotelDay = new Date(now + 60 * MINUTE); // Africa/Tunis is UTC+1 all year
  const todayAtEleven = Date.UTC(hotelDay.getUTCFullYear(), hotelDay.getUTCMonth(), hotelDay.getUTCDate(), 10, 0); // 11:00 at the hotel
  for (const guest of guests.filter((g) => g.status === "ACTIVE" && g.check_out_date && Date.parse(g.check_out_date) < now)) {
    await must(`guest ${guest.id}`, db.from("residents").update({ check_out_date: iso(todayAtEleven + (1 + (stable(guest.id, 5) % 6)) * DAY) }).eq("id", guest.id));
    count("guests: departure moved to the coming days");
  }

  /* ───────────── requests waiting to be taken: each team service has a few recent ones ───────────── */
  {
    const problems = await must("read problems", db.from("list_items").select("department, code").eq("list", "problem").is("archived_at", null));
    const staying = guests.filter((g) => g.status === "ACTIVE");
    const waiting = await must(
      "read waiting requests",
      db.from("reclamations").select("id, department, created_at").eq("status", "OPEN").is("assigned_staff_id", null).in("department", TEAM_SERVICES).order("id"),
    );
    // created in the last few hours, spread out, the newest first in line
    const recent = (n, id) => now - (25 + n * 55 + (stable(id, 14) % 20)) * MINUTE;
    for (const department of TEAM_SERVICES) {
      const mine = waiting.filter((r) => r.department === department);
      // waiting since an earlier demonstration: it came in a few hours ago
      for (const [n, r] of mine.entries()) {
        if (Date.parse(r.created_at) >= now - DAY) continue;
        const created = recent(n, r.id);
        await must(`request ${r.id}`, db.from("reclamations").update({ created_at: iso(created), sla_deadline: iso(created + 30 * MINUTE) }).eq("id", r.id));
        count("requests waiting: brought to today");
      }
      const issues = (ISSUES[department] ?? []).filter(([code]) => problems.some((p) => p.department === department && p.code === code));
      if (!issues.length || !staying.length) continue;
      for (let n = mine.length; n < WAITING_PER_SERVICE; n++) {
        const seed = Math.floor(now / DAY) * 10 + n + (department === "TECHNICAL" ? 0 : 5);
        // a different problem for each one, rotating from day to day
        const [category, details] = issues[(Math.floor(now / DAY) + n) % issues.length];
        const guest = pickStable(staying, seed, 16);
        const created = recent(n, seed);
        await must(
          `add waiting request (${department})`,
          db.from("reclamations").insert({
            room_id: guest.room_id,
            resident_id: guest.id,
            created_by_staff_id: frontDesk.length ? pickStable(frontDesk, seed, 17).id : null,
            assigned_staff_id: null,
            department,
            category,
            description: pickStable(details, seed, 18),
            priority: n === 0 ? "HIGH" : "STANDARD",
            status: "OPEN",
            created_at: iso(created),
            is_confidential: false,
            sla_deadline: iso(created + 30 * MINUTE),
          }),
        );
        count("requests waiting: added");
      }
    }
  }

  /* ───────────── calendar: a few absences and worked hours to look at ───────────── */
  const { count: absences } = await db.from("absences").select("id", { count: "exact", head: true });
  if (!absences) {
    const today = iso(todayAtEleven).slice(0, 10);
    const day = (offset) => iso(todayAtEleven + offset * DAY).slice(0, 10);
    const someone = (service, n) => (byService.get(service) ?? [])[n]?.id;
    const rows = [
      { staff_id: someone("HOUSEKEEPING", 3), starts_on: today, ends_on: day(1), kind: "sick", note: null },
      { staff_id: someone("FOOD_AND_BEVERAGE", 1), starts_on: day(2), ends_on: day(6), kind: "leave", note: "Congé annuel" },
      { staff_id: someone("TECHNICAL", 2), starts_on: day(4), ends_on: day(4), kind: "other", note: "Formation sécurité incendie" },
    ].filter((a) => a.staff_id);
    if (rows.length) {
      await must("add absences", db.from("absences").insert(rows));
      count("calendar: absences added", rows.length);
    }
  }
  const { count: days } = await db.from("shift_entries").select("id", { count: "exact", head: true });
  if ((days ?? 0) < 5) {
    const yesterday = iso(todayAtEleven - DAY).slice(0, 10);
    const weekday = new Date(`${yesterday}T00:00:00Z`).getUTCDay() || 7;
    const usual = await must("read usual hours", db.from("work_schedule").select("staff_id, start_time, end_time").eq("weekday", weekday).order("staff_id").limit(40));
    const addMinutes = (time, minutes) => {
      const [h, m] = time.split(":").map(Number);
      const total = (((h * 60 + m + minutes) % 1440) + 1440) % 1440;
      return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
    };
    // most people did their hours; a few stayed late or left early
    const drift = [0, 0, 30, 0, -15, 0, 45, 0, 0, 15];
    const rows = usual.slice(0, 10).map((u, i) => ({ staff_id: u.staff_id, work_date: yesterday, actual_start: u.start_time.slice(0, 5), actual_end: addMinutes(u.end_time, drift[i]), note: drift[i] > 30 ? "A terminé une intervention" : null }));
    if (rows.length) {
      await must("add worked hours", db.from("shift_entries").upsert(rows, { onConflict: "staff_id,work_date" }));
      count("calendar: worked days added", rows.length);
    }
  }

  /* ───────────── messaging: three groups with a few messages ───────────── */
  // (they were channels until 08/12/2026; the hotel-wide one belongs to no service)
  const { count: groups } = await db.from("conversations").select("id", { count: "exact", head: true }).eq("kind", "group").eq("name", "Annonces");
  if (!groups) {
    const withAccount = staff.filter((s) => s.user_id);
    const lead = withAccount.find((s) => s.app_role === "gm") ?? withAccount[0];
    const hr = withAccount.find((s) => s.app_role === "rh") ?? lead;
    const group = async (row, members, lines) => {
      if (!lead || members.length === 0) return;
      const created = await must(`create group ${row.name}`, db.from("conversations").insert({ kind: "group", created_by_staff_id: lead.id, ...row }).select("id").single());
      await must("add members", db.from("conversation_members").insert(members.map((m) => ({ conversation_id: created.id, staff_id: m.id, is_owner: m.id === lead.id }))));
      const start = now - lines.length * 47 * MINUTE - 3 * 60 * MINUTE;
      for (const [i, [sender, body]] of lines.entries()) {
        if (!sender) continue;
        await must("add message", db.from("messages").insert({ conversation_id: created.id, sender_staff_id: sender.id, sender_name: sender.full_name, body, created_at: iso(start + i * 47 * MINUTE) }));
      }
      count("messaging: groups added");
    };
    const tech = (byService.get("TECHNICAL") ?? []).filter((s) => s.user_id);
    const rooms = (byService.get("HOUSEKEEPING") ?? []).filter((s) => s.user_id);
    const governess = rooms.find((s) => s.role === "governance") ?? rooms[0];
    await group({ name: "Annonces" }, withAccount, [
      [lead, "Bienvenue sur la messagerie de l’hôtel. Les annonces qui concernent tout le monde sont publiées ici."],
      [hr, "Les horaires de la semaine prochaine sont dans le calendrier. Vérifiez les vôtres et signalez toute erreur aux ressources humaines."],
      [lead, "Rappel : réunion des responsables de service demain à 9 h."],
    ]);
    await group({ name: "Service technique", department: "TECHNICAL" }, tech, [
      [tech[0], "La climatisation de la 3007 est réparée, il fallait remplacer le condensateur."],
      [tech[1], "Bien reçu. Je prends la fuite signalée au premier étage après la pause."],
      [tech[2], "Qui a la clé du local technique du deuxième ?"],
      [tech[0], "C’est moi, je la remets au poste à 15 h."],
    ]);
    await group({ name: "Gouvernance", department: "HOUSEKEEPING" }, rooms, [
      [governess, "Bonjour à toutes et à tous. Priorité ce matin : les départs du bloc A, premier étage."],
      [rooms.find((s) => s.id !== governess?.id), "Premier étage terminé, il reste une chambre à contrôler."],
      [governess, "Merci, je passe la contrôler dans dix minutes."],
    ]);
  }

  for (const [key, n] of Object.entries(report)) log(`  ${key}: ${n}`);
  if (Object.keys(report).length === 0) log("  nothing to fix: the demo data is coherent.");
  return report;
}

/** Phone, skills and usual week for whoever lacks them (used after adding employees). */
async function refreshPeopleOnly(db, staff) {
  const done = {};
  const scheduled = new Set((await must("read hours", db.from("work_schedule").select("staff_id"))).map((r) => r.staff_id));
  for (const [index, person] of staff.entries()) {
    const patch = {};
    if (!person.phone_number) patch.phone_number = `+216 ${20 + (stable(person.id, 1) % 79)} ${100 + (stable(person.id, 2) % 900)} ${100 + (stable(person.id, 3) % 900)}`;
    if (!person.skill_tags?.length && SKILLS[person.role]) patch.skill_tags = SKILLS[person.role];
    if (Object.keys(patch).length) {
      await must(`complete ${person.full_name}`, db.from("staff").update(patch).eq("id", person.id));
      done["employees completed (phone, skills)"] = (done["employees completed (phone, skills)"] ?? 0) + 1;
    }
    if (!scheduled.has(person.id) && person.full_name !== "Ancien collaborateur") {
      await writeSchedule(db, scheduleRows(person.id, startingWeek(index, person.role)));
      done["employees given a usual week"] = (done["employees given a usual week"] ?? 0) + 1;
    }
  }
  return done;
}

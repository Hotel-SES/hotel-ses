# MAHO

**Managed Assistant for Hotel Operations**

The name also echoes the Japanese *mahō* (魔法), "magic": MAHO is meant as the magic solution to a hotel's paperwork, extra costs and communication problems, and it gives everyone better, instant visibility of what is happening.

MAHO brings a hotel's daily work into one app: rooms, guest requests, staff, schedules and messages. The front desk, housekeeping, the technical team, HR and management all see the same information, live, on a phone or a computer. The app is in French and is made for Hôtel Méditerranée Thalasso Golf Hammamet (340 rooms).

## What it does

- **Rooms**: which rooms are occupied, to clean, being cleaned, to inspect, ready or out of service, floor by floor.
- **Requests**: guest complaints, repairs and housekeeping requests go to the right service, with a priority, a deadline and photos. A late request alerts the head of the service, then management.
- **Guest services**: a cake, flowers, a VIP welcome. Reception asks with a time and a note, housekeeping prepares it and answers with a photo, and management sees the result.
- **Team workspaces**: each service that receives requests sees what is waiting, takes it on and notes what was done.
- **Schedules**: the usual week, changes on a given day, hours worked and absences, for every service.
- **Calendar**: events for the hotel or one service, marketing publications and personal reminders.
- **Messages and meetings**: direct messages, groups (one per service is kept up to date automatically) and video meetings.
- **Alerts**: in the app, and on the phone once allowed.
- **Reports**: the most reported problems, response times and room occupancy, exported as PDF or Excel.
- **Floor report**: housekeeping fills in the daily report for reception on screen, signs it, and prints it on one A4 page.
- **Lost property**: where each item was found, where it is kept, and who took it back.
- **Activity log**: who did what, and when.

## Who uses it

| Team | What they get by default |
| --- | --- |
| Reception | Guest check-in forms, arrivals and departures, the room plan, requests, reports |
| Housekeeping | Rooms to clean, their requests, faults to report, rooms to take out of service |
| Technical team | Repairs to take on and close |
| Other services | Their own requests, if the service receives any |
| Human resources | Staff, schedules, absences, reports |
| Management | The dashboard, rooms, requests, reports and the activity log |
| Marketing | The publication calendar, and problems found in guest reviews |
| IT manager | Accounts, settings and the activity log |

Everyone has a personal account, with messages and a calendar. The administrator has access to everything and decides what each role can do.

## Data model

41 tables. Solid lines are links the database enforces; dotted lines match by code. Only the main columns are shown. `residents` holds the stays: an arrival opens one, a departure closes it, and room occupancy is counted from them. Name and phone are optional. `room_moves` records each time a guest changes room during a stay: the two rooms, the cause, and whether the room left behind was used and so needs cleaning. `guest_checkins` holds the forms guests fill in on their phone from the QR code at reception: identity, signature and a short code, one row per adult. Reception checks the ID and confirms before a room changes, and a form is erased six months after departure, or after two days if never confirmed. `reclamations` holds complaints, repairs and housekeeping requests alike. `guest_services` holds what guests ask to have prepared in a room, with the time it is due and whether the guest is a VIP. It is ready only once it has a photo, and it follows the guests if they change room. `floor_reports` holds the report housekeeping signs for reception each day. A signed version never changes: a correction adds a version. `shower_turns` lends a clean room to a guest who has already left theirs, and sends it back to cleaning when the time is over. `lost_items` keeps found property until someone notes who took it back.

### Rooms and requests

```mermaid
erDiagram
  rooms ||--o{ residents : "hosts"
  rooms ||--o{ room_moves : "left, joined"
  residents |o--o{ room_moves : "moved by"
  rooms |o--o{ reclamations : "has"
  residents |o--o{ guest_checkins : "identified by"
  rooms |o--o{ guest_checkins : "given to"
  residents |o--o{ reclamations : "reports"
  staff |o--o{ reclamations : "creates, handles"
  departments ||..o{ reclamations : "receives"
  list_items |o..o{ reclamations : "names the problem"
  reclamations ||--o{ reclamation_photos : "shows"
  reclamations ||--o{ request_notes : "explains"
  rooms ||--o{ guest_services : "prepared in"
  residents |o--o{ guest_services : "asks for"
  staff |o--o{ guest_services : "asks, prepares"
  list_items |o..o{ guest_services : "names the service"
  guest_services ||--o{ guest_service_photos : "proved by"
  staff |o--o{ floor_reports : "signs"
  floor_reports ||..o{ shower_turns : "lends a shower"
  rooms ||--o{ shower_turns : "is lent"
  staff |o--o{ lost_items : "finds, returns"

  rooms {
    bigint id PK
    text room_number
    int floor
    text block
    bool is_occupied
    text cleaning_status
    int adult_count
    int child_count
    timestamptz out_of_service_at
  }

  residents {
    bigint id PK
    bigint room_id FK
    text first_name
    text last_name
    text phone_number
    timestamptz check_in_date
    timestamptz check_out_date
    text status
  }

  room_moves {
    bigint id PK
    bigint from_room_id FK
    bigint to_room_id FK
    bigint resident_id FK
    text cause
    bool was_used
    timestamptz moved_at
    timestamptz closed_at
  }

  guest_checkins {
    bigint id PK
    uuid party_id
    text code
    text status
    text last_name
    text first_name
    text document_number
    bigint room_id FK
    bigint resident_id FK
  }

  reclamations {
    bigint id PK
    bigint room_id FK
    bigint resident_id FK
    text department
    text category
    text description
    text priority
    text status
    bigint created_by_staff_id FK
    bigint assigned_staff_id FK
    bigint resolved_by_staff_id FK
    timestamptz created_at
    timestamptz sla_deadline
    timestamptz resolved_at
    text resolution_note
  }

  reclamation_photos {
    bigint id PK
    bigint reclamation_id FK
    text kind
    text path
  }

  guest_services {
    bigint id PK
    bigint room_id FK
    bigint resident_id FK
    text type
    text guest_level
    text note
    timestamptz due_at
    text status
    timestamptz closed_at
    text done_note
  }

  guest_service_photos {
    bigint id PK
    bigint service_id FK
    text path
  }

  floor_reports {
    bigint id PK
    date day
    int version
    text status
    jsonb content
    timestamptz signed_at
  }

  shower_turns {
    bigint room_id PK
    timestamptz ends_at PK
    date day
    timestamptz closed_at
  }

  lost_items {
    bigint id PK
    text object
    text found_where
    text left_where
    date reported_on
    timestamptz returned_at
    text returned_to
  }

  request_notes {
    bigint id PK
    bigint reclamation_id FK
    text body
    timestamptz edited_at
  }

  departments {
    bigint id PK
    text code
    text name
    bool receives_requests
  }

  list_items {
    bigint id PK
    text list
    text department
    text code
    text label
    int resolve_minutes
  }

  staff {
    bigint id PK
    text full_name
  }
```

### Staff and schedules

```mermaid
erDiagram
  departments ||..o{ staff : "groups"
  staff ||--o{ work_schedule : "usual week"
  staff ||--o{ shift_entries : "dated days"
  staff ||--o{ absences : "takes"

  staff {
    bigint id PK
    text full_name
    text role
    text department
    text phone_number
    text username
    text app_role
    bool is_supervisor
    bool is_active
  }

  departments {
    bigint id PK
    text code
    text name
  }

  work_schedule {
    bigint staff_id FK
    int weekday
    time start_time
    time end_time
  }

  shift_entries {
    bigint id PK
    bigint staff_id FK
    date work_date
    bool is_day_off
    time planned_start
    time planned_end
    time actual_start
    time actual_end
  }

  absences {
    bigint id PK
    bigint staff_id FK
    date starts_on
    date ends_on
    text kind
  }
```

### Messages, meetings and calendar

```mermaid
erDiagram
  staff ||--o{ conversation_members : "joins"
  conversations ||--o{ conversation_members : "has"
  conversations ||--o{ messages : "contains"
  staff |o--o{ messages : "sends"
  messages ||--o{ message_attachments : "carries"
  conversations ||--o{ meetings : "holds"
  calendar_events |o--o{ meetings : "plans"
  staff |o--o{ calendar_events : "creates"
  staff ||--o{ reminders : "gets"
  calendar_events |o--o{ reminders : "recalls"

  staff {
    bigint id PK
    text full_name
  }

  conversations {
    bigint id PK
    text kind
    text name
    text department
  }

  conversation_members {
    bigint conversation_id FK
    bigint staff_id FK
    timestamptz last_read_at
    bool muted
  }

  messages {
    bigint id PK
    bigint conversation_id FK
    bigint sender_staff_id FK
    text body
    timestamptz created_at
  }

  message_attachments {
    bigint id PK
    bigint message_id FK
    text name
    text mime_type
  }

  meetings {
    bigint id PK
    bigint conversation_id FK
    bigint event_id FK
    timestamptz started_at
    timestamptz ended_at
  }

  calendar_events {
    bigint id PK
    text layer
    text department
    text title
    timestamptz starts_at
    timestamptz ends_at
    jsonb recurrence
  }

  reminders {
    bigint id PK
    bigint staff_id FK
    bigint event_id FK
    text title
    timestamptz remind_at
  }
```

### The other tables

| Area | Tables |
| --- | --- |
| The hotel and access | `hotels`: the hotel's name, logo and deadlines; the main tables all carry its `hotel_id`<br>`role_capabilities`: what each role may do<br>`activity_log`: who did what, and when; written by the server alone, never changed |
| Guest forms | `guest_checkin_senders`: connections that sent a form in the last minutes, as codes, to stop floods |
| Alerts | `notifications`: the bell in the app<br>`push_subscriptions`: the devices that receive alerts<br>`push_outbox`: alerts waiting to be sent |
| Messages | `message_reactions`: emoji reactions<br>`message_revisions`: earlier versions of edited and deleted messages<br>`conversation_viewers`: who has a conversation open now |
| Meetings | `meeting_people`: who joined<br>`meeting_rings`: planned meetings that have rung |
| Calendar | `calendar_event_people`: people concerned<br>`calendar_event_departments`: services concerned<br>`calendar_event_rappels`: when to remind them<br>`calendar_rappel_sends`: reminders already sent<br>`calendar_event_exceptions`: dates removed from a repeated event |

## Getting started

Built with Next.js, React, TypeScript and Supabase. You need Node.js 20.9 or newer, a Supabase project and the Supabase CLI.

```bash
git clone https://github.com/maho-software/maho.git
cd maho
npm install
cp .env.example .env.local   # then fill in the values
```

For a new database, run these files in the Supabase SQL editor, in this order:

1. `supabase/hotel_rooms.sql`
2. `supabase/migrations_roles_upgrade.sql`
3. `supabase/migrations_department_crud.sql`
4. `supabase/migrations_expand_departments.sql`
5. `supabase/migrations_accounts.sql`
6. `supabase/migrations_realtime.sql`

Then link the project and apply the rest. Run `supabase/defaults.sql` in the SQL editor before creating the first administrator.

```bash
supabase link --project-ref <ref>
supabase db push
```

```bash
npm run account:create -- --role admin --name "Prénom Nom"
npm run dev                  # http://localhost:3000
```

## License

Proprietary software, © MAHO. Third-party licenses are listed in [LICENSES.md](LICENSES.md), and the changes in each version in the [changelog](CHANGELOG.md).

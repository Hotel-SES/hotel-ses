# MAHO

**Managed Assistant for Hotel Operations**

The name also echoes the Japanese *mahō* (魔法), "magic": MAHO is meant as the magic solution to a hotel's paperwork, extra costs and communication problems, and it gives everyone better, instant visibility of what is happening.

MAHO brings a hotel's daily work into one app: rooms, guest requests, staff, schedules and messages. The front desk, housekeeping, the technical team, HR and management all see the same information, live, on a phone or a computer. The app is in French and is made for Hôtel Méditerranée Thalasso Golf Hammamet (340 rooms).

## What it does

- **Rooms**: see at a glance which rooms are occupied, clean, being cleaned or out of service.
- **Guest requests**: a complaint, a repair or a housekeeping request goes to the right service, with a deadline, photos and a record of what was done. Late requests alert management.
- **Team workspaces**: each service sees what is waiting, who is on it and what comes next.
- **Schedules**: working hours, days off and absences for every service.
- **Calendar**: hotel events, service events, marketing publications and personal reminders.
- **Messages and meetings**: direct messages, a group for each service and video meetings.
- **Reports**: the most reported problems, response times and room occupancy, ready to export as PDF or Excel.
- **Activity log**: who did what, and when.

## Who uses it

| Team | What they get |
| --- | --- |
| Reception | Arrivals and departures, the room plan, guest requests |
| Housekeeping | Rooms to clean, requests to handle, faults to report |
| Technical team | Repairs to take on and close |
| Human resources | Staff, schedules and absences |
| Management | An overview of the hotel, and its reports |
| Marketing | The publication calendar, and problems found in guest reviews |
| IT manager | Accounts and the app's settings |

Everyone has a personal account and sees only what their job needs. The administrator decides who can do what.

## Data model

The main tables and how they connect:

```mermaid
erDiagram
  rooms ||--o{ residents : hosts
  rooms |o--o{ reclamations : has
  departments ||..o{ staff : groups
  departments ||..o{ reclamations : receives
  staff |o--o{ reclamations : "creates, handles"
  staff ||--o{ work_schedule : works
  staff ||--o{ absences : takes
  conversations ||--o{ messages : contains
  staff |o--o{ messages : sends

  rooms {
    text room_number
    int floor
    text block
    bool is_occupied
    text cleaning_status
  }
  residents {
    text first_name
    text last_name
  }
  reclamations {
    text department
    text category
    text priority
    text status
    timestamptz created_at
    timestamptz resolved_at
  }
  departments {
    text code
    text name
  }
  staff {
    text full_name
    text role
    text department
    text app_role
  }
  work_schedule {
    int weekday
    time start_time
    time end_time
  }
  absences {
    date starts_on
    date ends_on
    text kind
  }
  conversations {
    text kind
    text name
  }
  messages {
    text body
    timestamptz created_at
  }
```

`residents` are the guests, and `reclamations` holds every guest request, repair and housekeeping request.

## Getting started

Built with Next.js, React, TypeScript and Supabase. You need Node.js 20.9 or newer and a Supabase project.

```bash
git clone https://github.com/maho-software/maho.git
cd maho
npm install
cp .env.example .env.local   # then fill in the values
npm run dev                  # http://localhost:3000
```

## License

Proprietary software, © MAHO. Third-party licenses are listed in [LICENSES.md](LICENSES.md), and the changes in each version in the [changelog](CHANGELOG.md).

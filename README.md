# MAHO

**Managed Assistant for Hotel Operations**

The name also echoes the Japanese *mahō* (魔法), "magic": MAHO is meant as the magic solution to a hotel's paperwork, extra costs and communication problems, and it gives everyone better, instant visibility of what is happening.

Operations app for Hôtel Méditerranée Thalasso Golf Hammamet (340 rooms). Front desk, HR, management, the technical and housekeeping teams, the IT manager and the administrator track rooms, guest requests and staff in real time, from a phone or a desktop. The interface is in French.

The product's name and the description live in `lib/brand.ts`: change them there and nowhere else. The installed app carries the hotel's name, not the product's: the manifest (`app/manifest.ts`) names it after the hotel, with the name minus « Hôtel » under the home-screen icon (« Méditerranée », `hotelShortName` in `lib/hotel.ts`), and the iOS launch screen shows the logo alone (the logo already carries the name; Android draws its own from the manifest's icon and name). The app's icons, favicon and iOS launch screens have no files of their own: `app/brand/[file]/route.tsx` draws them from the hotel's logo (Paramètres › « Hôtel »), and their addresses carry the logo's version (`lib/app-icons.ts`; a launch screen's also its drawing, `SPLASH_DRAWING`), so a new logo replaces them everywhere at once.

Built with Next.js 16, React 19, Supabase and the [easyui](https://easyui.site) component set. Installable as a PWA.

## Pages

Everyone signs in with a personal account (username + password). Every employee has exactly one account, on their own record: there is no employee without a sign-in and no shared or placeholder account. The role of the account decides which pages and actions it gets; there is one app and one menu, filtered by role. The shell shows who is signed in: name, with the role under it.

| Route | Page | Roles |
| --- | --- | --- |
| `/dashboard` | Front desk (reception) or management (direction) overview | reception, gm, admin |
| `/rooms` | Room plan by floor, block and side, with filters | reception, rh, gm, admin |
| `/rooms/[number]` | One room: stay, cleaning, requests, history, trends (each « Autre » problem under its own name) | reception, rh, gm, admin |
| `/requests` | Requests list with filters; `?problem=…&from=…&to=…` (the links from Analyses) shows one problem over a period | reception, rh, gm, admin |
| `/requests/[id]` | One request: edit, or read-only without the right | reception, rh, gm, admin |
| `/maintenance` | Technical team's workspace: its requests, to take in charge and resolve | maintenance, admin |
| `/housekeeping` | Housekeeping's workspace: its requests, the rooms out of service and the rooms to clean | housekeeping, admin |
| `/service` (« Mon service ») | The same for any other service that receives requests (Restauration, Sécurité…) | staff, in such a service |
| `/historique` | What was resolved and what was done: one's own work, the team's for its chef, every service in tabs | maintenance, housekeeping, staff in a service that receives requests; reception, rh, gm, admin: every service |
| `/staff` | Staff directory | rh, admin |
| `/staff/shifts` | Usual week: exact hours per employee and weekday | rh, admin |
| `/messages`, `/messages/[id]` | Messaging: direct messages and groups | all |
| `/calendar` | Calendar by week or month, in layers switched on and off (`?layers=mine,service,hotel,marketing`): « Moi » (one's own hours and reminders, one's own and those left by or for a colleague), « Services » (events of one's service), « Hôtel » (events for everyone) and « Marketing » (direction only). `?event=<id>` opens an event (its notification's link) | all (leaving a reminder for a colleague, and creating or changing any event: direction, i.e. gm, it, marketing, admin; a chef de service creates events for their own service and changes only those they created) |
| `/marketing/calendar` (« Calendrier éditorial ») | The Marketing layer of the calendar on its own page: publications by month or week, with channel and status | marketing (in its menu); gm, it, admin by address |
| `/marketing/reviews` (« Avis clients › Réclamations ») | The réclamations noted from guest reviews, and a form to note one | marketing, admin |
| `/planning` (« Emploi du temps ») | Work time by day, week or month, one planning with a service filter: who works, who is available, who is away; hours, dated days and absences are edited here | rh, gm, it, admin: every service (rh and admin edit, gm and it read); a chef de service (any access): their own service, and edits it |
| `/analytics` | Three tabs over a period, compared with the one before (`?tab=interventions`, `chambres`): réclamations and interventions (numbers, most reported problems, times by service or busy hours), « Chambres » (right `analytics.rooms`: occupancy, rooms that keep having problems, demandes to the gouvernante). The rest is behind « En détail » (`?detail=times`, `problems`, `occupancy`, `rooms`, `team`: headcount, rh). « Exporter » › PDF: the period's official report, not the screen: tables (indicators against the previous period, services, problems with « Autre » marked « Hors liste », the 12 rooms with most requests for gm, headcount for rh), two small charts, who exported it and when, page numbers and a line to sign; A4 through the browser's print dialog (`components/features/AnalyticsReport.tsx`). « Exporter » › Excel: the requests received over the period, as a workbook made in the browser from the page's own data (sheets Demandes, Maintenance, Problèmes, Services; `lib/requests-workbook.ts`). « Exporter » › Envoyer: the direction or HR get an alert that opens the same period (`app/report-actions.ts`), each with the sections of their own access | reception, rh, gm, admin |
| `/admin/accounts` | Accounts: add a person, username, access role, password reset, disable | it, admin |
| `/admin/config?tab=…` | « Configuration », one tab each: Chambres (room inventory: add a room or a series, renumber, move, delete; corridors by parity), Blocs, Services (add, rename, archive; which receive requests), Fonctions (per service, each with the access it gives), Problèmes (per service, and the « Autre » worth adding), Délais (the time to resolve a request, by priority or problem, and when the direction is alerted). `/admin/rooms`, `/admin/lists` and `/staff/services` redirect here | Chambres, Blocs: admin; the rest: it, admin |
| `/admin/access` | Who can do what (« Droits d’accès »): read by it and gm, edited by the admin | it, gm, admin |
| `/admin/activity` | Activity log (« Journal d’activité »), by day: who did what, when. Each action has its sentence in `lib/activity.ts` | it, gm, admin |
| `/settings`, `/account/password` | This device (theme, alerts, installing the app), account, password change; the hotel’s identity (admin) | any signed-in account |
| `/login`, `/privacy`, `/tos`, `/offline` | Public pages | everyone |

Home after sign-in: `/dashboard` for reception, direction and admin; `/staff` for HR; `/maintenance` or `/housekeeping` for the team roles; `/admin/accounts` for the IT manager; `/marketing/calendar` for marketing. A page the role may not open redirects to its home.

**Details as URLs.** From a list, `/rooms/3077` and `/requests/291` open as a modal over the page (Back closes it); a refresh or a shared link shows the same detail as a full page (Next.js parallel and intercepting routes, `app/(app)/@modal`). Both use one frame, `components/features/detail/DetailFrame.tsx`. A detail opens to read, its next step as a button; « Modifier » puts the form in its place.

**Hours and calendar** (`lib/calendar.ts`, `app/schedule-actions.ts`). The usual week is in `work_schedule`: a start and an end per employee and weekday, no row for a day off; an end before the start ends the next day. A particular date that differs (other hours, a day off) and the hours really worked are in `shift_entries`; leave, sickness and other absences in `absences`. The planning (`/planning`) shows planned and worked time with the difference (`+0 h 30`); each service is planned by its chef de service (`staff.is_supervisor`, set by HR in Personnel) and by HR; management and the IT manager read every service. The database rules agree (`hours_read`, `hours_write`, `app_chef_of`). To fill many days at once, « Remplir plusieurs jours » above the day and week views: pick Matin, Soir, Nuit, other hours, Repos, Habituel (back to the usual week), Congé, Maladie or Absence, tap the days (with a mouse, drag across them), then « Appliquer » (on a phone the palette is one scrolling row and « Appliquer » stays pinned above the bottom bar). One transaction (`planning_paint`, under the same rules) writes every day, cuts an absence around a day painted over it, and each person gets one notification listing their days. The week adapts to the room it has (container queries, not the screen width): under 36rem (a phone, a tablet beside the menu) a strip of the 7 days, then the chosen day grouped by service, or by shift with absents and days off folded when one service is shown; from 36rem the table with short hours (« 07–15 »); from 56rem the full hours. The agenda's month works the same way: dots under 36rem, and a tap lists that day under the grid instead of opening its week. Everyone else has no planning page: their own hours, day off or absence show on each day of their agenda (`/calendar`), which also holds reminders (`reminders`, `app/reminder-actions.ts`) and, later, meetings. Everyone writes reminders for themselves; direction (gm, it, marketing, admin) may also leave one for a colleague, who is told at once. A reminder shows in the agenda of its author and of the person it is for, and nobody else's; only its author changes it, the person it is for ticks it done, either removes it. When it falls due, the database function `send_due_reminders()`, run every minute by `pg_cron`, turns it into a notification (the bell, live). A phone alert for reminders is not built yet.

**Shared events** (`lib/events.ts`, `app/event-actions.ts`, table `calendar_events`) sit in the same calendar as layers: an event is for the whole hotel (everyone sees it), for one service (that service, HR and direction see it) or for marketing (direction sees it: gm, it, marketing, admin). Direction creates and changes every event; a chef de service creates events for their own service and changes or deletes only those they created; nobody else creates any. An event may repeat every N days, weeks (on chosen weekdays), months or years, until a date or N times (`recurrence`; `expandOccurrences()` and the database's `calendar_occurrences()` follow the same rules). One occurrence can be changed or deleted on its own (« Cet événement »: an exception on the series, plus a separate event for a change) or the whole series (« Toute la série »; a new date or repetition drops earlier per-occurrence changes). A marketing event has a status (idée, en préparation, prêt, publié) and a channel, from the list « Canaux » of Configuration. An event may list « Personnes concernées » and « Services concernés » (`calendar_event_departments`): they always see it, read only, under « Moi » when it is on no layer of theirs, and are told at once that they, or their service, were added; a service means everyone in it at the time, so someone who joins it later sees the event too. Its rappels (`calendar_event_rappels`, any number, minutes before; for an all-day event, 8:00 hotel time that many days before) go to them and to everyone in the services listed, or to the author when nobody is listed, once per occurrence (`send_due_event_rappels()`, every 5 minutes by `pg_cron`, writes them into the notifications). A rappel whose moment was missed (the job down, the database paused) is still sent until the event starts (an all-day event: until its day ends), saying the real time left; a rappel added after its moment had passed is not. Anyone who sees an event may add « Me le rappeler »: a personal reminder linked to it (`reminders.event_id`). An event, its people and its rappels are saved together (`calendar_event_save()`, one transaction, under the caller's row rules). A new request alerts the members of the service who are present, not absent that day and on shift (database function `staff_available_now`); someone with no hours on file counts on presence alone. Reception never reads hours or absences: the server reads that list with the secret key.

**Review sites.** « Avis clients », in the menu of marketing and the admin, links to the owner sites of Tripadvisor and HolidayCheck (`linksFor` in `lib/routes.ts`), in a new tab. Reviews are answered there, from the hotel's owner account on each site; MAHO cannot sign anyone in to them. HolidayCheck forbids framing and Tripadvisor does not load in a frame, so neither can be shown inside the app.

**From a review to a réclamation** (`createReviewRequest`, right `reviews.report`). Marketing or the admin notes the problem a guest describes in a review: `reclamations.source` is `'review'`, and only then may `room_id` be empty (« Avis » shows in place of the number). The service that follows it is told, reception included. Analyses › Problèmes counts these apart, « Dans les avis clients ».

**Filters in the URL.** Search, floor, block, status, service, role and sort live in the query string (`/rooms?floor=3&status=DIRTY`), so refresh, Back and shared links keep them (`hooks/useUrlFilters.ts`).

## Who can do what

Each access role has a set of capabilities, stored in the database (`role_capabilities`) and edited by the admin on « Droits d’accès ». The app reads them on every request (`lib/server/session.ts`): they drive the pages, the menus, the buttons and the server actions. The database's own rules read the same rows (`app_can('…')`), so a right given works end to end and a right taken away is refused there too. The admin has every capability, always, and is never stored. The table below is the default (`RULES` in `lib/permissions.ts`): the seed of `role_capabilities`, and what « Rétablir les valeurs par défaut » brings back.

| Capability | Reception | HR | Direction |
| --- | :---: | :---: | :---: |
| Dashboard | yes | | yes |
| See rooms and requests | yes | yes | yes |
| Check guests in and out, guest counts | yes | | |
| Advance the cleaning cycle | yes | yes | yes |
| Create a request or record a past incident | yes | yes | yes |
| Quick « Créer » button on every page | yes | | |
| Acknowledge a request | yes | | |
| Resolve a request | yes | | yes |
| Edit or delete a request | yes | | yes |
| Analytics | yes | yes | yes |
| Problems reported, « Autre » by name | yes | yes | yes |
| Room trends (rush hour, repeat problems) | | | yes |
| Headcount by service | | yes | |
| Staff, shifts, absences, services | | yes | |
| Room inventory | admin only | | |
| « Configuration »: services, fonctions, problems (blocks and rooms: admin) | IT manager and admin only | | |
| Hotel identity (Paramètres › Hôtel) | admin only | | |

**Three types of request** (`lib/request-kinds.ts`). The type follows from the service, so nothing extra is stored: `TECHNICAL` receives interventions, `HOUSEKEEPING` demandes, any other service réclamations (a client complains; reception follows up). Reception picks the type in the form, and each has its menu entry and page: `/reclamations`, `/interventions`, `/demandes`. `/requests` lists the three together (links from the dashboard and the analyses) and `/requests/<id>` opens one. « Requête » is the collective word where all are counted (Analyses, Configuration). « Créer une intervention » on an open réclamation (`components/features/detail/RequestDetailView.tsx`) sends one to maintenance for the same room and links them (`reclamations.complaint_id`): each page shows the other, and the réclamation’s author is told when the intervention is resolved (`resolvedAudience` in `lib/server/notify.ts`). The réclamation stays open: reception closes it with the client.

**Team workspaces** (`lib/workspaces.ts`, `app/work-actions.ts`). The `maintenance` role works on the requests of the service `TECHNICAL`, the `housekeeping` role on those of `HOUSEKEEPING` and on the rooms' cleaning state. A member sees one list, « Mes demandes » then « À prendre », with one button per card (« Prendre en charge », then « Marquer comme résolue », which asks what was done); a tap on the card opens the photos and the rest. Its chef de service (`staff.is_supervisor`, set by HR in Personnel) also sees « Reste de l’équipe » and can do either for a colleague, from the opened card: the request keeps who clicked and who it was done for, and the activity log says « pour le compte de ». Any other service that receives requests (Restauration, Sécurité…) has the same page at `/service` (« Mon service »), through the capability `service.work` of the `staff` role: `app_work_department()` gives the service, and nothing in one that receives none. The database enforces the pairing of role and service, and lets these roles change nothing else about a request or a room.

**Rooms out of service** (`rooms.out_of_service_at`, `out_of_service_reason`, right `rooms.service`: housekeeping, gm). A room goes out together with an intervention: the switch in « Nouvelle intervention », or « Mettre hors service » in the room's page; the reason is the intervention's problem. Reception is told when it goes out and when it is back, and the database refuses an arrival in between (trigger `housekeeping_room_changes`). Once the interventions are done, Gouvernance shows it « Réparée, à contrôler »; only a person puts it back in service.

**One chef per service.** The index `staff_one_chef_per_service` allows one `staff.is_supervisor` per service; the trigger `staff_one_chef` makes a new chef replace the previous one, and a chef who changes service stops being chef.

**One account per person** (`lib/server/people.ts`). In the services listed in `CHEF_ACCOUNTS` (`lib/workspaces.ts`; the service technique), the chef also adds people and renews passwords, for their own service and its ordinary access only (« Comptes de l’équipe », `app/team-actions.ts`). Adding an employee, from Personnel (HR) or from Comptes (IT manager), creates the record and the account together. The form shows the username and access the person will get before saving; afterwards a temporary password is shown once, to copy or print as a slip for the person. The form asks for the service first, then one of that service's fonctions; the access comes from the fonction (`list_items.access_role`, set in « Configuration ») and is shown read-only. Only an administrator may give the « Administrateur » fonction, the only one with the `admin` access. Changing someone's fonction in Personnel gives them the new fonction's access (the last active admin cannot lose it); the IT manager can still change one person's access in Comptes. A person leaves from Personnel: the account goes with the record. Comptes can disable an account, not delete one.

The **IT manager** (`it`) has four capabilities and nothing else: manage accounts, manage the hotel's lists, see the access table, see the activity log. It opens no room, request or guest page, and cannot create, change or remove an administrator's account.

Every server action starts with `deny("capability")` (`lib/server/session.ts`), so a hidden button is never the only guard.

**HR approves.** A person added by a chef waits (`staff.approval_requested_at`): the account is created closed, HR accepts or refuses under « À valider » in Personnel, and the chef is told. Accepted, the account opens and its temporary password counts from then; refused, the person is removed. The admin's and HR's own additions open at once.

**Droits d’accès** (`/admin/access`) shows one role per tab, each action with its switch, and « Comparer » shows every role side by side, from the stored rights, so it cannot disagree with what the app and the database enforce. The IT manager and direction read it. The admin (`access.manage`, the admin's alone) edits it: turn switches on or off, then « Enregistrer » lists each change and how many accounts it reaches before saving (`app/access-actions.ts`, `set_role_rights()`: all of a role's changes in one transaction, logged as « Droits d’un accès modifiés »). A right that needs another brings it along, and removing one removes what needs it (`REQUIRES` in `lib/access.ts`): resolving a request needs seeing requests, the dashboard needs the rooms and the requests. Changes apply at the next page each person opens. Migrations `20261207160000_role_capabilities.sql` (the table, its seed and `app_can`), `20261207170000_rules_use_app_can.sql` (every rule that listed roles now names the capability it stood for; checked: each role reads exactly the same rows before and after) and `20261207180000_set_role_rights.sql`.

**Messaging** (`lib/messages.ts`, `app/message-actions.ts`, `components/features/messages`). Laid out like a messenger inside the app, filling the screen below its bars instead of scrolling (AppShell): the menu and the top bar stay on a computer; on a phone the conversation list keeps the tab bar and an open conversation takes the whole screen, its composer where the tab bar was. Conversations and the open one sit side by side from 1280 px (xl); narrower, one or the other, with an arrow back to the list. Meetings have no tab of their own: they are the list's « Réunions » tab (beside Toutes and Groupes; unread conversations come first in the list, under « Non lues »), and « + » above the list offers Nouvelle discussion, Nouveau groupe, Démarrer une réunion and Planifier une réunion. Shared pieces: `components/features/messages/parts.tsx` (person rows, menus, what meetings will do), `components/ui/toggle-chip.tsx` and `check-circle.tsx` (also used by the calendar), `SearchField` in `components/features/Forms.tsx` (every search box), and `lib/search.ts` for matching what was typed (`matchesWords`, `fold`, `stripAccents`). A conversation is direct (two people) or a group; nobody joins a group by themselves. Direction and HR (`groups.manage`) and the admin create groups for any service or several, and add or remove anyone; a chef de service creates the groups of their own service and adds or removes only its people (« Membres du groupe » in the ⋮ menu; the database enforces it, `group_people_check()`). Both pickers (« Nouveau groupe », « Ajouter des personnes ») have « Ajouter un service entier »: a chip per service ticks all of its people at once, as in an event's « Services concernés » (`servicesOf`, `toggleService`). A group made by hand stays a list of people: the chip picks who is in the service now, and someone who joins it later is added by hand. They also rename it (« Renommer le groupe » in the ⋮ menu, or « Renommer » in « Membres du groupe »; `rename_group()`, journal line `group.rename`). Everyone else writes in their groups and may leave one. Channels existed until 08/12/2026 and became groups (migration 47). Messages can quote another, be edited by their author for 15 minutes and deleted for an hour (`EDIT_WINDOW_MINUTES`, `DELETE_WINDOW_MINUTES`, enforced by `message_guard()`), with nothing lost: every earlier text and every deleted file stays in `message_revisions`, which nobody can change or empty, readable with `messages.history` (direction, HR, the admin) in the conversations that person may read (« Historique » in a message's menu); each edit or deletion is also a line of the Journal d’activité, without the text. They get one reaction per person (an emoji, as in WhatsApp: another one replaces it, the same one takes it back; a tap on a reaction shows who; a deleted message loses its reactions), and carry up to 5 files of 10 MB (images, PDF, office documents) kept in a private bucket: the server hands out a short-lived upload link, and a five-minute link to open a file, only to a member. Only the members of a conversation can read it, with one exception: the admin alone (not direction, not HR, not the IT manager) sees and reads every group, even one they are not in, to manage it (migrations 49 and 50, `can_see_conversation()`). Reading only: such a group opens with « Vous lisez ce groupe sans en être membre » instead of the composer, no reply or reaction, no read mark; to write, the admin adds themselves (« M’ajouter pour écrire »), which its members see in the list. Direct conversations stay private to their two people. Messages arrive live, the menu shows the unread count, and a muted conversation sends no phone alert; nor does a conversation someone has open on screen at that moment. In a group, « @ » lists the members to tag (`lib/mentions.ts`: the text carries the names); `message_mentions_check()` keeps only members, and « @tous » only from whoever manages the group. A person tagged is alerted on their phone and under the bell even in a muted group, unless they have it open; opening the group marks it read, and an edit alerts only the people it adds. **Meetings** (`app/meeting-actions.ts`, `components/features/meetings`, LiveKit Cloud) take the place of phone calls: a call is a meeting started now. The camera in a conversation's header (or « + » › « Démarrer une réunion ») starts one with the conversation's members; the others are rung on any page (`IncomingMeeting`) and by a phone alert. « Planifier une réunion » (« + », the ⋮ menu) makes it a calendar event of the layer `meeting` whose guests are the conversation's members; it rings them at its start. Everyone passes a pre-join step in place (no other page opens); a shared screen has « Agrandir » (`ShareLightbox`). The thread keeps a line per meeting (started, ended, unanswered), and LiveKit's webhook (`app/api/livekit/route.ts`) ends a meeting when its room closes. The « Réunions » filter lists live and planned ones. Alerts the database sends on its own (reminders, event rappels, a planned meeting's ring) go through `push_outbox` to `app/api/push/dispatch`, so they reach a phone whose app is closed. Voice messages are built (the microphone in the composer, with the reusable `VoiceRecorder` / `VoicePlayer` of `components/ui/voice-note.tsx`, which know nothing of messages: recorded in the browser, with a live sound meter and a refusal when nothing is heard (a muted or wrong microphone); the microphone is the one chosen in the browser's own site panel, WebM/Opus or MP4/AAC on an iPhone, up to 5 minutes, sent as an audio attachment through the same signed upload, its length kept in `duration_ms` and its waveform, measured while recording, in `waveform` (`lib/voice.ts`); played in the thread through a one-hour link from `voiceLink`). Search (`search_messages()`, migration 56) finds words in every message the person may read, accents ignored and each word matching the start of a word (« cafe chamb » finds « café … chambres »), newest first: under the conversation names in the list, and inside one conversation from the magnifier in its header. A found message opens in place (`?m=`): it and everything after it are loaded in one go (`loadMessagesAround`), then it is centred and lit. Deleted messages are never found. While a member types, the others see « écrit… » under the conversation's name (« Amira écrit… » in a group): a `typing` broadcast on the conversation's private channel, sent at most every 3 s and shown for 5 s or until their message arrives; nothing is stored, and only members may send it (migration 58). Who is online comes from Realtime Presence on the private channel `online` (migration 59), joined from the app shell (`LiveBadgesProvider`, `useOnline`) while the app is on screen and left when it is hidden: a green dot (`OnlineDot`) on a person's avatar in the conversation list and in « Membres du groupe », and « En ligne » in a direct conversation's header. Nothing is stored.

**Automatic groups** (`conversations.automatic`). The database keeps four kinds of groups: `service`, one per service from its second person on, with the service's name; `everyone`, « Annonces », all staff; `chefs`, « Chefs de service », the chefs, HR and the direction; `rooms`, « Chambres », the réception, the gouvernance and the service technique. Their people follow Personnel (trigger `staff_follow_groups`): hired, moved, disabled or named chef, a person joins and leaves them by themselves. Nobody deletes or renames these groups, nor leaves or is removed from one they belong to; muting still works. Whoever manages the group adds guests, a chef from any service. In « Annonces » only `groups.manage` and the chefs write (`message_may_write`); the others read and react.

**Notifications** (`lib/server/notify.ts`, `components/app/NotificationBell.tsx`). The bell in the top bar lists what concerns the signed-in person: a request given to them, a request they created being resolved, for the head of housekeeping any room maintenance has repaired (to check it), a change to their hours or an absence, and for IT managers a person being added. They are written by the server after the action that causes them, never from the browser, and arrive live. Alerts on a device (web push, `web-push` with a VAPID key pair) are on by default as far as browsers allow (`components/app/PushAuto.tsx`): the browser's own « Autoriser » prompt opens on the first tap in the app, a device already allowed is registered for whoever is signed in, and Paramètres switches them off or on by hand (remembered on the device). Logic shared in `components/app/push.ts`; the service worker shows the alert and opens its page. On an iPhone this exists only for the app added to the Home Screen (iOS 16.4 or later). Phone alerts were not tested end to end here: they need a real device that accepts them.

**Who did it.** A request keeps the employee who created it, the one who took it in charge and the one who resolved it; the request's page shows them under « Suivi ». Every action that changes something also writes one line to `activity_log` (`record()` in `lib/server/actions-kit.ts`): the account, its employee, the action, what it was about, the time. The database fills in the actor and refuses a line written in someone else's name, and no one, the secret key included, can change or delete a line.

**Avatars** are drawn by the app itself (`/avatars/<seed>.svg`, DiceBear's library, style « Initials », CC0): the person's initials on a colour, both from the username, so `prenom.nom` gives the two letters and a new username gives a new avatar. No photo and no outside service; plain-text initials show while the picture loads or offline.

## How it works

```mermaid
flowchart LR
  U[Browser or PWA] --> P[proxy.ts<br/>session + route table]
  P --> L["app/(app)/layout.tsx<br/>shell, menu, live updates"]
  L --> S[Server page<br/>loads only what it shows]
  S --> C[Client view<br/>components/features]
  C -- server actions --> A[app/actions.ts<br/>app/admin-actions.ts]
  A --> DB[(Supabase<br/>Postgres + RLS)]
  S --> DB
  DB -- realtime --> L
```

| Step | Where | What happens |
| --- | --- | --- |
| 1 | `proxy.ts` | Verifies the Supabase session, enforces the temporary-password change, checks the route against `lib/routes.ts` |
| 2 | `app/(app)/layout.tsx` | One shell for every role: sidebar (bottom bar on phones), messages, the front desk's quick forms, one realtime subscription |
| 3 | `app/(app)/*/page.tsx` | Each page checks its route (`requireRoute`) and loads its own data (`utils/loadHotelData.ts`) |
| 4 | `app/actions.ts`, `app/admin-actions.ts` | Every change is a server action guarded by a capability; the screen updates at once and reverts if the server refuses |
| 5 | `components/app/RealtimeRefresh.tsx` | Changes to `rooms`, `reclamations`, `staff` and `departments` refresh open pages |
| 6 | `components/app/LiveBadges.tsx`, `MessagesView.tsx` | Messaging uses private broadcast channels (migration 53): `inbox:<staff_id>` updates the list and badges, `conversation:<id>` the open conversation, with no page reload |

## Requests

```mermaid
stateDiagram-v2
  [*] --> OPEN: created
  OPEN --> IN_PROGRESS: acknowledged
  OPEN --> RESOLVED: resolved
  IN_PROGRESS --> RESOLVED: resolved
  RESOLVED --> [*]
```

A request counts as open until it is resolved. `ACKNOWLEDGED` exists in the schema; acknowledging moves a request straight to `IN_PROGRESS`.

**Assignment.** Nobody is given a request automatically: someone of the service takes it (« Prendre en charge » in « À prendre »), or a team lead (`staff.is_supervisor`) or the admin hands it out (« Confier à… »). For Gouvernance and the Service technique, a new request alerts the members who can take it now (database function `staff_available_now`: active, present, not absent that day, on shift) and the team leads (`notifyRequestWaiting`). An employee declared absent gets nothing new and their open requests go back to « À prendre », with the same alert; « Annuler » gives back those nobody has taken since.

**What was done, and « Historique ».** Marking a request resolved always asks for a note (`ResolveForm`): one tap on a usual answer (`REQUEST_KINDS[kind].done`) or a few words, 500 characters at most, the same note for several resolved at once. It is stored on the request (`reclamations.resolution_note`), checked by the server and shown under « Suivi », in the room's history, to whoever in housekeeping sent the intervention, and in the Excel export. The page « Historique » (`/historique`, `workHistory` in `app/work-actions.ts`) lists what was resolved, by day, searchable by room. Whose work it shows follows the rights (`lib/server/history.ts`): one's own; the whole team's for its chef; every service's, with a tab for each that receives requests, for whoever has `requests.view` (reception, HR, direction, admin). The chef and those who see every service can filter by person. An undo or a reopen clears the note; the activity log keeps it.

**Reopening.** A request resolved less than 7 days ago whose problem came back is reopened (« Rouvrir », `reopenRequest`) instead of a new one being made: in the request detail for whoever may resolve requests (reception, direction, admin), and in « Historique » for them and the head of its service. It goes back to « À prendre » with nobody on it, the service and whoever had it are alerted (« Demande rouverte »), and its timeline shows who reopened it (`reopened_at`, `reopened_by_staff_id`). The database refuses a reopen after 7 days (trigger `reclamation_reopen_window`).

**Deadlines and escalation.** Each open request has a deadline set by the database (`request_resolve_within`, trigger `with_deadline`) from the times of « Configuration › Délais » (`lib/deadlines.ts`; `hotels.deadline_*`, `set_hotel_deadline`): one per priority (at first Urgente 15 min, Haute 1 h, Normale 4 h), and a problem may have its own (`list_items.resolve_minutes`), which stands in for Normale; Urgente and Haute then take the shorter of the two. A changed time leaves the deadlines already set. The time is counted from creation, from a reopen, or again when the priority or the problem changes; « Annuler » after a resolve keeps the deadline as it was. Open requests show the time left (« Reste 3 h », amber « Reste 12 min » in the last quarter of their window), then « En retard · 2 h » (`DeadlineBadge`, `deadlineState`), in lists, team pages and room pages; the request's page adds « À résoudre avant 14:30 ». The dashboard counts the late ones. The times live in the database only: the app reads each request's window from its `created_at` / `reopened_at` and `sla_deadline`. Every minute `escalate_overdue_requests()` (pg_cron) alerts the head of the service (the direction when the service has none), then the direction once `deadline_direction` has passed (at first 1 h): bell and phone (`request.overdue`, push_outbox), each level once (`escalation_level`, `escalated_at`).

**« Nouvelle intervention » from housekeeping.** Whoever holds `requests.report` (housekeeping by default) reports a fault found in a room to the service technique: « Nouvelle intervention » on the Gouvernance page, or « Intervention » on a room of its « Chambres » tab (`reportFault`). It is a new request « À prendre » there, in their name; they then see it in the « Interventions » tab (open ones, and those resolved in the last 7 days) and can add photos, and nothing else of that service (rules `acct_insert_reclamations`, `platform_read_reclamations`).

| Field | Values |
| --- | --- |
| Priority | Normale, Haute, Urgente (`STANDARD`, `HIGH`, `EMERGENCY`) |
| Status | Ouverte, En cours, Résolue |

**Problems** (`lib/problems.ts`, `app/list-actions.ts`, `/admin/config?tab=problems`). What a request is about comes from the hotel's own list, table `list_items` (list `problem`): one list per service, in the order the IT manager sets on « Configuration ». They add, rename, reorder, archive and restore; each change goes to the activity log. An archived problem is no longer offered, and old requests keep it. Nothing is deleted. A request stores the problem's code (`reclamations.category`), never its words, so a rename shows everywhere at once.

« Autre » is always offered last, under every service, and is not an item of the list: it needs a short name (2 to 60 characters, `reclamations.other_problem`), checked by the form, the server action and a database constraint. The name shows wherever the problem does: « Autre · Odeur d’humidité » in Demandes, search, the room, the request, notifications and the activity log.

**Seeing them.** Analyses, for everyone who opens it: each tab shows its type's most reported problems over the period; « Tous les problèmes signalés » lists more, each « Autre » name counted on its own, and every « Autre » name with its services and last date. A line opens the requests with that problem and period. A room's « Tendances » ranks its problems the same way. « Autre » names are grouped whatever their case, accents or apostrophes (`problemKey`).

**Hors liste.** A room's « Tendances » also lists every « Autre » name of the room, with how often and when last.

**Suggestions** (`suggestOtherProblems` in `lib/problems.ts`). « Configuration » proposes an « Autre » name given 3 times or more in 30 days. Names that say the same thing are counted together: small words, case, accents and spacing do not count (« au niveau de / du plafond » are one), other words do (`sameProblem`). The IT manager sets the name and the service, ticks which spellings belong to it, and adds it to the list, or moves the requests onto the item already named so. Moving the past requests is optional: they take the item's code and lose their words, which the activity log keeps (`list.adopt`). The IT manager reads no request: the page gets names and counts only, from the database function `other_problem_names()`, and the move goes through `move_other_problems()`; both refuse every role but it and admin.

**Room tiles** show the one thing that needs action first: an urgent request, then other open requests, then cleaning (dirty, cleaning, inspecting), then occupied or ready.
**Several at once, and « Annuler »** (`app/bulk-actions.ts`, `components/ui/selection-bar.tsx`). In the request lists, ticking requests brings up a bar at the bottom of the screen: « Prendre en charge » or « Résoudre » for all of them, up to 100 at a time (`BULK_MAX`). The housekeeping workspace does the same for rooms (En nettoyage, En contrôle, Propre), and so does the Chambres plan for whoever may change the cleaning state (`rooms.cleaning`): « Sélectionner », then tap rooms or « Sélectionner les N » (the rooms the filters show), up to 500 at a time (`ROOMS_BULK_MAX`; each room still gets its line in the activity log, written in one insert by `recordMany`). Taking, resolving or moving a room on, alone or in a batch, shows « Annuler » for a few seconds: it puts back the fields as they were (`undoRequestStatus`, `undoRoomsCleaning`). A request can be put back only by the person who changed it, within 10 minutes (`UNDO_WINDOW_MS`, `undoRefusal` in `lib/tickets.ts`), and the undo goes to the activity log (`request.undo`). Undoing a resolve takes back the « résolue » notification sent to the request's author (`withdrawRequestResolved` in `lib/server/notify.ts`): the line leaves their bell at once, and on their phones the alert, if still shown, is replaced by « Votre demande n’est plus résolue » without ringing again (alerts carry a tag, `app/sw.ts`; a browser cannot remove an alert silently).

**Pictures** (`lib/image-shrink.ts`): request photos and message images are redrawn in the browser before they are sent: longest side 1600 px, WebP where the browser writes it (JPEG on white otherwise), metadata such as GPS dropped. GIFs, pictures already light and within the size, a format the browser cannot read (HEIC on a computer) and any picture the redraw would not make lighter go as they are. A 4000×3000 phone photo of 1.6 MB arrives as about 200 KB. In a conversation, PNG, JPEG, WebP and GIF show as the picture and open full screen (`components/ui/image-viewer.tsx`); other files show as a file to download.

**Photos** (`lib/photos.ts`, `app/photo-actions.ts`, `components/features/RequestPhotos.tsx`, table `reclamation_photos`). Up to 6 photos per request (a database trigger enforces it), each made lighter on the device before it is sent (10 MB at most; see **Pictures** below). They are kept in the private Storage bucket `request-photos` under `<request id>/<uuid>.<ext>`: the server signs a short-lived upload link, checks the file arrived, then writes the row under the row rules; whoever can read the request sees its photos, through links valid 10 minutes. The author of a photo removes it, and so does the admin. They show in the request (drop zone, « Ajouter une photo ») and, folded, under each card of the team workspaces.

**Search** (`app/search-actions.ts`, `components/app/CommandSearch.tsx`). The magnifier of the top bar, Ctrl K / ⌘K, or « / » outside a field: pages, rooms (by number), requests (by room, problem, details or number) and people, each only for those who may open them (`rooms.view`, `requests.view`, `staff.manage`, `accounts.manage`). Arrows and Entrée move and open.

**When requests arrive.** Analyses › « Jours et heures d’affluence » shows a type's requests by weekday and hour (`receivedByWeekdayHour` in `lib/analytics.ts`), one shade from light to dark, with the busiest hour named and a service filter: what the planning should cover.

**Faces.** An event's people (calendar) and who is on post now (Emploi du temps, day view) show as a row of initials, « +N » past four (`components/ui/avatar-stack.tsx`).

**Guided tour** (`lib/tour.ts`, `components/app/ProductTour.tsx`). Off unless the server setting `PRODUCT_TOUR` is `on`. When on: on a person's first visit on a device, a short tour of the shell: what their access is for, then the menu, search, messages, calendar, notifications and the + button, each lit in turn; a part not on screen is skipped. Seen once per person and device (browser storage); « Visite guidée » in the search shows it again.

**Installing the app** (`components/app/install.ts`). The browser's install offer is kept from the page load on, so the banner can be closed (7 days) and Paramètres › « Application » still installs. iPhone and iPad have no prompt: the button shows the two icons to tap in Safari. The section is hidden in the installed app and in a browser that offers nothing; an iPhone cannot tell, from Safari, that the app is already on the Home Screen.

**Pull to refresh** (`components/app/PullToRefresh.tsx`). In the installed app on a touch screen only (a browser has its own): pulling down from the top of a page reloads its data. Tested by emulating the installed app and touch in a browser (the arrow turns past 72 px, letting go reloads; a short pull or a sideways swipe does nothing); not yet on a real phone's home-screen app.

## Services (departments)

The hotel's services are the table `departments`, managed by the IT manager and the admin in « Configuration » (tab Services). Services are archived, never deleted (an archived one is offered nowhere, and only once nobody works in it). Réception, Service technique and Gouvernance are `system` services: the team workspaces and the requests depend on their codes, so they can be renamed but not archived. Every screen shows the name from the table (`useServices().name`); `departmentLabel` is only the fallback for an unknown code. Every employee belongs to one (`staff.department`, by code). On 2026-12-04 the live database had these 11:

| Code | Service | Covers | Employees | Requests go to it | Problems in its list |
| --- | --- | --- | ---: | :---: | ---: |
| `RECEPTION` | Réception | Arrivals and departures, switchboard, information, welcome | 5 | yes | 5 |
| `HOUSEKEEPING` | Gouvernance | Room cleaning, linen, guest amenities, floor checks | 10 | yes | 5 |
| `TECHNICAL` | Service technique | Plumbing, electricity, air conditioning, preventive maintenance | 5 | yes | 5 |
| `FOOD_AND_BEVERAGE` | Restauration | Kitchen, restaurants, banquets, room service, bars | 5 | yes | 5 |
| `MANAGEMENT` | Direction | Running the hotel, strategy, VIP relations | 4 | | |
| `SECURITY` | Sécurité | Surveillance, access control, key cards, guest safety | 3 | yes | 5 |
| `CONCIERGE` | Conciergerie | Valet, luggage, excursions, transfers, VIP welcome | 4 | | |
| `SPA_AND_WELLNESS` | Spa & thalasso | Treatments, thalassotherapy, hammam, sauna, gym | 2 | | |
| `SALES_AND_MARKETING` | Commercial & marketing | Groups, seminars, weddings, digital marketing, press | 1 | | |
| `FINANCE_AND_ACCOUNTING` | Finance & comptabilité | Night audit, billing, purchasing, payroll, revenue management | 1 | | |
| `HUMAN_RESOURCES` | Ressources humaines | Recruitment, onboarding, schedules, payroll, training | 1 | | |

« Requests go to it » is `departments.receives_requests`: the services the request forms offer, by their name in the table, each with its problem list and « Autre ». The IT manager and the admin switch it in « Configuration » (function `set_department_receives_requests()`); an archived service receives none. A service switched off keeps its requests and gets no new one: the server action and a trigger on `reclamations` refuse it. At least one service stays on. Employee counts move as HR edits the directory: query the table for today's figures.

**Fonctions** (job titles, `lib/lists.ts`) are the list `job` of `list_items`, managed in « Configuration ». Each belongs to one service (`department`) and gives an access (`access_role`, one of `lib/roles.ts`). `staff.role` holds the code, so a rename shows everywhere; an archived fonction stays with the employees who have it, and nobody is given one. An employee is given an offered fonction of their own, open service (server actions, and the trigger `staff_job_offered`). « Administrateur » (`master`) is `locked`: the only fonction with the `admin` access, never renamed, moved, archived or given another access (trigger `list_item_rules`). Changing a fonction's access applies to the people given it from then on.

## Rooms and the hotel

Nothing about the building or the hotel is in the code: the admin sets it in the app.

**Blocks** (« Blocs », `lib/lists.ts`) are the list `block` of `list_items`, managed by the admin in « Configuration » (tab Blocs). Their order is the plan's order. `rooms.block` holds the code; an archived block stays with the rooms in it, and no room is put in one (server actions, and the trigger `rooms_block_offered`). At least one block stays offered.

**Rooms** (`lib/rooms.ts`, `app/admin-actions.ts`, `/admin/config?tab=rooms`). A room has a number as written on its door (1 to 10 letters, digits or dashes: « 1005 », « 12A »), a floor (a whole number from -5 to 200: 0 is « Rez-de-chaussée », below 0 « Sous-sol ») and a block. « Ajouter une série » creates rooms on one floor and in one block, from a first to a last number, every number or every other one, leaving out an ending such as 13 (500 at most); numbers already in use are skipped and counted. The door's QR code is made with the number and changes only when the number does.

**The plan** (`roomLayout` in `lib/rooms.ts`) goes floor by floor, then block by block in the list's order. When `hotels.room_sides_by_parity` is on (the switch on « Configuration › Chambres »; on for this hotel) each corridor shows odd numbers on the left and even on the right, by the digits of the number; off, one row in number order.

**The hotel's identity** (`lib/hotel.ts`, `app/hotel-actions.ts`, Paramètres › « Hôtel », admin only: `hotel.manage`) is `hotels.name`, `description`, `city`, `country` and `logo_path`. It shows on the sign-in and password pages (the hotel's name first, « Propulsé par MAHO » under it, as in the menu), in the browser tab (« Chambres · Hôtel Méditerranée »), in the menu, on the printed password slip, in the PDF report and in the privacy and terms pages. Those pages read it before anyone signs in: the database lets a signed-out visitor read these columns and nothing else of `hotels`. The logo is a PNG, JPEG or WebP of 1 MB at most in the public Storage bucket `hotel-public` (`<hotel id>/logo-<random>.<ext>`), uploaded through a short-lived link the server signs; a new logo gets a new name and the old file is deleted. Without a logo the app shows the hotel's initial. The product's name (« MAHO », `lib/brand.ts`), the time zone (Africa/Tunis, `lib/datetime.ts`) stay in the code. Every time is shown and entered in hotel time; on a device whose clock is in another zone, the planning and calendar headers and the time fields say so (« Heures de l’hôtel (UTC+1) », `components/app/HotelTimeNote.tsx`); on the hotel's own devices nothing shows.

## Data model

```mermaid
erDiagram
  rooms ||--o{ residents : hosts
  rooms ||--o{ reclamations : has
  residents |o--o{ reclamations : reports
  staff |o--o{ reclamations : "creates / is assigned"
  departments ||..o{ staff : "groups (by code)"
  staff ||--o{ activity_log : "acts"
  hotels ||--o{ rooms : has
  hotels ||--o{ staff : employs
  departments ||..o{ list_items : "offers (by code)"
  list_items ||..o{ reclamations : "names (by code)"

  rooms {
    bigint id PK
    text room_number
    int floor "-5 to 200, 0 ground floor"
    text block "a code of the list block"
    bool is_occupied
    text cleaning_status
    int adult_count
    int child_count
  }
  reclamations {
    bigint id PK
    bigint room_id FK
    text department
    text category "problem code, or Other"
    text other_problem "the name given with Autre"
    text priority
    text status
    timestamptz created_at
    timestamptz resolved_at
    text resolution_note "what was done"
  }
  staff {
    bigint id PK
    text full_name
    text role
    text department
    text shift_status
    uuid user_id "sign-in, empty without an account"
    text username
    text app_role
  }
  activity_log {
    bigint id PK
    timestamptz occurred_at
    bigint actor_staff_id
    text actor_name
    text action
    text entity
    text entity_id
    jsonb details
  }
  hotels {
    bigint id PK
    text name
    text description
    text city
    text country
    text logo_path "in the bucket hotel-public"
    boolean room_sides_by_parity
  }
  residents {
    bigint id PK
    bigint room_id FK
    text first_name
    text last_name
  }
  departments {
    bigint id PK
    text code
    text name
    boolean receives_requests
  }
  list_items {
    bigint id PK
    text list "problem | job | block"
    text department
    text code
    text label
    int position
    timestamptz archived_at
  }
```

## Getting started

Requirements: Node.js 20.9 or newer (Next.js 16) and a Supabase project.

```bash
git clone https://github.com/maho-software/maho.git
cd maho
npm install
cp .env.example .env.local   # then fill in the values
npm run dev                  # http://localhost:3000
```

### Environment variables

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key |
| `SUPABASE_SECRET_KEY` | Server only: account management (Supabase → Project settings → API keys → secret key). Put it in `.env.local` (gitignored) and the host's environment, **never** in a committed file and never with a `NEXT_PUBLIC_` prefix |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Phone alerts (web push). Generate the pair once with `npx web-push generate-vapid-keys`; the public key may be public, the private key goes in `.env.local` and the host's environment. Without them the app works and only the phone alerts are off |
| `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | Meetings (LiveKit Cloud project: its `wss://` address and key pair), server only: `.env.local` and the host's environment. Without them starting or joining a meeting says meetings are not set up. In LiveKit Cloud › Settings › Webhooks, add `https://<site>/api/livekit` (signed with the same key): it ends a meeting whose room closed without anyone pressing « Quitter » |
| `PRODUCT_TOUR` | Optional, server only. `on` offers the guided tour (first visit, and « Visite guidée » in the search); anything else, or unset, turns it off. Off by default. Read at each request: change it in Vercel and redeploy |
| `VAPID_SUBJECT` | Optional on Vercel. Tells the push services who runs the server: an `https://` address or a `mailto:`. By default the site's own address, from Vercel's `VERCEL_PROJECT_PRODUCTION_URL` (needs « Enable access to System Environment Variables » in the project's Environment Variables). Set it on another host, or locally |

### Database

Files 1 to 6 were run by hand in the Supabase SQL editor, in this order, before the project used the Supabase CLI; the database's migration history does not list them. From file 7 on, migrations live in `supabase/migrations/` and are applied with the CLI: `supabase link --project-ref <ref>` once, then `supabase db push --remote --dry-run` to see what would run and `supabase db push --remote` to run it.

| Order | File | Adds |
| --- | --- | --- |
| 1 | `supabase/hotel_rooms.sql` | Tables, policies and the 340 rooms |
| 2 | `supabase/migrations_roles_upgrade.sql` | Guest counts, staff presence, SLA deadline |
| 3 | `supabase/migrations_department_crud.sql` | `departments` table |
| 4 | `supabase/migrations_expand_departments.sql` | All hotel services and staff roles |
| 5 | `supabase/migrations_accounts.sql` | `profiles` (accounts, since replaced by the sign-in fields on `staff`) and access rules by role; anonymous visitors get nothing |
| 6 | `supabase/migrations_realtime.sql` | Live updates: adds rooms, requests, staff and services to the realtime publication |
| 7 | `supabase/migrations/20261130170000_platform_1.sql` | Applied 2026-11-30. `hotels` and a hotel on every row, sign-in fields on `staff` (filled from `profiles`), `activity_log` (insert-only), who took and who resolved each request. Only adds; safe with the current app |
| 8 | `supabase/migrations/20261130180000_platform_2.sql` | Applied 2026-11-30. An employee record for each account that had none; while the previous release is still served, what it writes to `profiles` is copied onto `staff`. `profiles` is no longer read by the app (removed by file 14) |
| 9 | `supabase/migrations/20261130190000_team_workspaces.sql` | Applied 2026-11-30. The team roles update the requests of their own service, and only the fields of taking, handing over and resolving; housekeeping changes a room's cleaning state and nothing else |
| 10 | `supabase/migrations/20261130200000_hours_calendar.sql` | Applied 2026-11-30. `work_schedule`, `shift_entries`, `absences` with who may read them, and `first_available_staff()` |
| 11 | `supabase/migrations/20261130210000_everyone_has_an_account.sql` | Applied 2026-11-30. The basic `staff` access role, and reading by role: rooms, requests and guests are no longer readable by every signed-in account |
| 12 | `supabase/migrations/20261130220000_notifications.sql` | Applied 2026-11-30. `notifications` (own lines only, only the read mark can change) and `push_subscriptions` (a person's own devices) |
| 13 | `supabase/migrations/20261130230000_messaging.sql` | Applied 2026-11-30. `conversations`, `conversation_members`, `messages`, `message_attachments`: readable and writable by members only; conversations are created through checked functions |
| 14 | `supabase/migrations/20261130240000_drop_profiles.sql` | Applied 2026-11-30. Removes `profiles` and the trigger that copied it onto `staff`: accounts live on the employee record only. Cannot be undone |
| 15 | `supabase/migrations/20261201090000_reminders.sql` | `reminders` (own rows only; whether it was sent is the database's to set) and `send_due_reminders()` |
| 16 | `supabase/migrations/20261201090100_reminders_schedule.sql` | Enables `pg_cron` and runs `send_due_reminders()` every minute |
| 17 | `supabase/migrations/20261201100000_reminders_for_others.sql` | A reminder's author and the person it is for; leaving one for a colleague reserved to gm, rh, admin; the notification names the author |
| 18 | `supabase/migrations/20261201110000_conversation_viewers.sql` | `conversation_viewers`: who has a conversation open on screen right now (renewed every 30 s by the page); a new message sends them no phone alert |
| 19 | `supabase/migrations/20261204100000_problem_list.sql` | Applied 2026-12-04. `list_items` (read by every account of the hotel, written by it and admin, never deleted) with each service's problems, Sécurité's included; `reclamations.other_problem`, required with « Autre » and only then |
| 20 | `supabase/migrations/20261204110000_services_receive_requests.sql` | Applied 2026-12-04. `departments.receives_requests` (the 5 services of the forms switched on), switched by it and admin only through `set_department_receives_requests()`; a new or moved request must go to a service that receives requests |
| 21 | `supabase/migrations/20261204120000_job_list.sql` | Applied 2026-12-04. Job titles as the list `job` (the 17 of the app's code); an employee is given a job of the list still offered |
| 22 | `supabase/migrations/20261204130000_other_problem_to_list.sql` | Applied 2026-12-04. `other_problem_names()` (« Autre » names and counts, no request) and `move_other_problems()` (requests onto a list item), it and admin only |
| 23 | `supabase/migrations/20261204140000_room_layout.sql` | Applied 2026-12-04. Blocks as the list `block` (Bloc A and Bloc B, from the rooms); any floor from -5 to 200 and any block of the list instead of floors 1–3 and blocks A and B; `hotels.room_sides_by_parity` (on for this hotel), changed by the admin of the hotel only |
| 24 | `supabase/migrations/20261204150000_hotel_identity.sql` | Applied 2026-12-04. `hotels.description`, `city` (Hammamet), `country` (Tunisie), `logo_path`, changed by the admin; signed-out visitors read these and the name only; the public bucket `hotel-public` (PNG, JPEG, WebP, 1 MB) |
| 25 | `supabase/migrations/20261204160000_live_badges.sql` | Applied 2026-12-04. `reminders.seen_at` (a reminder left by someone else is new until seen in the calendar); the live counts on the top bar (messages, calendar) |
| 26 | `supabase/migrations/20261204170000_realtime_tables.sql` | Applied 2026-12-04. Every table the app listens to is in the `supabase_realtime` publication (`departments` was missing, so live updates were refused) |
| 27 | `supabase/migrations/20261204180000_department_planning.sql` | Applied 2026-12-04. Chef de service (`staff.is_supervisor`) for any service; reading hours adds IT, writing hours adds the chef of the employee's service (`app_chef_of`) |
| 28 | `supabase/migrations/20261204190000_services_and_fonctions.sql` | Applied 2026-12-04. `departments.archived_at` and `system` (Réception, Service technique, Gouvernance: renamed, never archived); each fonction in one service, giving an access; nobody's access changed |
| 29 | `supabase/migrations/20261204200000_calendar_events.sql` | Applied 2026-12-04. `calendar_events` with their people and alerts (layers Hôtel and Services), row rules, `calendar_event_save()` in one transaction |
| 30 | `supabase/migrations/20261204200100_calendar_events_schedule.sql` | Applied 2026-12-04. `pg_cron` job sending due event alerts every 5 minutes (every minute since 67) |
| 31 | `supabase/migrations/20261207090000_calendar_events_read_rule.sql` | Applied 2026-12-07. The events read rule decides from the row's own columns, so `insert … returning` no longer fails (every new event was refused) |
| 32 | `supabase/migrations/20261207100000_calendar_v2.sql` | Applied 2026-12-07. Access `marketing`; direction (admin, it, gm, marketing) edits every event; recurring events; rappels (any number, once per occurrence); Marketing layer and its channels |
| 33 | `supabase/migrations/20261207110000_calendar_v2_cleanup.sql` | Applied 2026-12-07. Alerts saved by the old app become rappels; the old alert objects are dropped |
| 34 | `supabase/migrations/20261207120000_calendar_event_departments.sql` | Applied 2026-12-07. `calendar_event_departments`: whole services concerned by an event (they see it, are told, get its rappels) |
| 35 | `supabase/migrations/20261207130000_planning_paint.sql` | Applied 2026-12-07. `planning_paint()`: one value (hours, rest, absence) on many days, in one transaction, under the existing row rules |
| 36 | `supabase/migrations/20261207140000_rappel_retry.sql` | Applied 2026-12-07. A missed rappel is still sent as long as its occurrence has not started |
| 37 | `supabase/migrations/20261207150000_request_photos.sql` | Applied 2026-12-07. `reclamation_photos`: photos on a request (private bucket `request-photos`), readable by whoever may see the request |
| 38 | `supabase/migrations/20261207160000_role_capabilities.sql` | Applied 2026-12-07. `role_capabilities` (each role's rights, seeded from `RULES`; admin has all, never stored) and `app_can()` |
| 39 | `supabase/migrations/20261207170000_rules_use_app_can.sql` | Applied 2026-12-07. Every row rule that listed roles asks `app_can('<capability>')`; with the seeded rights every role reads exactly what it did (checked per table) |
| 40 | `supabase/migrations/20261207180000_set_role_rights.sql` | Applied 2026-12-07. `set_role_rights()`: a role's rights saved in one transaction, as the caller, so only the admin can |
| 41 | `supabase/migrations/20261208100000_message_reactions.sql` | Applied 2026-12-08. `message_reactions`: one emoji per person per message, read by the conversation's members, each writing only their own (`set_message_reaction()`); its conversation copied from the message; dropped with a deleted message; in the realtime publication |
| 42 | `supabase/migrations/20261208110000_calendar_event_seen.sql` | Applied 2026-12-08. `calendar_event_save()` gains `p_seen`: an edit applies only to the event as the editor loaded it; `calendar_event_delete()`: the check and the delete (or one occurrence's exception) under the event's lock |
| 43 | `supabase/migrations/20261208110100_planning_seen.sql` | Applied 2026-12-08. `planning_paint()` with `p_seen`: each day takes the value only if it still shows what the screen showed, the others are returned as skipped; `planning_copy_week()`: the usual week copied only over the weeks as shown. The 6-argument `planning_paint()` stayed for the previous app (dropped in 46) |
| 44 | `supabase/migrations/20261208110200_lists_seen.sql` | Applied 2026-12-08. `move_list_item()`: a list item swaps with the neighbour the screen showed, refused if the order changed meanwhile |
| 45 | `supabase/migrations/20261208110300_settings_seen.sql` | Applied 2026-12-08. `set_role_rights(role, caps, seen)`: an access's rights replaced only if they are still the ones shown, under an advisory lock per (hotel, role). The 2-argument version stayed for the previous app (dropped in 46) |
| 47 | `supabase/migrations/20261208130000_groups_replace_channels.sql` | Applied 2026-12-08. Channels become groups (members and messages kept; `conversations.department`: a group's service), nobody joins by themselves; `groups.manage` (gm, rh) replaces `channels.manage`; `can_manage_group()`, `group_people_check()`, `create_group_conversation(name, members, department)`, `add_conversation_members()`, `remove_conversation_member()`; the scoped-channel sync trigger dropped. `create_channel()`, `join_channel()` refuse and, with the 2-argument `create_group_conversation()`, stay for the previous app (dropped in 48) |
| 48 | `supabase/migrations/20261208140000_drop_channels.sql` | Applied 2026-12-08. Drops the channel leftovers once the new app was live: `create_channel()`, `join_channel()`, the 2-argument `create_group_conversation()`, `channels.manage` from the capability check, and the `is_public`, `scope_role`, `scope_department` columns (with their check and indexes); `my_conversations()` recreated without them |
| 49 | `supabase/migrations/20261208150000_admin_sees_groups.sql` | Applied 2026-12-08. The admin (only) sees every group of the hotel, even one they are not in: `can_see_conversation()` opens `conversations` and `conversation_members` to them; messages, attachments and reactions stay members-only. `my_conversations()` adds those groups with `is_member` false and no message preview |
| 50 | `supabase/migrations/20261208160000_admin_reads_groups.sql` | Applied 2026-12-08. The admin also reads those groups: `messages`, `message_attachments` and `message_reactions` are readable through `can_see_conversation()`; writing, reacting and read marks stay members-only. `my_conversations()` gives those groups their last message |
| 51 | `supabase/migrations/20261209100000_message_guard.sql` | Applied 2026-12-09. `message_guard()` (before insert or update on `messages`): `sender_name` comes from the sender's staff record, `edited_at` is stamped when the text changes, deleting stamps `deleted_at` and erases the text, a deleted message never changes again |
| 52 | `supabase/migrations/20261209110000_message_guard_grants.sql` | Applied 2026-12-09. The browser's role may no longer write `messages.sender_name` or `edited_at`; `deleted_at` stays writable (that is how a message is deleted) |
| 53 | `supabase/migrations/20261209120000_message_broadcast.sql` | Applied 2026-12-09. Triggers on `messages`, `message_attachments`, `message_reactions`, `conversation_members` and `conversations` send `realtime.send()` events naming what changed (no message text) to `conversation:<id>` and to each member's `inbox:<staff_id>`. The `chat_receive` policy on `realtime.messages` lets a person join only their own inbox and the conversations `can_see_conversation()` allows |
| 54 | `supabase/migrations/20261209130000_message_history.sql` | Applied 2026-12-09. `messages.history` (gm, rh); `message_revisions` (insert-only, no cascade: a message with a history cannot be removed); `message_guard()` refuses an edit after 15 minutes and a deletion after an hour, keeps the earlier text and the deleted files (the stored objects stay, members lose the attachment rows), and writes `message.edit` / `message.delete` to the activity log without the text |
| 55 | `supabase/migrations/20261209140000_message_history_where.sql` | Applied 2026-12-09. The journal line names the group, or the two people of a direct conversation |
| 56 | `supabase/migrations/20261209150000_message_search.sql` | Applied 2026-12-09. `unaccent`; text search configuration `fr_unaccent` (French, accents removed); `messages.search` (generated tsvector, GIN index); `search_messages()` (security invoker, so the row rules decide what is found; deleted messages excluded) |
| 57 | `supabase/migrations/20261209160000_rename_group.sql` | Applied 2026-12-09. `rename_group()`: whoever manages the group (`can_manage_group`) renames it, 1 to 80 characters; writes `group.rename` with the previous name to the activity log |
| 58 | `supabase/migrations/20261209170000_typing.sql` | Applied 2026-12-09. Policy `chat_typing`: a member may send the `typing` broadcast on their conversation's channel, nothing else |
| 59 | `supabase/migrations/20261209180000_online.sql` | Applied 2026-12-09. Policies `chat_online_see` / `chat_online_join`: every employee joins and sees the presence channel `online` |
| 60 | `supabase/migrations/20261209190000_admins_in_direction.sql` | Applied 2026-12-09. The two « Administrateur » (master) accounts filed under Réception and Service technique before `staff_job_offered` existed move to Direction, where that fonction belongs |
| 61 | `supabase/migrations/20261209200000_voice_messages.sql` | Applied 2026-12-09. `message_attachments.duration_ms`: a voice message's length as recorded (audio only, 10 min at most) |
| 62 | `supabase/migrations/20261209210000_voice_preview.sql` | Applied 2026-12-09. `my_conversations()` also returns `last_voice`: the list says « Message vocal » for one |
| 63 | `supabase/migrations/20261209220000_voice_waveform.sql` | Applied 2026-12-09. `message_attachments.waveform`: 48 bars of 0..100 measured while recording, audio only |
| 64 | `supabase/migrations/20261210120000_meetings.sql` | Applied 2026-12-10. `meetings`: a video meeting started from a conversation (LiveKit), at most one live per conversation; its start and end lines in the thread |
| 65 | `supabase/migrations/20261210130000_meeting_join_started.sql` | Applied 2026-12-10. `meeting_join()` also returns when the meeting started (the call's timer) |
| 66 | `supabase/migrations/20261210150000_planned_meetings.sql` | Applied 2026-12-10. Planned meetings: a calendar event of the layer `meeting` tied to a conversation, whose members are its guests; `ring_due_planned_meetings()` rings them at the start |
| 67 | `supabase/migrations/20261210170000_push_outbox.sql` | Applied 2026-12-10. `push_outbox`: phone alerts the database sends on its own (reminders, event rappels, a planned meeting's ring), handed to `/api/push/dispatch` through `pg_net`; retried every minute by cron |
| 68 | `supabase/migrations/20261210190000_requests_taken_by_hand.sql` | Applied 2026-12-10. `staff_available_now(department)`: every active member who can take a request now, for the « Nouvelle demande à prendre » alert. Nothing is assigned automatically any more |
| 69 | `supabase/migrations/20261210210000_access_from_staff.sql` | Applied 2026-12-10. `app_role`, `app_hotel_id`, `app_staff_id`, `app_department`, `app_is_supervisor`, `app_chef_of` read `staff` and see only active accounts; `end_account_sessions(user)`; trigger `staff_access_changed` (reload signal `account` on `inbox:<staff id>`, and on disabling: sessions ended, devices forgotten) |
| 70 | `supabase/migrations/20261210212000_my_account.sql` | Applied 2026-12-10. `my_account()`: the signed-in account's employee record, none once disabled (`lib/server/session.ts`) |
| 71 | `supabase/migrations/20261210213000_disabled_releases_requests.sql` | Applied 2026-12-10. A disabled account's open requests go back to « À prendre » |
| 72 | `supabase/migrations/20261210220000_drop_first_available_staff.sql` | Applied 2026-12-10. Drops `first_available_staff` (automatic assignment) |
| 73 | `supabase/migrations/20261210230000_reopen_requests.sql` | Applied 2026-12-10. `reclamations.reopened_at`, `reopened_by_staff_id`; trigger `reclamation_reopen_window` (no reopen after 7 days) |
| 74 | `supabase/migrations/20261210231000_team_roles_reopen.sql` | Applied 2026-12-10. A team role may set the reopen columns (`team_roles_request_changes`) |
| 75 | `supabase/migrations/20261211090000_overdue_requests.sql` | Applied 2026-12-11. Deadline by priority, `escalation_level`/`escalated_at`, `escalate_overdue_requests()` every minute; overdue alerts to the phone |
| 76 | `supabase/migrations/20261211100000_report_fault.sql` | Applied 2026-12-11. Right `requests.report` (housekeeping): a fault to the service technique; the reporter sees their report |
| 77 | `supabase/migrations/20261222100000_guest_reviews.sql` | Applied 2026-12-22. A reviews table and its rights, dropped by 78 |
| 78 | `supabase/migrations/20261222140000_drop_guest_reviews.sql` | Applied 2026-12-22. Drops everything 77 added |
| 79 | `supabase/migrations/20261222190000_hose_problems.sql` | Applied 2026-12-22. The two hose problems of the service technique |
| 80 | `supabase/migrations/20261222210000_one_chef_service_work.sql` | Applied 2026-12-22. One chef per service (index and trigger `staff_one_chef`), capability `service.work`, `app_work_department()`, overdue alerts link to `/service` |
| 81 | `supabase/migrations/20261224100000_lamp_problems.sql` | Applied 2026-12-24. The two lamp problems of the service technique (screw lamp, spot) |
| 82 | `supabase/migrations/20261224110000_screw_lamp_sizes.sql` | Applied 2026-12-24. The screw lamp by size, large (E27) and small (E14) |
| 83 | `supabase/migrations/20261224120000_lamp_names.sql` | Applied 2026-12-24. The lamps under their local names with the code on the box; the bayonet lamp (B22) |
| 84 | `supabase/migrations/20261224130000_message_mentions.sql` | Applied 2026-12-24. Tags in group messages (`mentions`, `mentions_all`), kept to members and to whoever manages the group |
| 85 | `supabase/migrations/20261224150000_request_kinds.sql` | Applied 2026-12-24. `reclamations.complaint_id` (the réclamation an intervention answers, same room, trigger `request_complaint_check`), « Équipement en panne dans la chambre » for the réception, overdue alerts name the type |
| 86 | `supabase/migrations/20261225160000_out_of_service_reviews_approval.sql` | Applied 2026-12-25. Rooms out of service (`rooms.service`), réclamations from guest reviews (`reclamations.source`, `reviews.report`, `room_id` nullable), HR approval (`staff.approval_requested_at`) |
| 87 | `supabase/migrations/20261225190000_automatic_groups.sql` | Applied 2026-12-25. `conversations.automatic`; triggers `staff_follow_groups`, `department_names_group`, `automatic_group_stays`, `message_may_write`; `my_conversations()` says who may write and leave |
| 88 | `supabase/migrations/20261225200000_rooms_group.sql` | Applied 2026-12-25. « Chambres » becomes an automatic group (`rooms`): réception, gouvernance and service technique |
| 89 | `supabase/migrations/20261226100000_rh_room_analytics.sql` | Applied 2026-12-26. HR sees the « Chambres » tab of Analyses (`analytics.rooms`) |
| 90 | `supabase/migrations/20261226110000_resolution_note.sql` | Applied 2026-12-26. `reclamations.resolution_note`, which a team role may write (`team_roles_request_changes`); index `reclamations_history_idx` |
| 91 | `supabase/migrations/20261226120000_undo_keeps_deadline.sql` | Applied 2026-12-26. Undoing a resolve keeps the deadline and the alerts already sent (`request_deadline`); deadlines pushed back by an undo are put right |
| 92 | `supabase/migrations/20261226130000_deadline_settings.sql` | Applied 2026-12-26. The deadlines become settings: `hotels.deadline_*`, `list_items.resolve_minutes`, `set_hotel_deadline()`; `request_resolve_within(hotel, category, priority)` replaces the fixed times |
| 46 | `supabase/migrations/20261208120000_seen_required.sql` | Applied 2026-12-08. Drops `planning_paint()` without `p_seen` and `set_role_rights(role, caps)`; `calendar_event_save()` refuses an edit without `p_seen` instead of saving it unchecked |

### Accounts

| Item | Detail |
| --- | --- |
| Sign-in | Username + password (Supabase Auth). Usernames map to an internal address `<username>@staff.hotel-ses.local`; no email is ever sent |
| Roles | `reception`, `rh`, `gm`, `maintenance`, `housekeeping`, `staff`, `it`, `marketing`, `admin`, read from the employee (`staff.app_role`) on every request: by the database rules (`app_role()`, `app_can()`) and by the pages (`getSession`, RPC `my_account`). The copy in the signed session (`app_metadata.role`) is not trusted for rights, so a change applies at once |
| One record | An account is the employee's `staff` row: `user_id`, `username`, `app_role`. Signed-in roles cannot write those columns (column privileges): only the server does |
| Reading | Follows the role in the database too: the basic role reads the staff directory and its own hours, nothing about rooms, requests or guests |
| New account | Created with a temporary password valid 7 days (`TEMPORARY_PASSWORD_DAYS`); the person must set their own at first sign-in before any page opens. After the deadline, sign-in refuses it and Comptes shows « Mot de passe expiré »: the IT manager resets it. The username is generated from the name as `prenom.nom` (accents removed, a number added when taken). It stays editable, then and later: everything points to the employee's number, so a rename only changes what the person types to sign in |
| Forgotten password | The IT manager or the admin resets it (new temporary password) from Comptes; the chef of the service technique, for their team, from Maintenance |
| Disable | The IT manager or the admin disables an account and can re-enable it; the last active admin cannot be removed, and only an admin manages an admin. Disabling takes effect at once (trigger `staff_access_changed`): the database refuses everything to the account, its sessions end, its open screens reload to the login page, its devices stop getting alerts, its open requests go back to « À prendre », and it is taken out of a live meeting. A password reset also ends the account's sessions. A change of role, service or team lead flag reloads the person's screens with the new rights |

First administrator, once, after the migrations (their employee record is created with the account):

```bash
npm run account:create -- --role admin --name "Prénom Nom"
```

There are no demo accounts: to sign in as someone for a demonstration, reset that person's password from Comptes. Sign-ins you keep for testing can be noted in `demo-accounts.local.txt` (gitignored).

### Scripts

| Command | Does |
| --- | --- |
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Production build (includes the type check) |
| `npm run typecheck` | Type check alone: `next typegen` writes the route types (`PageProps`…), then `tsc` |
| `npm test` | Unit tests (Vitest) of the plain modules in `lib/`: permissions and routes, usernames, avatars, activity-log wording, hours and calendar arithmetic, notifications, messaging, problem, job and service lists, « Autre » suggestions |
| `npx vitest run tests` | Only the database rules (`tests/db/`): the migrations and `supabase/defaults.sql` replayed in an in-memory Postgres 17 (PGlite), then requests and deadlines, rights, messages and groups, calendar and rappels tried as each role. Never touches the real database; `npm test` includes them. `tests/db/platform.sql` stands in for what Supabase provides (accounts, Realtime, cron, storage). Not covered: two people saving at the same instant, and Supabase's own services |
| `npm run start` | Serve the production build |
| `npm run seed` | Add any missing rooms of the hotel plan (`scripts/room_layout.js`) |
| `npm run seed:demo` | Demo staff and their usual week, guests and ~90 days of requests (additive; `--reset` to start over). Needs the secret key |
| `node scripts/refresh_demo_data.mjs` | Demo data only. Makes it coherent and current: every request with its author, its service's employee, who took it and who resolved it, times in order and its guest; stays that follow one another; guests "staying" who have not already left; every employee with an account, phone, skills and hours; every service with a head who works in it (a service with no job in Configuration stays empty); in Gouvernance and the Service technique, 3 requests from the last few hours that nobody has taken yet (« À prendre »); each person's 2 newest requests in hand brought to today, older ones left open resolved; a few absences, worked hours and groups to look at. Demo data ages, so run it before a demonstration; a second run changes nothing |
| `node scripts/hotel_defaults.mjs save` | Write the hotel's setup to `supabase/defaults.sql`: services, problems, jobs, blocks, channels, rights, rooms, groups. Run it after changing Configuration |
| `node scripts/hotel_defaults.mjs reset --keep=<username,…>` | Rehearse the reset before production; add `--confirm="<hotel name>"` to do it (below) |
| `node scripts/seed_roster.mjs` | Give every employee with no working hours on file the starting week (never overwrites) |
| `node scripts/migrate_roster_to_schedule.mjs` | One-off, done 2026-11-30: moved the roster once saved in Storage into `work_schedule` |
| `npm run account:create` | Add one person with their account (the first administrator) |
| `node scripts/one_account_per_person.mjs` | Brings existing data to the rule: real names instead of placeholders, an account for every employee, usernames as `prenom.nom`. Safe to run again |
| `node scripts/sync_account_names.mjs` | Makes every sign-in show its employee's name |
| `node scripts/tunisian_names.mjs` | Rename existing staff, guests and heads of service with Tunisian names, in place |
| `node scripts/test_compliance_endpoints.js [url]` | Security headers, legal pages and sign-in redirects of a running instance; exits 1 on failure |

### Going to production: removing the demo data

`node scripts/hotel_defaults.mjs reset` empties what people did (requests, guests, messages, meetings, events, schedules, alerts, activity log, files) and removes every account not named in `--keep`, which must include an active administrator. It keeps the setup: the hotel, services, lists, rights, rooms (all free and clean) and the automatic groups, which fill up again as accounts are created. Request states and room states are part of the schema. If the setup would change, the whole reset is undone.

Without `--confirm` it only shows what would be left. There is no undo: save the setup and take a dump first (`supabase db dump`). A new database gets the setup from its migrations, then `supabase/defaults.sql`; the logo is uploaded again from Configuration. Planned meetings, such as the chefs' morning briefing, are planned again.

### Continuous integration

`.github/workflows/ci.yml` runs on every push to `main` and every pull request: `npm ci`, `npm run typecheck`, `npm test`, `npm run build`. It needs no secret (every page renders on request; the build reads no database). It does not deploy and holds nothing back: Vercel deploys `main` on its own, so a red run means production may already serve a broken commit.

### Versions

Each release has a number `X.Y.Z` in `package.json`, a git tag `vX.Y.Z` and a GitHub Release whose notes, in French for the hotel, are the version's section of [`CHANGELOG.md`](CHANGELOG.md). `Y` goes up with a batch of features, `Z` with fixes alone; `1.0.0` is the version the hotel signs off for real use. The app shows the version and the commit it was built from (`lib/version.ts`, set at build time by `next.config.ts` from `package.json` and Vercel's `VERCEL_GIT_COMMIT_SHA`) on the sign-in pages and at the bottom of Paramètres.

To release: add the version's section to `CHANGELOG.md` (what is new, by area; the migrations to apply, or none; what is not done yet), run `npm version X.Y.Z --no-git-tag-version`, commit, tag `vX.Y.Z`, push both, then publish the release from the tag with that section as its notes (`gh release create vX.Y.Z --notes-file …`). Apply the migrations it lists before pushing. Every push to `main` still deploys to production on Vercel: the tag marks a version, it does not hold one back.

## Design

| Area | Choice |
| --- | --- |
| Components | easyui.site (copied into `components/ui`), shared views in `components/features` |
| Theme | easyui monochrome tokens, dark and light, defined once in `app/globals.css` |
| Layout scale | One place, `app/globals.css`: page margins, gaps and card padding (`px-page`, `gap-section`, `p-card`, `gap-tile`) change at md and lg; on a phone `text-sm` / `text-xs` are one step larger (15 / 13px) |
| Icons | lucide, mapped per issue type in `lib/icons.tsx`; a service is shown by name alone |
| Pages | Built from `components/features/PageParts.tsx`: what needs action first, in cards with one button at most; the rest as lines; tap for the details. One search bar with « Filtrer », tabs across the width, no box around the page. Never a copy of these parts in a page |
| Tables | `DataTable` where a grid is really needed (Horaires): columns where they fit, a list where they don't, decided by CSS container queries, so the server's HTML is already right and nothing switches after loading |
| Navigation | Sidebar on desktop in sections (`navSections`: the role's daily work, then « Équipe », « Pilotage », « Administration »; one list under 5 pages), and messages, calendar and bell in the top bar. On phones: tabs at the bottom (Accueil, Messages, Calendrier, Notifications) and « Menu » top right with the role's pages |
| Language | French with French typography (’ and a narrow no-break space before `: ; ! ?`) |
| Accessibility | WCAG AA contrast in both themes, skip link, reduced motion respected |

## Stack

| Layer | Technology |
| --- | --- |
| Framework | Next.js 16 (App Router, Turbopack, `proxy.ts`) |
| UI | React 19, Tailwind CSS 4, easyui, Framer Motion, lucide |
| Data | Supabase Postgres with row-level security, Auth, Realtime, `@supabase/ssr` |
| Language | TypeScript |
| Hosting | Vercel |
| Offline | Serwist service worker (`app/sw.ts`), web manifest, install prompts |

## Legal

`/privacy` and `/tos` describe what the app does today: the data it stores, Tunisian data-protection law (loi organique n° 2004-63, INPDP), the session cookie and browser storage. Keep them in step when that changes; `scripts/test_compliance_endpoints.js` checks the essentials.

## License

Proprietary software for hotel operations. Third-party licenses are listed in [LICENSES.md](LICENSES.md).

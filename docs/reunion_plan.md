# Réunions: plan

Status: instant meetings built and shipped on 2026-12-10 (start from a conversation, ring and push, pre-join, link, floating call, meeting lines). Planned meetings on calendar events and the Réunions list are still to do. Below: the original plan.

Plan status before building: Rechecked against the app and the production database on 2026-12-09. LiveKit facts (limits, quotes) come from the first version's check of LiveKit's docs and site on 2026-12-09 and were not re-read in this revision: treat them as unverified until read again.

## Decisions

- No separate calls: a call is a meeting started now.
- Video and audio go through **LiveKit**. Its server is open source (Apache 2.0); the AI Agents framework is a separate SDK we don't use.
- Start on LiveKit Cloud's free tier; move to our own server later (see Hosting). Only the server URL and the two keys change.

## What already exists

| What | Where |
|---|---|
| « Réunions » filter beside Toutes · Non lues · Groupes, with disabled « Démarrer une réunion » / « Planifier une réunion » and « Bientôt disponible » | `MeetingsPane` in `components/features/messages/MessagesView.tsx` |
| « + » above the list: Démarrer / Planifier une réunion; the camera in a conversation's header; ⋮ « Planifier une réunion »; their texts | `NewMenu`, `ThreadMenu` (MessagesView.tsx), `MEETINGS_SOON` in `components/features/messages/parts.tsx` |
| Private live channels: `conversation:<id>` (messages, reads, typing) and `inbox:<staff_id>` (my list changed) | migrations `20261209120000_message_broadcast`, `20261209170000_typing`; `components/app/LiveBadges.tsx` |
| Who is online (green dot, « En ligne ») | presence channel `online`, migration `20261209180000_online`; `useOnline()` in LiveBadges.tsx |
| Phone notifications (web push) | `lib/server/notify.ts`, table `push_subscriptions`: **0 subscriptions today**, so a push alone reaches nobody yet |
| Calendar events with invited people and whole services, rappels, `event.invited` / `event.soon` notifications, who may create what | tables `calendar_events`, `calendar_event_people`, `calendar_event_departments`, `calendar_event_rappels`; `lib/events.ts` (`eventRights`, `canCreateOn`); `app/event-actions.ts` (`calendar_event_save`) |
| Who may see a conversation | `can_see_conversation()` (members; the admin also reads groups, without writing) |

## Two kinds of meeting, one table

- **Instant** (« Démarrer », the camera in a conversation): with exactly that conversation's members. Anyone who may write there starts it: its members. The admin reading a group without being in it cannot (no other rule applies: this is not group management).
- **Planned** (« Planifier »): a calendar event with a meeting attached. Its guests are the event's people and services; who may plan one is who may create that event (`eventRights`). Rappels and `event.invited` come with the event. A repeating event has one room per occurrence (event id + occurrence date).

## Data (one migration)

- `meetings`: id, either `conversation_id` or `event_id` + `occurrence`, `room` (the LiveKit room name), `started_at`, `ended_at`, `started_by`.
- No list of guests of its own: `can_join_meeting(id)` answers from the conversation (`can_see_conversation`, members only) or from the event's people and services. RLS and the token action both use it.
- No new capability: `messages.use` and the calendar rights already decide.

## Ringing

- **In the app, first:** starting a meeting sends a `meeting` broadcast on each guest's `inbox:<staff_id>` channel (LiveBadges already listens there). Any page shows a full-width « Anas vous appelle · Rejoindre / Refuser ».
- **Push, too,** to every guest: presence lives in the browser, so the server cannot tell who has the app on screen. Whoever has it open sees the banner first.
- Before calling, the green dot shows who is online.

## Joining

- A server action checks `can_join_meeting()`, then signs a short-lived LiveKit token with the person's name (LiveKit server SDK). The secret never reaches the browser.
- Page `/meetings/[id]` (routes are in English, like `/messages` and `/calendar`), inside the app shell; full screen on a phone, like an open conversation.

## Meeting lines in the conversation

- New column `messages.kind`: `text` (default) or `meeting`. A missing sender (`sender_staff_id` null) already means "this person's record is gone", so it cannot mark these lines.
- « Réunion démarrée · 14:02 », then « Réunion terminée · 32 min · 4 personnes »: written by the database, never edited or deleted (`message_guard()` refuses any change to a non-`text` line), left out of search (`search_messages()` keeps `kind = 'text'`), shown as a centred line, not a bubble.
- The end and who came: from LiveKit's webhooks (unverified: read their docs before building this).

## Interface: their video, our UI

- LiveKit's `VideoConference` prefab is not used: it is not meant to be extended and its labels could not be translated (first version's check).
- **From LiveKit:** `GridLayout` / `FocusLayout`, `ParticipantTile`, `RoomAudioRenderer`, hooks `useTracks`, `useParticipants`, `useTrackToggle`, `useLocalParticipant`.
- **Ours:** the control bar with our `Button` (« Micro », « Caméra », « Partager l’écran », « Messages », « Quitter »), French toasts, our colours (LiveKit CSS variables such as `--lk-accent-bg`).
- **Chat during the meeting:** the conversation's own thread (`ThreadPane`), in a side panel on a computer and a `ResponsiveSheet` on a phone. LiveKit's chat is not stored, so it is not used. For a planned meeting, the thread is a group made for it (open question: or none).

## Accountability

- Activity log `meeting.start` and `meeting.end`: who, which conversation or event, duration.
- No recording. Said upfront.

## Hosting

- **Now: LiveKit Cloud, free « Build » plan** (first version's figures, unverified here): 5,000 participant-minutes a month, 100 concurrent connections, 50 GB downstream. A 30-minute meeting with 5 people uses 150 minutes: about 30 such meetings a month. Enough for building and the demo.
- **Stay on it** until there is a domain and measured numbers: the planned OVH VPS is one 8 GB machine shared with Supabase and the app, and a TURN relay on port 443 needs its own hostname or IP.
- **Later, self-hosted** (from LiveKit's self-hosting docs, not read yet: unverified): one more container; our own key and secret; signalling port behind TLS and a UDP range open in OVH's firewall; TURN for Wi-Fi that blocks video; the two-phone test again. Measure CPU and memory with several meetings at once before relying on it.

## Limits to state upfront

- No phone-style ringing when the app is closed: a web app gets a push notification, not a ring, especially on iPhone, and nobody has push turned on yet.
- Hotel Wi-Fi often blocks video traffic: a TURN relay is required.

## Order of work

1. Two-phone test on LiveKit Cloud, on mobile data and the hotel's Wi-Fi (the real risk).
2. Read LiveKit's webhook and server SDK docs.
3. Migration (`meetings`, `messages.kind`, `can_join_meeting()`), the token action, a bare `/meetings/[id]`.
4. Instant meeting from a conversation: in-app ring, push, meeting lines in the thread.
5. Planned meetings on calendar events.
6. The Réunions filter lists live, upcoming and past meetings; our control bar and chat panel; checked on web and phone before shipping.

Voice messages are separate and simpler (record, upload to Storage, a player in the thread) and can ship first.

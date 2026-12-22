# Cally v1 specification

Cally helps a group of friends or a team find a date. A host sets up a loose plan, shares one link,
everyone says when they can make it, and Cally ranks the dates. There is no sign-up. It is free and
open source (MIT).

This file is the agreed behaviour. `shared/contract.ts` is the agreed data shape and its limits. If
the two disagree, stop and ask.

## Decisions already made

- Runs as one Cloudflare Worker (API and static React app) with one D1 database.
- One link per event. The group is whoever joins that link. There are no lasting groups.
- No accounts, email addresses, cookies or analytics.
- Answers are Free, Maybe or Busy.
- Warm design with colour-coded answers and a face per person, based on `docs/cal-design-reference.md` and adapted in `DESIGN.md`.

## People and private links

- Everyone, including the host, is a participant with one secret token. The host is the participant
  with `isHost`, and their token also manages the event. There is no separate host token.
- A token has at least 128 random bits. D1 stores only its SHA-256 hash. The API returns it once.
- The browser keeps it in `localStorage` under `cally:<eventId>`. If storage is unavailable, the page
  still works for that visit and says the private link is the only way back.
- The group link is `/e/<eventId>`. The private link is `/e/<eventId>#key=<token>`. The token stays in
  the fragment so it never reaches server logs. On load the page stores the key and removes it from
  the address bar with `history.replaceState`, so a copied address is always the safe group link.
- Opening a private link in a browser that already holds a working token for a different person in
  that event changes nothing until the visitor chooses. A dialog names both people: "Continue as
  Hana" (the default, and what Escape does) drops the link's token, "Switch to Ana" drops the other.
  It says that switching makes this browser forget Hana, and offers Hana's private link to copy.
  Both tokens survive a reload while the question is open. If the browser's own token no longer
  works, or both are the same person, the link's token is used without asking.
- A token the API rejects is dropped and the visitor can join as normal.
- Sharing must make the difference obvious: the group link is for friends, the private link is only
  for you.

## Event setup (`/new`)

- Host's name, title, optional description, optional place, optional rough length, whole days or day
  parts (morning, afternoon, evening), and the dates on offer.
- The name, the dates and who is asking come first. Place, details and length are optional and
  folded, and open by themselves if one has a mistake.
- Dates are picked on a month calendar: tap a day, or drag across several. Past days are disabled in
  the browser. The server does not reject past dates, because it cannot know the visitor's time zone.
- Length is "Not sure yet", a number of hours, or a number of days (a weekend away is 2 days).
  - Lengths of 2 days or more need whole-day granularity and at least one run of that many
    consecutive dates on offer. Both the form and the API check this.
- Dates are plain calendar dates and are never converted between time zones.
- Creating an event makes the host a participant with no answers, then opens the event page.

## Event page (`/e/<eventId>`)

- Anyone with the link sees the details, who has joined, everyone's answers and the ranked dates.
- Each thing is in one place. There is one calendar, for your own answers, and one ranked list, for
  everyone's. A row in the list gives the date, how many can come and who is missing; opening it names
  everyone. The best date starts open. Before anyone answers, the list is folded away.
- The header has the group link, and Edit event for the host. While the host is the only one here, the
  group link is shown in full above the calendar instead.
- Who is in and the private link are folded lines under the list. They matter to few people, rarely.
- A visitor with no token types a name, marks their availability and saves. One save does both.
- Painting: each tap moves a slot on through free, maybe, busy and not answered. A drag gives every slot
  it crosses the first one's new answer. With day parts, tapping the day itself moves all three parts
  together, starting from free if they differ. Mark all as sets or clears every slot at once. Everything
  also works with a keyboard and a screen reader.
- An unanswered slot is shown as unanswered, never as Busy.
- Returning participants can change their name and answers, or leave the event. Once they have
  joined, Save shows only while there is something to save.
- Names are unique within an event, ignoring case and surrounding or repeated spaces.
- Unsaved changes survive a failed save and are clearly marked as unsaved. The page refreshes other
  people's answers when it regains focus, without discarding unsaved changes.
- The host can also edit details and dates, remove a participant, choose the final date, reopen the
  event and delete it. Deleting and removing ask for confirmation in the page, not with
  `window.confirm`.
- Granularity cannot change after creation. Removing a date hides its answers; adding it back brings
  them back. If an edit removes the final window, the event reopens.
- When a date is final, it leads the page for everyone and the calendar goes. The ranked list folds
  away under it: answers stay visible but cannot be changed until the host reopens the event.

## Ranking (`shared/rank.ts`)

One pure function used by the page: `rankWindows(event, participants): RankedWindow[]`.

- A window is one slot, or N consecutive dates on offer when the length is N days (N of 2 or more).
- A person's state for a window is the worst of its slots, in the order busy, unanswered, maybe, free.
- Order by: most people who can come (free plus maybe), then most free, then fewest busy, then
  earliest (morning before afternoon before evening).
- Each result has its slots, the participant ids in each state, and `everyone`, which is true when
  every participant is free or maybe. Windows equal on all three counts are ties and share a rank.
- The page says plainly when no date works for everyone, and names who is missing.

## API

JSON, under `/api`. Auth is `Authorization: Bearer <token>`. Errors use `ErrorBody`. Every response is
`Cache-Control: no-store`.

| Method and path                                  | Who                       | Body               | Success                                             |
| ------------------------------------------------ | ------------------------- | ------------------ | --------------------------------------------------- |
| `POST /events`                                   | anyone                    | `CreateEventInput` | 201 `Joined`                                        |
| `GET /events/:id`                                | anyone                    |                    | 200 `EventView` (an unknown token gives `me: null`) |
| `PATCH /events/:id`                              | host                      | `UpdateEventInput` | 200 `EventView`                                     |
| `PUT /events/:id/final`                          | host                      | `FinalInput`       | 200 `EventView`                                     |
| `DELETE /events/:id`                             | host                      |                    | 204                                                 |
| `POST /events/:id/participants`                  | anyone                    | `ParticipantInput` | 201 `Joined`                                        |
| `PUT /events/:id/participants/me`                | participant               | `ParticipantInput` | 200 `EventView`                                     |
| `DELETE /events/:id/participants/:participantId` | host, or that participant |                    | 204                                                 |

- 400 `invalid` with `fields`, 401 `unauthorised` (missing or unknown token), 403 `forbidden`, 404
  `not_found`, 409 `name_taken` or `event_full` or `final` (answers or joining while a date is final),
  413 for bodies over 64 KB (`invalid`), 429 `rate_limited`.
- The host cannot be removed and cannot leave; they delete the event instead.
- Answers for slots not on offer, or of the wrong granularity, are rejected with `invalid`, except
  that a save may not fail merely because the host removed a date meanwhile: well-formed keys of the
  right granularity for dates no longer on offer are ignored, keeping whatever was stored for them.
- Concurrent joins must not exceed the participant limit or create duplicate names. Enforce this in
  the database, not with a read followed by a write.
- `POST` routes are rate limited per client IP with the Workers rate limiting binding.

## Link previews

`/e/<eventId>` is served by the Worker, which rewrites the title, description and Open Graph tags with
the event's title and host, safely escaped, and marks the page `noindex`. Responses set
`Referrer-Policy: no-referrer` and a sensible Content Security Policy.

Every page shares one preview image, `/og.png`, which shows no event's details. The Worker turns its
address into an absolute one on the domain the page was asked for, as link previews need.

On Cloudflare, plain `http` requests are redirected to `https`, and browsers are told to remember it.

## Not in v1

Accounts, lasting groups, email or push notifications, calendar sync or export, exact clock times, time
zone conversion, comments, automatic deletion of old events.

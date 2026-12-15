# What REPLAY runs on

Everything built and live, and — where it matters — why it is built that way.

This is one of two documents anyone maintains. The other is
[`ROADMAP.md`](ROADMAP.md), for what is not built yet. Dated files under `docs/specs/`,
`docs/implementation/` and `docs/notes/` are write-once records of a moment and
are never revised; do not trust them for current state. `docs/reference/` holds
maintained how-it-works notes for individual subsystems.

**Read the "why" notes before changing something near them.** Each one is a
mistake somebody already made, usually in production, usually at the point
where it was most expensive.

---

## Surfaces

| Surface | Lives at | Deploys by |
|---|---|---|
| Public site (Astro) | `replaycon.in` | push to `main` |
| Admin (React + Vite) | `admin.replaycon.in`, behind Cloudflare Access | push to `main` |
| Attendee app (React + Vite PWA) | `app.replaycon.in` | **`wrangler pages deploy app/dist` — a merge does nothing** |
| Worker (API + cron) | `api.replaycon.in` | `npm run deploy` in `worker/` |

**Deploy order is migration → Worker → Pages.** A Pages build reads Supabase at
build time and fails on a column that does not exist yet.

---

## Public site

The marketing and information surface: programme, tickets, venue, game library,
partners. Server-rendered at build time from Supabase, so **editing data alone
changes nothing until a build runs** — push an empty commit to trigger one.

- **Schedule page** — the two days are tabs, not stacked sections, and the tabs
  are a radio group styled with `:has()` rather than a script: the days switch
  with no JavaScript, arrow keys move between them natively, and both days stay
  in the HTML for search engines. Descriptions are folded into a `<details>` so
  a long day scans as a list of titles, and an item with `signup_mode = 'app'`
  carries an ink "Book on App" pill linking to the attendee app
  (`src/lib/app-link.ts`). Cards are sized for density over presence: on
  desktop a timed row is three columns — when, what, where — on one line, with
  a fixed "when" column so every title starts on the same line down the day.
- **Venue floor plan** — geometry and SVG in `src/lib/venue-map.ts`, zero
  dependencies, shared with the attendee app. The organiser's sketch is the
  source of truth for layout; the CAD sets the outer envelope only. See
  `docs/reference/VENUE_MAP.md`.
- **Game library page** — ~586 titles read at build time from
  `GET /api/catalogue`, the Worker's public projection of `library_titles`. The
  attendee app bundles the same payload so the shelf lists offline.
  BoardGameGeek has closed every scriptable read path except per-game
  enrichment, so the collection list is still harvested through a real browser
  into `src/data/bgg/*.tsv` and merged on demand by `npm run sync:library`. See
  `docs/reference/GAME_LIBRARY.md`.
- **Floor display** (`/floor-display`, 2026-09-11) — the venue projector.
  Unlinked and `noindex`, drawn on a fixed 1920x1080 stage scaled to whatever
  the projector reports. It shows what is on now and what starts in the next two
  hours (paged every 10s, because up to ~14 sessions overlap), rotating partner
  logos, organiser announcements, floor stats, and a "<Name> is in da house!"
  banner for each person's first check-in of the day. Before doors, overnight
  and after the event it switches to a countdown or a sign-off. Rules and copy
  live in `src/lib/floor-display.ts` and are unit-tested; the screen polls
  `GET /api/display/feed` every 15s (`worker/src/display-feed.ts`). The
  programme and logos are also baked in at build time, so a laptop waking onto
  dead wifi still shows the day. **Names are private:** the feed includes first
  names only when the page presents the Worker secret `DISPLAY_KEY`
  (`/floor-display?key=…`, remembered by the browser), so a stranger polling the
  public endpoint cannot watch who arrives. With no key the banners are simply
  skipped. Rehearse with `?at=2026-09-12T14:30&demo=1`.
- **Between editions** (2026-09-24) — once an edition has ended the site stops
  advertising it and recaps it instead. The phase is worked out from the dates
  (`src/lib/site-phase.ts`), never from a status an admin must remember to flip:
  `pre_event`, `live` (same UI as pre-event for now), `wrapped`, or `none`.
  "Today" is the Bengaluru date fixed once per build in `astro.config.mjs`
  (`SITE_TODAY`, which can be set by hand to build as of any date). The edition
  being recapped is the most recent *published* edition that has ended, current
  or not — so marking a draft REPLAY 4 current no longer empties the site, which
  it used to, because the single-current trigger clears REPLAY 3's flag. In
  `wrapped`: the homepage dates band becomes a recap band built from
  `GET /api/recap/:slug` (tickets, bookings, loans — counted in Postgres by
  `edition_recap`, service role only). Its headline is **tickets across the
  edition's days** — "446 tickets across two days", a weekend ticket counted
  once per day — chosen on 2026-09-25 as the deliberately bigger figure over
  unique people through the door (285), which the site no longer cites. It
  includes complimentary tickets, so the copy says "tickets", never "sold"; `/schedule` becomes the record
  of what was on, with booked counts; `/tickets` only collects numbers;
  `/plan-your-visit` holds; `/get-involved` pitches the next edition with the
  last one's figures and shelves prices; `/contact` (2026-09-26) drops its
  ticket questions, the same-day help notice and the "Planning for <dates>?"
  line, and answers the people who ask between editions instead — when and
  where the next one is, where the photos are, how to have a photo taken down,
  receipts and feedback (copy in `src/lib/contact-page.ts`); the header credit
  moves into the recap; the share card changes. A figure that is zero is left out, because
  REPLAY 1 and 2 have no app data (they do have tickets, so their recaps still
  lead with a number). A nightly Worker cron (03:00 IST) fires the
  deploy hook on an edition's first day and the morning after its last, so the
  static site changes phase on its own. Copy lives in `src/lib/recap.ts`. See
  `docs/specs/2026-09-24-between-editions-design.md`.
- **Photos** (`/photos`, 2026-09-24; galleries 2026-09-25) — every ended
  edition with an album link (`editions.photos_url`, set in the Edition drawer;
  Google Photos or Google Drive only), newest first, one card each with a
  cover (`src/lib/album-cover.ts`), downloaded and cropped to 16:9 at build
  time: a Google Photos album's own Open Graph cover, or for a Drive album the
  first *landscape* photo in its gallery (found by reading thumbnail sizes;
  portrait phone shots lose everyone's faces in a 16:9 crop), falling back to
  its first photo. To choose a Drive album's cover, put that photo directly in
  the album's top folder — top-folder photos come first. Every cover is
  fetched and checked before Astro sees it, because a remote image Astro
  cannot transform fails the whole build. Each card opens
  **`/photos/<slug>/`**, a gallery on the site: grid, lightbox with arrow-key
  stepping, Download (Google's original), Share (the photo itself as a file,
  through the Worker's same-origin copy, falling back to the link) and Copy
  link (`?photo=<id>` opens that photo). The page is static; the photos are
  read at view time from `GET /api/photos/:slug` (`worker/src/edition-photos.ts`),
  edge-cached for an hour, so new photos need no rebuild. **Google Photos**
  albums are read from the album's public share page with the parser ported
  unchanged from bgc-website (`worker/src/google-photos.ts`) — undocumented and
  fail-soft: when Google changes the page the gallery says so and links to the
  album. **Drive** folders use the Drive API and need the Worker secret
  `DRIVE_API_KEY` (set 2026-09-26); REPLAY's Drive albums keep one subfolder
  per photographer, and each becomes a "By Amrit" section. A photographer's own
  folders inside theirs fold into the same section — REPLAY 2E's "Forensic
  Files" keeps its 33 photos in a "Videos" subfolder — and nothing deeper is
  read. Without the key, Drive galleries link out. Google Photos videos
  cannot be embedded, so they open on Google Photos to play. REPLAY 3E's album
  is 763 items (604 photos, 159 videos) and takes about nine seconds to read
  cold. Thumbnails load from Google, so `img-src` allows
  `*.googleusercontent.com` and `drive.google.com`.
- **Guild Path discounts** (BGC's membership; four plans from 2026-12-15:
  Initiate, Adventurer, Pathfinder, Guildmaster). Registration asks BGC's
  `POST /api/guild-status` about the phone, and the member's **first** ticket
  gets the discount; a phone that already holds a registration for the edition
  gets none, so a member cannot split one benefit across repeat bookings.
  **BGC decides what each plan is worth here:** its answer carries
  `replay_discount` (`{ percent, max_inr }`), set per plan by BGC's admins, and
  REPLAY applies it as given — 0% means no Guild Path line at all. Until BGC
  sends that number, the tier table REPLAY always used stays in force (Initiate
  20%, Adventurer 100% up to the edition's `adventurer_cap`, Guildmaster 100%).
  `readGuildStatus` (`worker/src/bgc-client.ts`) keeps only fields it
  recognises and treats an unknown tier as no membership, since
  `guild_tier_at_purchase` has a check constraint and an unknown value would
  lose the booking. The form mirrors the maths in `src/lib/guild-discount.ts`.

## Admin

Behind Cloudflare Access. Registrations, editions, users, promo codes,
partners, sponsors, leads, audit log, plus the three event-day screens below.

- **Game catalogue** (`/catalogue`) — what is on the shelf at all, as opposed to
  the library desk, which lends from it. Take a game off the shelf with a
  reason and put it back; add one by pasting a BoardGameGeek link, or by hand
  for a box BGG has never listed; pin a copy count; link an art-less club title
  to its BGG entry, which also merges the duplicate card it was making. Filter
  by owner — each BoardGameGeek collection, shown by the owner's name rather
  than their username, and each name on the BGC sheet — to see what one person
  is bringing and how many boxes; owners come from the private
  `library_title_owners` and `library_owner_names`, which the public page never
  reads. Every
  column has exactly one owner, so `sync:library` can never quietly undo a
  decision made here. Admin-only: the `library` role works the counter, which is
  a different job. Changes reach the public page on the next rebuild and the
  desk immediately.

### Roles and staff (P6, 2026-09-05; `read_only` 2026-09-07; `event_manager` 2026-09-13)

`staff` (email, roles[]) replaced a comma-separated `ADMIN_EMAILS` secret.
Seven roles: `admin`, `basic_admin`, `read_only`, `check_in`, `library`,
`programme`, `event_manager`.

- **`basic_admin` is everything except the staff table.** That is the only
  privilege boundary that matters — a role that can edit staff can grant itself
  every other role.
- **Authorisation is one check in front of all 52 admin routes**, by path
  prefix, in `worker/src/admin/roles.ts`. A route with no rule is admin-only, so
  one added later fails closed rather than open.
- **It is method-aware.** Every member of staff can *read* the programme,
  notices and bookings; only the owning role can write. Bookings read that way
  are redacted — no money at all, phone masked to the last four digits. Every
  money field goes, not only `amount_paid`: leaving the discount would let the
  price be worked out from it.
- **`read_only` is the shared read-only floor and nothing else** — the
  programme, notices, tickets and events, on GET only. That access already
  existed for every desk role; before this the only way to give somebody it was
  to hand them a desk they do not work, which is how a person who wanted to
  watch the schedule ended up able to check people in. It is also the safe
  default for a new volunteer before anyone decides which desk they are on.
  Every desk role contains it, so the admin's role picker treats ticking one
  beside the other as narrowing rather than adding.
- **It is the first role without the dashboard**, which had been true of every
  other role, so `/` now redirects to the first page somebody can actually open
  (`landingFor` in `admin/src/components/nav.ts`). Widening `READABLE_BY_ALL`
  widens this role by exactly one page — do it deliberately.
- **`event_manager` is the first grant that is rows rather than pages.**
  Somebody brought in to run two tournaments gets the events board and *nothing
  else in the admin* — deliberately not even the shared read-only floor, which
  would have handed them every ticket in the edition to change four bookings.
  On that board they see and change only the sessions a full admin has ticked
  for them on the Staff page (`staff_events`). The assignment is the grant: with
  no rows they can do nothing at all, which is the safe direction.
  - The route map lets them reach `/api/admin/events`; *which* sessions is
    decided per request in `worker/src/admin/event-scope.ts`, because a path
    prefix cannot express "these four". The read scope is null — unrestricted —
    for anybody who also holds a desk, since a desk already reads every booking;
    the **write** scope is always their own sessions, so a second role can widen
    what they look at and never what they rewrite.
  - `READ_FLOOR_ROLES` in `roles.ts` is the allowlist of roles carrying the
    read-only floor, and `event_manager`'s absence from it *is* the role. Its
    mirror is `hasReadFloor` in `admin/src/lib/whoami.tsx`, which the nav and
    the events board's roster link both read. Being an allowlist, a role added
    later and left unclassified reaches nothing rather than the floor.
  - Dropping the role clears the assignment, so a re-grant is a decision
    somebody makes again rather than an old list coming back to life. A PATCH
    that does not mention `events` leaves them alone — `null` and `[]` are
    different answers.
  - They are the first role whose whole navigation sat under the phone's More
    sheet, so `mobilePrimaryFor` now promotes a role's pages into the bar when
    nothing is marked primary for it. `mobile: 'more'` is a statement about a
    full admin's crowded bar, not about the page.
- **Cloudflare Access is synced from the table**, so adding somebody is one
  screen rather than a dashboard edit plus a Worker deploy. The sync preserves
  rules it did not create and **never writes an object it could not first
  read** — that is how rules get deleted by accident.
- **The last full admin cannot be removed or demoted**, by a database trigger
  rather than application code, so it holds whichever caller is wrong.

> **Cloudflare renamed Access Groups to "Rule groups"** and put them on the same
> screen as reusable policies, under the same `/policies/` URL. An id copied
> from there could be either, so the sync tries both endpoints.
>
> **`Access: Apps and Policies` and `Access: Organizations, Identity Providers,
> and Groups` are different token permissions.** A token with only the second
> gets 403 on a policy.

### Events board (P7, 2026-09-07)

`/events` in the admin: every bookable session in the current edition at once,
with its confirmed list and its queue. Rosters answered one session at a time,
which is the wrong shape for the questions people stand there asking.

- **One read answers three questions.** `GET /api/admin/events` returns the
  whole edition — sessions with both lists — and the screen derives the
  overview, the per-person view and the CSV from it. That is why there is no
  separate "what has this person booked" endpoint: it is a filter, not a query.
  Three database reads regardless of how big the programme gets.
- **"What has this person booked" had no answer before.** A scanned pass says
  who somebody is and what they have borrowed, and nothing about the seats they
  hold. Finding an attendee here lists every session they are in or waiting
  for, with their queue place.
- **Its permissions are deliberately unlike anything else.** Readable by every
  member of staff (it is in `READABLE_BY_ALL`); writable by `admin`,
  `basic_admin`, and by `event_manager` for the sessions named as theirs. A desk
  role that needs to move somebody outside that uses the session roster it
  already owns, linked from each session — a link an event manager is not shown,
  since the roster is a 403 for them.
- **The payload says whether it was narrowed** (`scoped`), which is what tells
  "nothing has been assigned to you" apart from "nothing is bookable yet". Two
  different problems with two different people to ask. Each session additionally
  carries `can_manage`, because seeing and changing are not the same question:
  an event manager who also works a desk reads the whole board through the desk
  and writes only their own sessions, and a button the Worker refuses is its own
  kind of bug.
- **Adding and removing go through the same functions the roster does**
  (`createSignup` / `removeSignup` in `worker/src/admin/session-roster.ts`),
  which go through the `sign_up_for_session` and `cancel_session_signup` RPCs
  the attendee app uses. A seat freed here promotes and notifies exactly as one
  freed from a phone does. The audit records which screen it came from in the
  `diff`, not as a second action name.
- **Queue position is derived from `signed_up_at` and never stored**, so the
  board reads it the same way the roster does — off the array, in order.
- **The export is one row per person, not per session**, so it sorts in a
  spreadsheet and a host can be handed the lines that are theirs. Sessions with
  nobody in them still get a row: "nobody booked" is the thing somebody at an
  empty table needs confirmed. Phones stay masked, as on the door roster.

> Only sessions with `signup_mode = 'app'` appear. An all-day open-play table
> has no roster to show, and listing it would bury the handful that do.

### Promo codes

Per-edition discount codes with the copy an attendee sees on acceptance,
editable without a site build. A code is a percentage or a flat amount, over
the whole booking or the first ticket only, optionally restricted to one pass,
to a validity window, to a total number of redemptions, and to a number of uses
per phone.

- **`min_quantity` makes a code a bulk discount** — the floor is on the ticket
  count, so "GROUP5, 20% off, five tickets or more" is one code rather than a
  private arrangement. It defaults to 1, which is what every code did before it
  existed.
- **A code below its floor is refused, not applied at zero.** The refusal
  carries the number, so the form says how many tickets are needed instead of
  showing a code that quietly saves nothing. The public form drops an applied
  bulk code the moment the order falls under the floor — including when
  dwindling capacity clamps the quantity down on its own.
- **Redemptions are derived from uncancelled registrations**, never a counter
  column, so a cancellation returns the use to the pool.
- **Promo and Guild Path never stack**: the larger applies, a tie going to the
  Guild Path benefit the attendee already holds.

> The rules are pure functions in `worker/src/promo.ts`, mirrored in
> `src/lib/promo.ts` so the price summary re-prices without a round trip. The
> Worker re-evaluates on submit and is the authority; the mirror is a
> convenience and both sides must move together.

### Check-in (P2A)

Search by phone, check in per day, undo, bulk, roster CSV, and an offline queue
that replays on reconnect. Above the search, a tally per day: tickets sold
against people through the door.

> **The rule that matters is enforced in the database**, not the Worker:
> `enforce_check_in_day_purchased()` makes it impossible to check somebody in
> for a day they did not buy, whatever the caller does.
>
> **`check_in_events` is append-only.** Re-entry is a new row and undo is a row
> naming the row it cancels, so every question is answered by folding events.
> **Arrival and presence are different questions** — stepping out for lunch does
> not un-arrive anybody, and conflating them would revoke the ability to book.
>
> **A guest seat cannot arrive anonymously.** A seat somebody else bought
> carries no identity of its own, and the door is the only moment anyone stands
> in front of the person — a seat that gets through unnamed stays "Guest 2" all
> event. So a name and a 10-digit number are required to check one in, captured
> in the same write as the arrival. Details already on the seat count, so nobody
> is asked twice. Three exemptions, each deliberate: the purchaser's own seat,
> named by the sale; checking *out*, where refusing produces a wrong occupancy
> count rather than a name; and undo. The rule is the Worker's `identityGap`,
> mirrored in the desk UI only so the button says why it is disabled.
>
> **The day tally counts seats, and derives every number.** `expected` is one
> per attendee row on a confirmed registration covering that day — the rows the
> door actually works from, not `registrations.seats`, so a cancelled sale's
> seats fall out on their own. `arrived` and `inside` come from the same event
> fold the buttons use, so a total cannot disagree with the row it was counted
> from and an undo removes its seat from both. The two are shown separately,
> and `inside` only once somebody has checked out: "checked in so far" must not
> fall when a person goes to lunch, while a room count must. Queued offline
> arrivals are not in it yet, and the card says so rather than letting the desk
> learn to distrust the figure.

> **Full admins alone see who is in the building, unmasked.** Everywhere else
> on the desk a phone number is the last four digits, because that is all a
> volunteer verifying somebody at the door needs and a tablet left on a table
> should not be a sheet of 273 numbers. "Who's in" is the exception, for the
> organiser who has to ring the owner of a lost bag or a host who has not shown
> up: every arrival with their own number, the buyer behind each guest seat,
> arrival times in IST, whether they are still inside, and a CSV. Arrival is
> the filter rather than the ticket, so a seat that was sold and never used is
> absent — the roster export already answers who was expected. The route is in
> `ADMIN_ONLY` in `worker/src/admin/roles.ts`, which a basic admin does not
> reach either, and the read is audited.

### Game library desk (P4)

One screen. Scan a pass — or search by phone for somebody without the app — and
it shows what that person has and offers only the action that follows. Plus the
circulation list, a printable ledger, a CSV, and withdrawn copies with a way
back onto the shelf.

> **Staff never pick a mode.** Choosing between "lend" and "return" is the
> mistake a queue reliably produces.
>
> **Decoding is jsQR, not the native `BarcodeDetector`**, which is Chromium-only
> — an iPhone at the counter would have got no scanner at all.
>
> **`Permissions-Policy: camera=()` disables the camera for your own origin
> too.** Chrome enforces it; iOS Safari does not apply it to `getUserMedia`,
> which is why a scanner can work on a phone and fail on a laptop. The admin
> sets `camera=(self)`; the app and site keep `camera=()`.
>
> **The printed ledger carries no phone numbers** — it sits face-up on a counter
> all day. The CSV does, because chasing a missing game needs one.

## Attendee app

Installable PWA. Works offline once opened; the public half needs no pairing.

**Now / Schedule / My Day / Map / Library**, with the pass in the top bar as a
sheet over whatever you were doing rather than a tab.

### Identity (P2B, P2E, P3)

Kiosk-issued 8-character pairing code. No email, no magic link, no OTP.

> **The QR is minted at pair time**, not when the code is issued — it has to
> reach the attendee's device. Re-pairing rotates it, so a lost phone stops
> borrowing games.
>
> **The gate relaxes outside the event** to "arrived on any day this ticket
> covers". Without it, pairing would first run for real at the door on day one.
> The same relaxation exists for library loans, for the same reason.
>
> **The pass reads its name fresh from the attendee record**, not from the copy
> stored at pairing: the desk can rename a seat afterwards, and a pass reading
> "Guest 2" at a door is worse than none.

### Bookings and waitlist (P2C)

Book a session from the app, join a waitlist, get promoted automatically.

> **`RETURNING` on an `UPDATE` yields the NEW row.** `cancel_session_signup`
> read the pre-update status from it, which made the promotion branch
> unreachable and would have frozen every waitlist silently.
>
> **Capacity is enforced by a row-locking RPC**, not by the Worker, which would
> race exactly when it matters.
>
> Sign-up modes are `('none','app')`. `walk-in`, `advance` and `on-site`
> described nothing the app could act on.
>
> **Nobody can hold two overlapping seats.** `sign_up_for_session` refuses a
> booking that overlaps one the attendee already holds, locking the attendee row
> as well as the schedule row so two simultaneous taps cannot slip past each
> other. A queued place counts as held — promotion is immediate, so a waitlist
> can become a seat while the person is sitting in the session it overlaps.
> All-day items clash with nothing (one open-play sign-up must not swallow the
> programme), sessions on a cancelled item never stand in the way of its
> replacement, and touching ends are back to back rather than overlapping. The
> app mirrors the same comparison so it can grey the button out and name the
> clash; the desk gets the clashing title in the refusal.
>
> **A check-in only opens the day it was for.** The app may book sessions on the
> days `bookableDays` returns — during the event, only the day the attendee has
> actually arrived for. A two-day ticket does not let somebody hold Sunday seats
> from their sofa on Saturday. Enforced in the Worker rather than the RPC,
> because the desk signs people up through that same function and is
> deliberately allowed to book somebody who has not arrived yet.

### Game library (P4)

Browse 586 titles with the same filters as the public site, reserve a copy for
five minutes, collect it at the counter.

> **The catalogue is not fetched from the API.** It ships as the same committed
> snapshot the site uses, code-split and loaded on first visit to the tab, so it
> costs nothing for people who never borrow and works when the venue network
> does not. The server is asked only which titles have **nothing free** — a list
> proportional to how many boxes are out, not to the size of the shelf.
>
> **The unit is a copy, not a title.** Three copies of Catan are three
> borrowable things, and a model that counts titles cannot answer "is there one
> left".
>
> **Four rules are partial unique indexes, not application code** — one live
> loan per copy, one live hold per copy, one game at a time per attendee, one
> hold at a time. An index cannot be raced.
>
> **Holds expire lazily.** Nothing sweeps on a timer; the RPCs retire stale rows
> on their way past, so there is no cron that can quietly stop and leave copies
> locked.
>
> **Descriptions are trimmed to 300 characters.** Full BGG text averages ~1,600
> and would take the catalogue chunk from 48KB gzipped to about 300KB, paid on
> first open by everyone.

### Push notifications (P2D)

Hand-rolled Web Push against WebCrypto — Node's `web-push` does not run in
Workers. Cron every minute.

Four triggers, and nothing else:

1. Waitlist promotion, attendee-initiated
2. Waitlist promotion, staff-initiated
3. Urgent or incident announcements, **only on the transition into published**
4. Session reminders, 15 minutes before, to booked **and starred** attendees

> **`ctx.waitUntil` is not optional.** Workers cancel pending work when a
> response returns, so a bare promise means promotions can silently never send.
>
> **Only 404 and 410 prune a subscription.** Everything else increments a
> counter.
>
> **Delivery is at-least-once**; `reminded_at` is what makes a retry safe.
>
> **Reminders cover starred sessions, not only booked ones.** Only 4 of day
> one's 32 published sessions take bookings at all — for the other 28 the star
> is the only way to say "I mean to be there". This reversed an earlier decision
> to keep My Day local: a cron cannot read a phone.
>
> **Routine announcements never buzz anybody.** A channel that fires for
> ordinary news gets switched off before the notice that matters arrives.

---

## Conventions that hold everywhere

- **New tables:** RLS on, `revoke all from anon, authenticated`, minimum grants
  to `service_role`. A bare `grant select, insert` **restricts nothing** —
  Supabase's defaults have already granted the rest, so revoke explicitly.
- **Admin mutations write to `admin_audit_log`**, with `actor_email` from the
  verified Access JWT and never from a request body.
- **Every new HTTP method goes in `CORS_HEADERS`.** The app and API are on
  different origins, so a missing method fails at preflight and surfaces in the
  app as "you are offline". This has happened twice, to `DELETE` and `PUT`.
- Worker handlers are one per file with a colocated `.test.ts`.
- **An edition is called "REPLAY 3E"** — the slug's number plus `E`, for every
  edition — on the site, in emails, calendar entries, ICS files and partner
  invites. Two helpers make it, and nothing else should: `editionLabel` in
  `src/lib/site-phase.ts` and `editionName` in `worker/src/format.ts`, which
  must agree. The older "3rd edition" wording (`editionOrdinal`) is gone.
  `editions.name` stays "REPLAY", and the BGC pass-status contract still
  returns that.

## Shipped but never exercised by a human

Honest gaps. All are covered by tests and by nothing else.

- **The library desk screen.** It sits behind Cloudflare Access and will not
  render locally without a JWT, so every button on it — hand over, take back,
  back-but-damaged, mark lost, put back, print ledger — has only ever been
  driven by a test.
- **Non-admin roles.** Twelve people hold them; nobody has signed in as one.
  Thirty role tests are not the same as a volunteer finding a screen missing.
- **The session-reminder push.** Waitlist promotion has reached a real device;
  this has not. Proving it needs the edition dates to be today.
- **Last call and the closing-time cap**, for the same reason: both rules relax
  outside the event.
- **`ADMIN_EMAILS`** is still set as a Worker secret and read by nothing. Left
  so a rollback has somewhere to land; delete it after the event.
- **The nightly phase rebuild.** It went live on 2026-09-24, after REPLAY 3's
  boundaries had passed, so its first real firing will be REPLAY 4's first day.
  Check the audit log for a `site.rebuild` by `system:phase-cron` that morning.

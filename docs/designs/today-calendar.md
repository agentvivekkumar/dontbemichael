# Today's events on Needs you, and tomorrow when today thins out

Status: CEO review cleared and eng review cleared (2026-12-16). Not built. The final spec section wins over every other part of this file.
Related: `google-workspace.md` (the app's own Google sign in), `studio-home.md` (the shell and its
later "Today" Day Lanes view), `closing-floor.md` (closing time), `less-verbose-ui` (owner rule).

## The ask (owner, 2026-12-16)

"The offices which are connected to calendar, it would be good to see the events coming up that
day and anything next morning towards the end of the day."

## System audit (before Step 0)

- Branch `mit/office-calendar-events-4fa539`, clean, at `3ca764e8` (0.6.3 merged). No earlier work
  on a today or agenda view on `origin/main` since 2026-11-01 (`git log --grep today|agenda|upcoming`).
- The design doc the finder returned (`doubt-stops-a-member.md`) is about another feature; no design
  doc exists for this one.
- Calendar today is **member only**. The app's own Google sign in (`src/main/google.ts`) reads
  events for team members through the `md-google` MCP server and the broker
  (`calendar_list_events`, `src/main/google.ts:217`). The owner never sees events in the app; the
  only owner facing calendar UI is held changes on Needs you (`CalendarHeldCards.tsx`).
- The app already calls Google itself, outside a member, for an approved held change
  (`makeHeldCalendarChange`, `src/main/google.ts:408`), with the same `api()` helper (one retry on
  429 or 5xx, one fresh token on 401, `src/main/google.ts:68`).
- Event text can come from outsiders; the member path screens it (`eventView`, `src/main/google.ts:113`).
- Offices on Claude's own Google Calendar connector (claude.ai) are out of the app's reach: those
  tools exist only inside a Claude Code session (`google-workspace.md`, Problem).
- Shell: the bottom bar already holds a **Next** job chip (`BottomBar.tsx:327`, `NextJobChip`); the
  right column defaults to Needs you; the top bar's clock pill goes away once everyone is in.
- Office time is the computer's local time (`src/shared/officeTime.ts`).
- Google verification: the submitted Calendar scope reason covers listing calendars for the owner
  and the assistant (`docs/google-verification.md:30`) and reading events so an assistant can
  answer (`:31`). A read shown to the owner every 5 minutes is not in that text (corrected by
  spec review, 2026-12-16; see row V1).
- TODOS.md: Google Workspace deferrals (`TODOS.md:174-234`); none overlaps this.

Landscape: menu bar agenda apps show the next meeting with a countdown and a short list (Sideboard,
Næste); planners pair a Today list with Tomorrow (Agendus); some deliver the day's agenda at a set
time (Today Planned). Layer 1: next event plus a short list. Layer 2: today plus tomorrow, timed
digest. Layer 3 (ours): the office already knows who the people in an event are and what is
waiting for them, which no calendar widget knows.

## 0A. Premise

- Real problem: the owner runs the business from this window but has to open Google Calendar to
  know what is next today, and how tomorrow starts once today is nearly done.
- Outcome: at a glance, the rest of today; when little is left today, also tomorrow (D2).
- Do nothing cost: small per day, but it keeps the app from being the owner's one screen.
- Solves the pain directly, for offices signed in with the app's own Google sign in.

## 0B. What exists to reuse

| Sub problem | Reuse |
|---|---|
| Google token and calls | `api()` and `deps.tokens` in `src/main/google.ts` |
| Which accounts have Calendar | `GoogleAccount.services` and `status` (`src/shared/google.ts:36-49`) |
| A card in the column that is never counted | `AllClearTipCard` (`AskMeTab.tsx:509`) |
| Needs attention on a broken sign in | `markGoogleNeedsAttention` (`src/main/google.ts:510`) |
| Closing bar (E5) | `ClosingTimeBar.tsx`, `src/main/closingTime.ts` |

## 0C. Dream state

```
  CURRENT STATE                  THIS PLAN                       12-MONTH IDEAL
  Owner opens Google to see ---> Rest of today on Needs you, ---> A Today view (Day Lanes) where
  the day; members see it        tomorrow when today thins,      events, the team's work and what
  only for their own work        what waits per meeting          waits on the owner sit on one line
```

## Decision ledger

| ID and owner | Contract and evidence | Current | Proposed | Status | Exact approval and scope |
|---|---|---|---|---|---|
| D1 Where (owner) | Owner sees events in the app; reopened on new evidence: All clear closes the column on the next outside click (`App.tsx:391-405`) | Today card at the top of Needs you, plus a next event chip in the bottom bar beside Next job that opens the column on the card | A column stays open / C card only (declined on reopen) | approved (reopened) | First answer 2026-12-16 "Card on Needs you"; reopened by outside voice finding 1; owner answer 2026-12-16 "Card plus a next event chip (recommended)". Coverage 10/10. |
| D2 When tomorrow shows (owner) | The ask, then the owner's answer replacing it | Owner's own rule: no end of day time. When fewer than 3 of today's events are still to come (not yet ended), the card adds Tomorrow with tomorrow's events | A 4 pm / B today done / C setting (all declined) | approved | Owner answer to D2, 2026-12-16: "actually dont worry about towards end of the day, if there are fewer than 3 events for current day then start showing the next day event". Reading recorded: "for current day" = still to come today (the card lists what is coming up); "next day" = the next calendar day, weekends included; tomorrow's list folds after 5 like today's. |
| D2a What counts toward 3 (owner) | D2 answer "fewer than 3 events for current day"; spec review Consistency 4 | Today's events that have not ended yet, all day ones included | B all of today's (declined) | approved | Owner answer to D2a, 2026-12-16: "Still to come (recommended)". |
| F1 Failed reads (owner) | spec review Completeness 1; `googleAuth.ts:283` | Keep the last list; one line per account that failed ("Couldn't read the calendar for a@x.com"), with Sign in again when Google refused the sign in; the card's read will mark the account needs attention, as a member's call does (shared token store) | B hide on failure (declined) | approved | Owner answer to F1, 2026-12-16: "Keep list, say what failed (recommended)". Coverage A 10/10. |
| V1 Google review text (owner) | spec review Completeness 8; `docs/google-verification.md:31` | The build adds one line to the Calendar scope reason: the owner's own Today card shows the day's events from the calendars they chose, read on their computer only; the owner sends it with the next reply to Google | B leave as is (declined) | approved | Owner answer to V1, 2026-12-16: "Add it to the reason (recommended)". Coverage A 10/10. |
| C1 Which calendars (owner) | 0G default; spec review 2 Scope note | Each account's own (primary) calendar, plus calendars shown in Google (`selected`) whose `accessRole` is `writer` or `owner` | A everything shown / C own only (declined) | approved | Owner answer to C1, 2026-12-16: "Own plus ones you edit (recommended)". Coverage 10/10. |
| E4b E4 click (owner) | E4 approved the count only; spec review 2 Scope note | The click clears the department filter, unfolds Show rest if needed, then scrolls to and opens the first matching card | B count only (declined) | approved | Owner answer to E4b, 2026-12-16: "Click opens the card (recommended)". Coverage 10/10. |
| ET1 Entry types (owner) | spec review 3 Scope 1 | Meetings and Gmail bookings show and count; out of office and focus time show, muted, and never count; work location and birthdays never show | B all count / C meetings and bookings only (declined) | approved | Owner answer to ET1, 2026-12-16: "Count meetings and bookings (recommended)". Coverage 10/10. Changed by the owner 2026-12-17 after seeing "Out of office: Fitness" with a NOW badge: out of office and focus time are time blocks, not meetings, so they are no longer requested or shown (option C). |
| S3 Join hosts (owner) | Section 3; invites from strangers | Join only for https links on meet.google.com, zoom.us (and its subdomains), teams.microsoft.com, teams.live.com, webex.com (and subdomains), gotomeeting.com, meet.goto.com; other links get no Join, the event still opens in Google (E2) | B any https (declined) | approved | Owner answer to S3, 2026-12-16: "Known video services only (recommended)". Coverage 10/10. |
| V2 Google timing (owner) | outside voice finding 6; `docs/google-verification.md:39` | Ship the card in the next release; the owner sends the rewritten reason to the reviewer the same day, unprompted | B hold until Google acknowledges (declined) | approved | Owner answer to V2, 2026-12-16: "Ship, send text right away (recommended)". |
| A1 Refresh (owner) | eng outside voice finding 9; `App.tsx` minute tick | The window asks for the list on its minute tick; main keeps one copy per account and re-reads Google only when that copy is over 15 minutes old or does not cover today and tomorrow; a Google account change clears it. No main timers, no wake or focus hooks, no push channel, no generation | Background timers every 5 minutes (declined in favour of the owner's cadence) | approved | Owner answer to A1, 2026-12-16: "in general 5 min is too aggresive. 15 min is a more reasonable time". The answer set the cadence and did not pick a shape; the recommended shape (window asks, copy expires) was taken, as owner rule plan-reviews-decide-small-choices allows for mechanics. Scope: refresh cadence and where the trigger lives |
| P1 Busy day (owner, design) | mockup section 1; §7.6 coral only for you | While any card waits on the owner, the Today card shows the next 2 events then "N more today" (opens the rest in place, stays open until the column hides); with the board clear, the full list (5, then N more) | B bottom after the cards / C top full list (declined) | approved | Owner answer to P1, 2026-12-16: "A: top, short (recommended)" |
| P2 Chip look (owner, design) | mockup section 2; §7.19 Next job chip | Bottom bar beside Next job, own look: clock icon, the countdown first in `indigo-text` 600 ("In 8 min", "Now"), then the title in `ink`; no "Next" label, no mono time | B top bar by the clock / C same look as Next job (declined) | approved | Owner answer to P2, 2026-12-16: "A: own look, bottom bar (recommended)" |
| 2A First read (owner, design) | Pass 2 | Before the first read lands: header plus "Reading your calendar" (`ink-3`); chip hidden; no spinner | Hide the card until read (declined) | approved | Owner answer to 2A, 2026-12-16: "\"Reading your calendar\" (recommended)" |
| 5A Card look (owner, design) | mockup section 3; branding/DESIGN.md §4.2, §7.8 | The anatomy under "Card (D1)" in the final spec | Change first (declined) | approved | Owner answer to 5A, 2026-12-16: "Adopt section 3 (recommended)" |
| 6A Keyboard (owner, design) | Pass 6 | Two stops per row: the row button and Join; waiting and N more as their own buttons; spoken labels; 28 px targets | One stop per row (declined) | approved | Owner answer to 6A, 2026-12-16: "Two stops per row (recommended)" |

## Answered: D1 (owner chose B, Card on Needs you)
Commitment comparison:
Commitment | Source | Current | A | B | C
Where events show | owner ask | nowhere | bottom bar chip, click for the list | card at the top of the Needs you column | Michael posts them in chat
Who reads Google | audit | members only | app, no tokens spent | app, no tokens spent | Michael, tokens every day
Needs a member grant | google-workspace G8 | yes | no | no | yes
Seen with the column minimized | needs-you-minimize | n/a | yes | no | in chat only

Question: D1 — D1: Where should today's events and tomorrow morning show?
Header: Where
A) Bottom bar chip (recommended)
A chip beside Next job shows the next event and how soon ("2:30 Acme call, in 40 min"); a click opens the list. Effort S, risk low, reuses NextJobChip. ✅ always in view, even with Needs you minimized ✅ nothing added to Needs you, which is for things that wait on you ❌ the list is one click away.
B) Card on Needs you
A Today card heads the Needs you column with the list open. Effort S, risk low. ✅ the whole list in view without a click ✅ room for detail ❌ sits among things that need you though it needs nothing ❌ gone when the column is minimized or a panel is open.
C) Michael tells you
Michael posts today's events in the morning and tomorrow morning late in the day. Effort M, risk medium. ✅ reads like a person ✅ he can add context ❌ tokens every day and needs Michael granted Calendar ❌ a message scrolls away; nothing to glance at.

## 0E. Mode

Mode: SELECTIVE EXPANSION (owner answer to the mode question, 2026-12-16, "Selective expansion
(recommended)"; asked, not auto decided). Estimate: about 10 changed files [estimated].

## 0G. HOLD checks inside SELECTIVE

1. Complexity: about 13 files, no new main module, one new pure shared module, one new
   component. Under the threshold for two new services; no challenge needed.
2. Minimum change: a pure "which events and which section" function, a main side reader with an
   in memory cache, three IPC channels (read, open a link by event, push of changes), one card.
   The reader lives in `google.ts` beside `api()`; one new shared module, one new component.
   Estimate after spec review: about 13 changed files [estimated].
3. Invariants kept: Needs you count unchanged by the card (as `AllClearTipCard`); no token ever
   reaches the renderer; no member grant needed or changed; no calendar data written to disk.

Decided here without a question (small mechanics, owner rule `plan-reviews-decide-small-choices`):
- Which calendars: moved to row C1 (a behavior choice, spec review 2). Declined and cancelled
  events are left out.
- All day events show as one line at the top of their day, no time.
- Refresh: when the window gains focus and every 5 minutes while open; in memory only.


## 0F. Cherry-pick candidates (all answered; see ledger rows E1 to E5)

| ID | Felt experience | Shape | Effort | Risk |
|---|---|---|---|---|
| E1 | "Join" right on the card when a call starts within 10 minutes | Meet or other video link from the event, opened in the browser | S | low |
| E2 | Click an event to open it in Google Calendar | event `htmlLink`, opened only if it is on calendar.google.com | S | low |
| E3 | "in 40 min" beside the next event, kept current | renderer timer, once a minute | S | low |
| E4 | An event says what waits on you for its people ("2 waiting for Acme") | match guests' emails to open Needs you items | M | medium |
| E5 | Closing the office shows tomorrow's first events in the closing bar | read the same cache at closing time | S | low |

Ledger rows for the extras (all owner answers 2026-12-16, one question each):

| ID and owner | Contract and evidence | Current | Proposed | Status | Exact approval and scope |
|---|---|---|---|---|---|
| E1 Join (owner) | Event's video link | Join from 10 min before start until end, opens the link in the browser | defer / skip | approved | "Add to this plan (recommended)" |
| E2 Open event (owner) | Event `htmlLink` | Event row opens its Google link, only if https and host calendar.google.com | defer / skip | approved | "Add to this plan (recommended)" |
| E3 Countdown (owner) | Next event only | "in 40 min", "now" while it runs, updated each minute | defer / skip | approved | "Add to this plan (recommended)" |
| E4 What waits (owner) | Needs you feed (`useNeedsYou.ts:29`), `outsideGuests` (`src/shared/google.ts:198`) | An event shows "N waiting on you" when open Needs you items share its outside guests | defer (recommended) / skip | approved | "Add to this plan" (owner took A over the recommended Defer) |
| E5 Closing bar (owner) | `ClosingTimeBar.tsx`, `closing-floor.md` | Closing bar lists up to 3 of tomorrow's events | skip (recommended) / defer | approved | "Add to this plan" (owner took A over the recommended Skip) |

## Accepted scope: the final spec

This section wins over any earlier wording in this file. The spec review sections after it are history,
already applied here.

### Reader (main, `src/main/google.ts`, beside the private `api()`)
1. **Accounts.** Accounts with `services.includes('calendar')`. `connected` ones are read;
   `needs-attention` ones are not read but keep their last list plus an F1 line (F1).
2. **Calendars (C1).** Each account's primary calendar, plus calendars shown in Google (`selected`)
   whose `accessRole` is `writer` or `owner`, leaving out another person's primary calendar: an id
   that is a personal address, meaning it is not the account's own email and does not end in
   `calendar.google.com` (shared, room and imported calendars all have ids like
   `x@group.calendar.google.com`, `x@resource.calendar.google.com`, `x@import.calendar.google.com`, and
   are kept; eng outside voice 1). `calendarList` paged with
   `nextPageToken`, read hourly and on config change, cached by `TodayCalendar` and passed to the reader; a failed `calendarList` with a cached list uses
   the cached list, without one the account fails (F1).
3. **Events.** From local start of today to local end of tomorrow, `singleEvents=true`,
   `orderBy=startTime`, `maxResults=250`, following `nextPageToken` up to 1,000 per calendar (past
   that, the card says the list is cut short). `eventTypes` as a repeated parameter
   (`URLSearchParams.append`): `default`, `fromGmail`, `outOfOffice`, `focusTime` (ET1). Work location
   entries and birthdays are never requested. `GEvent` gains `iCalUID` and `eventType`.
4. **Left out:** cancelled events, and events whose `self` attendee on that copy declined.
5. **Dedupe (at view time, eng outside voice 3).** The reader returns raw rows per account and the
   cache keeps them per account; dedupe runs in `todaySections`, so dropping one account never hides
   an event another account still holds. One row per `iCalUID` plus parsed start instant (the date for all day events). The kept
   copy is the organizer's account, else the first by account order in config, primary calendar first.
   The row keeps every `(accountId, calendarId, eventId, recurringEventId)` copy, for E4.
6. **Outside guests.** Each row carries its outside guests (`outsideGuests`, `src/shared/google.ts:198`);
   the public mail domain rule becomes an exported pure helper beside `PUBLIC_MAIL`.
7. **Failures (F1).** A calendar that fails alone with any error that is not an auth or network error
   (403, 404, 400, 410) is skipped; the account's other calendars
   stay. The account fails when the token, the network or `calendarList` fails, or every calendar
   fails: it keeps its last list and gets one line, "Couldn't read the calendar for a@x.com". A
   refused sign in marks the account needs attention through the shared token store, as a member's call
   does. Sign in again (opens `dbm:settings/connections/google`, as `raiseGoogleCard`) only for
   `invalid_grant`; otherwise the account's stored `statusReason`. Token errors of kind `network`
   (locked keychain, token endpoint offline) and `other` give the F1 line with no Sign in again and no
   mark. A refusal that marks the account also raises the existing counted card (`raiseGoogleCard`,
   `index.ts:1548`), as a member's call does: the Today card itself is never counted, but a broken
   account found by its read does add that one card.
   **Network and 5xx (eng outside voice 5):** a network or 5xx failure retries on the next minute
   tick, not after 15 minutes, and its F1 line shows only after 2 failures in a row; auth failures
   show at once. This keeps the usual wake and unlock reconnect from flashing a line on every account.
   **Accounts not read (eng outside voice 6):** a `needs-attention` account is not read, so its line
   takes Sign in again from its stored state: shown unless the stored reason is the build key one
   (`OTHER_BUILD_REASON`, `invalid_client`), where a new sign in cannot help.
8. **Never stored** on disk, in logs or problem reports; problem reports may carry fixed words only
   (`today: read failed`, `today: cut short`).

### Refresh (A1: the window asks, the copy expires)
- One renderer store (`src/renderer/src/shell/useToday.ts`, set up once at app start like
  `useNeedsYou.ts`, eng outside voice 10) ticks once a minute and calls `today:get`. The card, the chip
  and the E5 closing list all read that store, so the chip works while the column is closed.
- Main (`TodayCalendar`) keeps one copy per account: raw rows, the instant range they cover, when they
  were read. `today:get` returns the cached view at once and starts a read when any read account's
  copy is over 15 minutes old (owner, A1) or does not cover local start of today to end of tomorrow.
  One read at a time; a request during a read sets a "run again" flag (eng outside voice 4). When a
  read lands, rows are kept only for accounts still in config with Calendar.
- A Google account change (added, removed, Calendar lost or regained, signed in again) clears the
  affected copies, so the next tick reads them.
- Accounts are read in parallel, with a 60 second deadline for the whole read (eng outside voice 13).
- Sleep, midnight and focus need no hooks: the first tick after them finds the copy stale or not
  covering today.
- Coverage is per account and by instants (eng outside voice 7): `todaySections` never shows "Nothing
  else today" or "Nothing tomorrow" unless every account with Calendar covers that day; otherwise it
  shows what it has and no empty line.
- Logs: a line on a change of state or a failure only, never per read.

### What shows (`src/shared/todayEvents.ts`, pure, takes `now`)
- **Today:** local midnight to midnight. A timed event shows until it ends; a multi day one that began
  earlier shows today until it ends. All day events use Google's exclusive end date and come first,
  with no time.
- **Counting (D2, D2a, ET1):** after dedupe and the left out rules, count today's meetings
  (`default`) and bookings (`fromGmail`) that have not ended, all day ones included. Out of office and
  focus time show but never count.
- **Tomorrow:** shown when that count is under 3. With nothing in it: "Nothing tomorrow".
- **Empty today:** "Nothing else today", then Tomorrow as above.
- **Fold:** each list shows 5, then "N more", which opens the rest in place; "Show less" folds it back.
- **Midnight:** one tick a minute drives the card, so tomorrow becomes today without a reload.

### Next event chip (D1, reopened; look P2)
- **Look (P2):** the `NextJobChip` shape (40 px, `card`, `line` ring, `shadow-sm`, `r-lg`, 11.5 px
  `ink-2`, max 300 px) with a 15 px clock icon (not the calendar icon Next job uses), then the
  countdown in `indigo-text` 600 ("In 8 min", "In 2h 50m", "Now"), then the title in `ink` with an
  ellipsis. No "Next" label and no mono time, so it never reads as a second job. Tooltip and spoken
  label: "Acme call at 2:30 pm, in 8 minutes. Opens Today on Needs you." Hidden until the first read.
- In `BottomBar.tsx` beside `NextJobChip`: the next of today's timed events still to come, or the
  one running ("2:30 Acme call, in 40 min", "Acme call, now"); a click opens the Needs you column
  scrolled to the Today card, through `openNeedsYou({ focus: 'today' })`: `needsYouFocus` gains the
  focus target, AskMeTab opens Show rest when a blocker folds the card and scrolls to it. The chip is
  added to the All clear outside click exclusions (`App.tsx:401`) so the click never closes the column
  first (eng outside voice 2). Hidden when no account has Calendar or nothing timed is left today;
  shows the F1 state as "Calendar not read" only when every account failed and nothing was ever read.

### Card (D1; look 5A, busy day P1, first read 2A, keyboard 6A)
- **Busy day (P1):** while any card waits on the owner, only the next 2 events of today show, then
  "N more today" (opens the rest in place; stays open until the column hides). With nothing waiting,
  the full list (5, then "N more today"). Tomorrow follows the same short rule while cards wait.
- **Look (5A, mockup section 3):** `card`, `r-xl`, `line` ring, `shadow-sm` (ask cards use
  `shadow-md`, so the calendar sits quieter), padding 12 × 14. Header: 15 px clock icon, "Today"
  `t-ui` 600, the date ("Wed 16 Dec") `t-meta` `ink-3`, an InfoTip at the end. Rows: a 56 px time
  column in mono 12 600 `ink` ("All day" in `t-meta` `ink-3`), the title `t-ui` 400 `ink` on one line
  with an ellipsis, then at the end the countdown (`t-meta` 600 `indigo-text`), "Now" (`t-micro`
  `green-text` on `green-soft`, pill), and Join (primary: `indigo` fill, `on-indigo`, `r-md`, 26 px
  inside a 28 px target). Row min height 30 px, hover `card-2`. "N waiting on you" sits under the
  title as `t-meta` 600 `coral-text` with a 6 px `coral-base` dot (coral only for you). Out of office
  and focus rows in `ink-3`, weight 400. Tomorrow: an 11 px 600 `ink-3` label "Tomorrow, Thu 17" with
  a `line` rule to the end. Empty lines `t-body` `ink-3`. Failure: an amber line (`amber-soft`,
  `amber-text`, `r-sm`, 5 × 8, warning icon) with "Sign in again" in `indigo-text` 600 at the end.
  "N more today" and "Show less" in `t-meta` 600 `indigo-text`, no underline. Every color is a token,
  so dark mode follows.
- **First read (2A):** header plus "Reading your calendar" (`t-body` `ink-3`) until the first read
  lands; never "Nothing else today" before then. No spinner.
- **Keyboard and screen reader (6A):** the card is a labelled region ("Today"). Each row is a button
  that opens the event in Google, spoken "2:30 pm, Acme call, in 8 minutes, opens in your browser";
  Join is its own button after the row ("Join Acme call, opens in your browser"); "N waiting on you",
  "N more today" and "Show less" are buttons. Tab order follows the rows. Focus ring `indigo`.
  The full title is in the tooltip. Logical edges and insets, so Arabic mirrors. No motion.
- In `AskMeTab.tsx`, below the sticky department row (`AskMeDepartmentRow.tsx:85`), after
  `OfficeBreakCard` and `EngineSetupCard`, first above the feed, outside the closing time `inert` lock
  (`AskMeTab.tsx:480`). While a blocker shows alone (`AskMeTab.tsx:113`, owner 2026-12-01) the card
  waits behind the "rest" line with the other cards.
- Shown when any account has Calendar, connected or not. Never counted in Needs you; changes nothing in
  `boardEmpty`, the All clear line or tip, or the column's close on an outside click.
- With nothing ever read and every read failing: only the F1 lines, never "Nothing else today".
- Event text is plain text, never markdown or HTML. A labelled region; each row has one stable label
  ("2:30 pm, Acme call"); fields only, any explanation behind an InfoTip; i18n keys; no dashes in copy.
- Out of office and focus time rows are muted.

### Extras
- **E1 Join:** today's timed events with a video link: `hangoutLink`, a `conferenceData` video entry
  point, else the first https link in `location`, else in the description; from 10
  minutes before start until the end, only for links on the known video hosts (S3). The host check
  runs in main when rows are built, so a row only ever carries an approved Join URL; the renderer opens
  it with the existing `app:openExternal` (`index.ts:7672`), as every other link in the app does (eng
  outside voice 8: a key lookup channel added no safety there). Host shown on hover.
- **E2 Open:** a click on a row opens its `htmlLink` the same way (checked when the row is built), only when https on `www.google.com`
  with a path starting `/calendar/`, or on `calendar.google.com`. Google links get
  `authuser=<account email>` so a second account's event opens in that account.
- **E3 Countdown:** today's timed events only, never all day or Tomorrow. The next not yet started
  event: "in 40 min" (rounded down, "in 1 min" last), from an hour "in 2h 50m", whole
  hours "in 2h" (owner, 2026-12-24: rounding down read almost an hour too close); "now" from
  start to end; overlapping running events each say "now". `aria-hidden`.
- **E4 What waits:** an event's outside guests match (a) waiting email proposals only, by addresses
  parsed from `to` and `cc` (names and brackets dropped) and from `people[]` for group emails, by exact
  address or same business domain (never a public mail domain); (b) held calendar changes on any copy's
  `(accountId, eventId)`, a hold whose `eventId` equals the row's `recurringEventId`, or a hold inviting
  or removing one of the guests. A group email or a hold counts once. Member questions never match.
  Matching is pure, in the renderer, from the feed it already has (`useNeedsYou.ts:46-50`).
- **E4b Click:** clears the department filter, opens Show rest if needed, scrolls to and opens the first
  matching card (`setFilter(null)`, `setShowRest(true)`, `setOpenId`, `AskMeTab.tsx:314`). While opening
  or closing locks the cards, the count shows but does not click.
- **E5 Closing bar:** up to 3 of tomorrow's events (time and title), on one row under the progress
  line after a `line` rule: "Tomorrow" `t-meta` 600 `ink-3`, then each event as mono 12 600 time and
  `t-ui` title, 14 px apart (mockup section 4). Shows the cache at once; a stale
  cache starts a read with a 5 second limit and updates the list if it lands; a failed read shows
  nothing. Never delays closing. Closing to switch business shows it too.
- **V1:** one line added to the Calendar scope reason in `docs/google-verification.md`: the owner's own
  Today card shows the day's events from the calendars they chose, read on their computer only. The
  owner sends it with the next reply to Google.

### Not changed
Members, grants, Michael, schedules, the broker and the `md-google` tools.

## Spec review round 1 (2026-12-16): history, applied into the final spec

Reviewer score 6/10, FAIL (Completeness, Consistency, Clarity, Feasibility; Scope PASS). Each item
below was checked against the code at `3ca764e8` and is needed for behavior already approved, so it
is applied without a new question. Items that changed behavior became rows D2a, F1 and V1 (all approved).

**Reader and refresh (Core 1 and 2, E5).**
- Main drives refresh, not the card: one timer per open business while at least one connected
  Calendar account exists, every 5 minutes and on window focus. The card and the closing bar both
  read main's cache; E5 reads fresh when the cache is older than 5 minutes. Reads stop while no
  Calendar account exists.
- Duplicates: the same event on two accounts or two calendars shows once, keyed by `iCalUID` plus
  start. The kept copy is the one on the account whose email is the organizer, else the first.
- Recurring: `singleEvents=true`; each row keeps `id` and `recurringEventId` (for E4).

**Day edges (`src/shared/todayEvents.ts`, pure, takes `now`).**
- "Today" is local midnight to midnight. A timed event shows today when it has not ended and
  started before tomorrow; a multi day timed event that began yesterday shows today until it ends.
- All day events use Google's exclusive end date: an all day event covers its start date up to,
  not including, its end date. One running today shows today, first, with no time.
- Midnight with the window open: the card works from one tick a minute (the same tick E3 uses),
  so at local midnight tomorrow becomes today without a reload, and main reads again.

**Card (Core 4).**
- Exact slot: in `AskMeTab.tsx`, first in the scroll list, above `OfficeBreakCard`,
  `EngineSetupCard` and the department row; outside the closing time `inert` lock so Join stays
  clickable during closing.
- It changes nothing else: not the Needs you count, not `boardEmpty`, not the All clear line or tip,
  not the column's close on an outside click.
- "4 more" opens the rest of that list in place; "Show less" folds it back.
- Countdown (E3): under an hour "in 40 min" (rounded down, "in 1 min" at the last minute), from an
  hour "in 2h 50m" ("in 2h" on the hour), "now" from start to end. Only the next not yet started event, or the
  one running; when two run at once, both say "now".

**Links (E1, E2).**
- E2: Google's `htmlLink` is `https://www.google.com/calendar/event?eid=...`. Open only https links
  on `www.google.com` with a path starting `/calendar/`, or on `calendar.google.com`.
- E1: the video link comes from outsiders: https only, and the host shown on hover. Both go through
  `openExternalGuarded` (`src/main/openExternal.ts:11`) after their own check in main, never a raw
  URL from the renderer.

**E4 matching.**
- Main sends each event's outside guests with it (`outsideGuests` needs the business config the
  renderer lacks), and the domain rule moves to an exported pure helper beside `PUBLIC_MAIL`
  (`src/shared/google.ts:186`).
- Waiting emails: only proposals still waiting; addresses from `to` and `cc` parsed as a list of
  addresses (names and brackets dropped), and from `people[]` for group emails (`mailProposals.ts:84`).
- Held calendar changes: same account and event id, or same account and `recurringEventId`, or
  inviting or removing one of the guests.
- The click: clears the department filter, opens "Show rest" if the card is folded there, then
  scrolls to and opens the first matching card.

**Tests (pure module and matching).** The D2 threshold at 2, 3 and 4 left; an event that has
ended drops out; all day exclusive end; a multi day event; midnight rollover with a fixed `now`;
dedupe across two accounts; E2 host check (google.com/calendar yes, google.com/search no,
http no); E4 by exact address, by business domain, public domain never, group email `people[]`,
recurring instance against a series hold.

## Spec review round 2 (2026-12-16): history, applied into the final spec

Reviewer score 7/10, FAIL (Scope PASS). Checked against `3ca764e8`; applied without a question
unless it is a behavior choice (rows C1 and E4b).

- **Event types (small mechanic, decided):** request `eventTypes=default,outOfOffice,focusTime`;
  working location entries and birthdays never show or count.
- **Paging:** `maxResults=250` and follow `nextPageToken`, up to 1,000 events per calendar for the
  two days; past that the card says the list is cut short. `calendarList` paged the same way.
- **Where the reader lives:** in `src/main/google.ts`, beside `api()` (private there), as
  `readTodayEvents(deps)`; no new main module.
- **Accounts:** the reader reads accounts with Calendar that are `connected`; accounts with Calendar
  in `needs-attention` stay on the card as F1 lines only. The card shows when any account has
  Calendar, connected or not.
- **F1 lines:** Sign in again only for `invalid_grant`; for any other refusal the account's stored
  `statusReason` (for another build's key it already says sign in will not help). "Last list" is
  kept per account. With nothing ever read and every read failing, the card shows only the failure
  lines, never "Nothing else today".
- **Midnight:** main schedules a read at the next local midnight, so the new Tomorrow is read at once.
- **Empty Tomorrow:** when the threshold shows Tomorrow and it has nothing, one line "Nothing tomorrow".
- **Dedupe key:** `iCalUID` plus the parsed start instant (the date for all day events). The merged
  row keeps every `(accountId, eventId, recurringEventId)` copy, so E4 matches a hold on any copy.
- **Declined:** an event is left out when the `self` attendee on that copy declined.
- **Countdown and Join:** today's timed events only; never all day events, never Tomorrow.
- **Closing bar (E5):** never delays closing. It shows the cache at once; a stale cache starts a read
  with a 5 second limit and updates the list if it lands; a failed read shows nothing. Closing to
  switch business shows the list too (same bar).
- **Slot:** below the sticky department row (`AskMeDepartmentRow.tsx:85`), first in the list under
  it, above `OfficeBreakCard` and `EngineSetupCard`; outside the `inert` lock (`AskMeTab.tsx:480`).
- **E4 count:** a group email counts once; a held change counts once. While opening or closing
  locks the cards, the count shows but does not click.
- **Accessibility:** the countdown is `aria-hidden`; each event row has one stable label ("2:30 pm,
  Acme call"); the card is a labelled region.
- **Copy:** new words go through i18n keys; the card is fields only, any explanation behind an
  InfoTip (owner rule `less-verbose-ui`); no dashes in copy.

## Spec review round 3 (2026-12-16): history, applied into the final spec

Score 7/10, FAIL. Applied: account config changes reset the cache and timer; one failing calendar
is skipped, not the account; Sign in again target; Core text rewritten to C1; empty today and
empty Tomorrow lines stated together; needs attention accounts keep their last list; superseded text
replaced by the final spec; counting after dedupe over the counted types; dedupe order; 60 second
focus gap; `eventTypes` as a repeated parameter. Behavior choice asked: ET1.

## Spec review outcome

Three reviewer launches (the cap). Scores: 6, 7, 7 (prior review scores 6 and 7; latest 7).
Issues reported: 8+4+4+0+4 (round 1, 20), 7+5+6+2+3 (round 2, 23), 3+4+3+1+1 (round 3, 12).
Round 3 issues verified against the amended text: 12 of 12 applied. Spec not re-verified by a
reviewer after round 3 (cap reached).

## 0H. Document approval

Owner answer, 2026-12-16: "Approve and continue (recommended)", for this plan and the CEO summary
(`~/.gstack/projects/agentvivekkumar-dontbemichael/ceo-plans/2026-12-16-today-calendar.md`) as of
that moment. Implementation stays unapproved until built and reviewed.

## 0I. Temporal interrogation

```
  HOUR 1 (foundations):  GEvent gains iCalUID and eventType; eventTypes is a repeated query
                         parameter; api() is private, so the reader lives in google.ts.
  HOUR 2-3 (core logic): todayEvents.ts: day edges with all day exclusive end, dedupe by instant,
                         D2/D2a/ET1 counting, fold. Pure, takes now. Most of the tests land here.
  HOUR 4-5 (integration): timer per business, generation number for config changes (Section 4),
                         push channel, slot in AskMeTab below the sticky row, E4 feed matching with
                         addressesIn (src/shared/mailHolds.ts:41), E5 in ClosingTimeBar.
  HOUR 6+ (polish/tests): countdown rounding, aria, i18n, InfoTip, V1 line, FEATURES.md.
```

Effort: human team about 4 to 5 days; CC + gstack about 5 to 7 hours [estimated, corrected by outside voice finding 7]. No feasibility blockers.

## Review sections

Current scope: SELECTIVE EXPANSION (owner chose it). Accepted: D1, D2, D2a, E1, E2, E3, E4, E4b,
E5, F1, V1, C1, ET1 (ledger answers). Deferred: none. Rejected: the bottom bar chip and Michael
telling the day (D1), the 4 pm and own time rules (D2). Pending: none at this point.

### Section 1: Architecture

```
  GOOGLE (calendarList, events)                      RENDERER (one window = one business)
        ^                                             AskMeTab
        | api(): 1 retry on 429/5xx, fresh token      ├─ sticky department row
        |        on 401                               ├─ TodayCard  <── today:changed (push)
  MAIN  |                                             │    ├─ todayEvents.ts (pure: sections,
  google.ts  readTodayEvents(deps)                    │    │   counting, fold, countdown)
     ├─ GoogleTokens (shared with members; a          │    ├─ waitingFor(row, feed) (pure, E4)
     │   refused refresh marks needs attention)       │    └─ clicks: today:open(key, 'join'|'event')
     └─ todayCache (memory, per business)             ├─ OfficeBreakCard, EngineSetupCard, feed
  todayTimer: 5 min, midnight, focus (60 s gap),      └─ (inert lock while closing)
     config change -> generation++ and read now      ClosingTimeBar <── today:get (E5, 5 s limit)
  today:open -> look up link by key -> host check -> openExternalGuarded
```

- Boundaries: tokens and URLs stay in main; the renderer gets rows (title, times, location, guests
  count, outside guest addresses for E4, key) and sends back only keys.
- New coupling: TodayCard reads the Needs you feed (already in the column) for E4. Justified: no new
  read, one pure function.
- Scale: per read, 1 calendarList call per account (hourly, see Section 7) plus 1 events call per
  calendar per page. 3 accounts x 4 calendars = 12 calls each 5 minutes, about 3,500 a day [estimated];
  Google's Calendar quota is per project and far above this per user, but the project's quota is shared
  by all installs (Section 7).
- Single points of failure: Google itself; the token store (shared with members, unchanged).
- Rollback: a release without the card; nothing stored, nothing to migrate. Minutes after the release.
- Value test: the card is the product, not a report about the work.

Decision gate: no new choices. No issues beyond those already applied.

### Section 2: Error and rescue map

```
  CODEPATH                    | WHAT CAN GO WRONG                 | CLASS
  ----------------------------|-----------------------------------|------------------------------
  readTodayEvents: token      | refresh refused (invalid_grant)   | GoogleAuthError invalid_grant
                              | build key refused                 | GoogleAuthError invalid_client
                              | no stored sign in                 | GoogleAuthError invalid_grant
  api(calendarList)           | offline, timeout                  | GoogleApiError 503
                              | 429 after one retry               | GoogleApiError 429
                              | 5xx after one retry               | GoogleApiError 5xx
  api(events) one calendar    | 403 (access lost), 404 (gone)     | GoogleApiError 403/404
                              | malformed JSON                    | api() returns null
                              | more than 1,000 events            | cap reached
  event parsing               | missing start, bad date           | row dropped
  today:open                  | key unknown (list moved on)       | not found
                              | link not https or host not allowed| refused
                              | open fails                        | openExternalGuarded error
  E5 read at closing          | slower than 5 s                   | timeout
  config change mid read      | stale result for removed account  | generation mismatch

  CLASS                 | RESCUED | ACTION                                  | OWNER SEES
  ----------------------|---------|-----------------------------------------|---------------------------
  invalid_grant         | Y       | mark needs attention; keep last list    | F1 line + Sign in again
  invalid_client        | Y       | mark; keep last list                    | F1 line + stored reason
  503 / 429 / 5xx       | Y       | keep last list; next tick retries       | F1 line until a read works
  403/404 one calendar  | Y       | skip that calendar, keep the others     | nothing (others shown)
  all calendars fail    | Y       | as account failure                      | F1 line
  null JSON             | Y       | treat as that calendar failing          | as above
  cap reached           | Y       | keep first 1,000                        | "List cut short" line
  bad row               | Y       | drop the row                            | nothing
  key unknown           | Y       | do nothing, refresh                     | nothing
  link refused          | Y       | do nothing                              | Join or row not shown at all (checked when rows are built)
  open fails            | Y       | log fixed words                         | nothing (the browser did not open)
  E5 timeout            | Y       | keep cache or nothing                   | closing goes on
  generation mismatch   | Y       | drop the result                         | nothing
```

No catch alls: each class above is handled by name. Logged: fixed words with counts (Section 8).
GAP check: none unrescued.

Decision gate: no new choices; the link check moves to row build time so a refused link never shows a
dead button (repair of E1/E2's approved "only https on these hosts", applied).

### Section 3: Security and threat model

| Threat | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Phishing link in a stranger's invite gets a trusted Join | Med | High | S3: known video hosts only; host on hover |
| Event title or notes carry script or markdown | Med | Med | Plain text only, no markdown, no HTML (final spec, Card) |
| Renderer asks main to open an arbitrary URL | Low | High | Renderer sends only a key; main looks up and checks the link |
| Token reaches the renderer or a log | Low | High | Tokens stay in main; rows carry no token; fixed words only in reports |
| Calendar spam (auto added invites) fills the card | Med | Low | Declined filtered; spam shows as a row with no Join and no outside link; the owner can decline it in Google |
| Calendar data leaves the computer | Low | High | Read straight from Google to this app; never sent to members, models or us; V1 tells Google |
| Overlaid people's events shown as the owner's | Med | Low | C1: own plus writable calendars only |
| An LLM sees event text | n/a | n/a | No model in this path; members are unchanged |

Decision gate: S3 asked and approved. No other issues.

### Section 4: Data flow and interaction edge cases

```
  INPUT (Google JSON) -> VALIDATE (start parses, type allowed, not cancelled or declined)
     -> TRANSFORM (dedupe by iCalUID + instant, outside guests, link check, key)
     -> CACHE (memory, per account, with generation) -> OUTPUT (push rows; card sections)
  shadows: nil body -> calendar fails | empty items -> no rows (not a failure) | bad date -> drop row
           timeout -> F1 | duplicate -> merged | stale (config changed) -> dropped by generation
           text with odd unicode or very long -> shown as text, clipped to 200 chars per field
```

Async ordering (invariant: the card never shows events of an account that is gone or has no Calendar,
and never a result older than the latest config):

```
  read A (gen 4)          config change (remove acct X)        cache
  start, await Google ...                                       gen 4
                          gen -> 5, drop X, read B (gen 5)      gen 5, X gone
  ... A returns (gen 4)                                         A dropped: 4 != 5
                          B returns (gen 5)                     stored
```

Other order: B returns first then A: A is dropped the same way. Mechanism: the generation number
checked when a result lands. Also: one read in flight per business means a tick during read B is skipped,
not queued twice. Test: a controlled pause and release of two reads in both orders.

| Interaction | Edge case | Handled | How |
|---|---|---|---|
| Join | double click | yes | main ignores a second open of the same key within 2 s |
| Join | event ended while the card was open | yes | the minute tick removes Join at the end |
| Open event | list refreshed between show and click | yes | key unknown, nothing happens |
| N more | list shrinks to under 5 while open | yes | fold text hides when nothing is folded |
| N waiting click | matching card already answered | yes | matching runs at click time; none left, nothing happens |
| N waiting click | column minimized | n/a | the card is not shown when minimized (D1) |
| Card | 0 accounts with Calendar | yes | no card |
| Card | 40 events today | yes | fold after 5; cap 1,000 per calendar |
| Closing bar | read slower than 5 s | yes | cache or nothing; closing never waits |
| Midnight | window left open | yes | minute tick plus a midnight read |
| Sleep | laptop wakes hours later | yes | focus read (60 s gap) and the minute tick recompute; the 5 minute timer catches up |

Decision gate: the generation number is a repair needed for the approved "drop cached lists of accounts
that are gone" invariant (round 3); applied. No new choices.

### Section 5: Code quality

- Fits existing patterns: the reader beside `api()` like `makeHeldCalendarChange`; the card like
  `AllClearTipCard`; pure shared module with node tests like `weeklySchedule.ts`.
- Reuse: `addressesIn` (`src/shared/mailHolds.ts:41`) for E4's address parsing, not a new parser;
  `outsideGuests` and the exported domain helper; `openExternalGuarded`.
- `AskMeTab.tsx` already holds many cards: the card is its own component (`TodayCard.tsx`) and AskMeTab
  only places it and passes the E4b handler.
- Complexity watch: the counting and section function branches on type, all day, ended, tomorrow and
  fold; split into `rowsForDay`, `counts`, `sections` so none branches more than 5 times.
- Naming: `readTodayEvents`, `todaySections`, `waitingFor`, `joinHostAllowed`.

Decision gate: no new choices. No issues beyond those above (applied as implementation notes).

### Section 6: Tests

```
  NEW THING                         TYPE         HAPPY                     FAILURE / EDGE
  todaySections (pure)              unit         3 left -> no Tomorrow     2 left -> Tomorrow; ended drops out;
                                                                           all day exclusive end; multi day;
                                                                           midnight rollover; OOO/focus never count;
                                                                           empty today + empty tomorrow lines; fold 5
  dedupe                            unit         two accounts -> one row   offsets differ, same instant -> one row;
                                                                           keeps both copies for E4
  joinHostAllowed / eventLinkOk     unit         meet, zoom sub, teams     http no; evil.com no; google.com/search no
  waitingFor (E4)                   unit         exact address             business domain yes; gmail.com no; group
                                                                           people[]; recurring hold on series id;
                                                                           answered proposal no; counts once
  readTodayEvents (main, fetchImpl) integration  2 accounts, paging        one calendar 403 skipped; calendarList 503
                                                                           -> F1; invalid_grant -> marked; cap 1,000;
                                                                           eventTypes repeated in the URL; declined out
  generation ordering               integration  in order                  both completion orders, stale dropped
  today:open                        integration  key -> open               unknown key; refused host; double open 2 s
  TodayCard (renderer)              component    rows, countdown           no card with 0 accounts; F1 lines only on
                                                                           first failure; not counted in Needs you
  ClosingTimeBar E5                 component    3 of tomorrow             5 s timeout -> nothing, closing goes on
```

Assertion check (`no_claim`): pure tests prove sections, counting, dedupe and matching
(no_claim=Google's real response shapes; mocked by fixtures copied from the API reference). Main
integration proves paging, failures and marking (no_claim=real network and Google quota; fetchImpl mock).
Card tests prove placement and not counted (no_claim=visual layout; checked by /design-review after build).
2 am Friday test: midnight rollover with a fixed clock. Hostile QA: a stranger's invite with an evil.com
video link and `<script>` in the title. Chaos: config change while two reads are in flight.
Flakiness: every time based test takes `now`; no real timers or network.
No LLM or prompt change: no eval suites apply.

Decision gate: these tests are the directly required proof of approved behavior; no extra verification
scope added. No new choices.

### Section 7: Performance

- Calls: calendarList once an hour and on config change (small mechanic, decided), events per calendar
  each 5 minutes. About 3,500 calls a day for 3 accounts and 4 calendars [estimated]. The Google project
  quota is shared by every install: at 100 installs that is about 350,000 a day [estimated], under
  Calendar's default of 1,000,000 queries a day per project [re-measure before gate: check the Cloud
  console quota page]. Per user limits are per minute and far above 12 calls in a burst.
- Memory: at most 2 days of events, capped at 1,000 per calendar: well under 1 MB.
- Renderer: one tick a minute; matching is events x waiting items, tens by tens.
- Slow path: a read of 4 calendars with one 5xx retry, about 2 to 3 s [estimated]; off the UI thread.

Decision gate: no new choices.

### Section 8: Observability

- Main log line per read: business id, accounts read, calendars read, rows, failures by class, ms.
  Never titles, addresses or links.
- Problem reports: fixed words only, `today: read failed (<class>)`, `today: cut short`,
  `today: open failed` (owner rule `improve-telemetry-when-diagnosis-is-hard`).
- Owner facing: F1 lines are the alert; Settings already shows needs attention.
- Debuggability: a report three weeks later shows read counts and failure classes per account index.
- No new telemetry is sent anywhere.

Decision gate: no new choices.

### Section 9: Deployment and rollout

- No migration, no stored data, no flag: the card appears only for offices with a Calendar account.
- Ships in the next release, Mac and Windows (owner rule `windows-ships-every-release`).
- Forks without the Google key: no Google accounts, so no card.
- V1: the owner sends the new scope reason line with the next reply to Google's reviewer.
- Post release check: open an office with a Calendar account; the card lists today; a failed sign in
  shows its line; Join on a Meet event 10 minutes before.
- Rollback: next release without the card; nothing to undo.

Decision gate: no new choices.

### Section 10: Long term

- Debt: one more card in AskMeTab (kept in its own component). Reversibility 5/5.
- Path: `todaySections` and the reader are the base for the Day Lanes Today view (`studio-home.md`).
- Platform: E4's `waitingFor` is the first link between calendar people and owner work; the same match
  can later tell Michael who a meeting is with.
- Retrospective: E5 and E4 were taken over the recommendations; both are small and independent, and
  neither carries other scope. No rejected expansion is load bearing.

Decision gate: no new choices.

### Section 11: Design and UX

```
  Needs you column
  ┌ department row (sticky) ┐
  ┌ TODAY ────────────────────────────── a@x.com ⓘ ┐
  │ All day   Team offsite                         │
  │ 2:30 pm   Acme call      in 40 min  [Join]     │
  │           2 waiting on you  ->  opens card     │
  │ 4:00 pm   Focus time (muted, not counted)      │
  │ TOMORROW (fewer than 3 left today)             │
  │ 9:00 am   Standup with Rhea                    │
  │ 3 more                                         │
  │ Couldn't read the calendar for b@y.com [Sign in again] │
  └────────────────────────────────────────────────┘
  OfficeBreakCard / EngineSetupCard / feed ...
```

| Feature | Loading | Empty | Error | Success | Partial |
|---|---|---|---|---|---|
| Today card | nothing until the first result (no spinner) | "Nothing else today" | F1 lines, last list kept | rows | some accounts failed: rows plus lines |
| Tomorrow | n/a | "Nothing tomorrow" | as above | rows | folded after 5 |
| Join | hidden | hidden | hidden | button | hidden for unknown hosts |
| N waiting | hidden | hidden | n/a | link | count shows, no click while locked |
| Closing bar list | nothing | nothing | nothing | up to 3 rows | n/a |

- First, the next event and how soon; second, what waits on the owner for it; third, tomorrow.
- Keyboard: rows and buttons are tabbable; Enter opens; focus ring tokens from `branding/DESIGN.md`.
- Fields only, InfoTip for the Tomorrow rule; no dashes in copy.
- Recommend `/plan-design-review` before building (installed), with mockups in HTML/CSS only (owner rule).

Decision gate: no new choices.

## Outside voice (Claude Plan subagent, native fallback)

Codex not run: the owner allows Codex only as the DeepSeek adversarial pass (memory
`codex-adversarial-only`), so the bounded native fallback ran (Plan subagent, completed inside the
five minute timer). Native findings: no outside coverage credit.

| # | Sev | Finding | Disposition |
|---|---|---|---|
| 1 | High | All clear closes the column on the next click; the card hides | Reopened D1; owner chose card plus chip |
| 2 | Med | Card above blockers breaks "shows alone" | Applied: after blockers, behind the rest line while a blocker shows (keeps owner rule 2026-12-01) |
| 3 | Med | Sleep and midnight can show a false free day | Applied: resume and unlock reads, wall clock re-arm, covered dates (keeps F1) |
| 4 | Med | Join seldom shows except Meet | Applied: location then description links, same S3 hosts (delivers E1) |
| 5 | Med | C1 lets a colleague's writable primary in | Applied: another person's primary left out (delivers C1). Per calendar switch not added (new scope) |
| 6 | Med | V1 contradicts "only on the owner's request"; timing | V1 rewrites that sentence; V2 asked, ship and send the same day |
| 7 | Med | Too much in one change; estimate | Declined split: owner rule one running branch, one PR per release. Estimate corrected to 5 to 7 hours CC |
| 8 | Low | Links open in the wrong Google account | Applied: `authuser` |
| 9 | Low | Token errors network and other missing | Applied in F1 and the error map |
| 10 | Low | Background read raises a counted card | Factual correction stated in the spec |
| 11 | Low | calendarList cache, report words, all windows | Applied |
| 12 | Low | DST and case in tests | Applied in tests (Section 6 additions below) |

Section 6 additions: tests pin `TZ`, add 23 and 25 hour DST days, and a mixed case address in E4.
Error map additions (Section 2): `GoogleAuthError network` and `other`: rescued, F1 line, no mark.

## TODO choices

None proposed. Every finding was applied, asked, or declined with its reason; the per calendar "Show
on Today" switch (outside voice 5) is new scope the owner has not asked for and is not proposed in
this review. TODOS.md is unchanged.

## Approval readiness

Checked rows and answers: D1 (reopened, "Card plus a next event chip (recommended)"), D2, D2a, E1,
E2, E3, E4, E4b, E5, F1, V1, V2, C1, ET1, S3 (each with its quoted owner answer in the ledger).
Repairs applied without a question are each tied to an approved row's own promise (spec rounds 1 to 3,
Section 2 link check, Section 4 generation number, outside voice 2 to 5 and 8 to 12). Declined: none
left pending. **Approval readiness: PASS.**

## Required outputs

### Reality rows

```
REALITY: premise-table pass 14 claims with receipts, unverified=2 (Google per project quota of 1,000,000 a day; htmlLink host www.google.com/calendar, from the API reference) docs/designs/today-calendar.md:12
REALITY: already-done pass no today or agenda work on origin/main since 2026-11-01 (git log --grep today|agenda|upcoming) src/main/google.ts:217
REALITY: surface-check pass named functions exist: api (src/main/google.ts:69), outsideGuests (src/shared/google.ts:198), addressesIn (src/shared/mailHolds.ts:41), openExternalGuarded (src/main/openExternal.ts:11), setOpenId (src/renderer/src/components/AskMeTab.tsx:314); today:get, today:open, today:changed are new channels src/preload/index.ts:1487
REALITY: binding-decisions pass branch decision log empty; owner rules kept: less-verbose-ui, one-running-branch, codex-adversarial-only, needs you All clear close src/renderer/src/App.tsx:391
REALITY: numbers pass every number tagged [estimated] or [re-measure before gate]; counts of review issues from the reviewer reports docs/designs/today-calendar.md:332
REALITY: deferred-asks pass no linked issue docs/designs/today-calendar.md:7
REALITY: pr-count pass no .gstack/ship-policy.json; one PR on the running branch (owner rule one-running-branch) docs/designs/today-calendar.md:1
```

### NOT in scope

- Bottom bar chip as the only place (D1 first answer chose the card; the chip came back on reopen as an
  addition, not a replacement).
- Michael telling the day in chat (D1, declined: tokens daily, needs a grant).
- A 4 pm, "today done" or owner set end of day time (D2, the owner replaced them with the rule of 3).
- Everything shown in Google, or own calendar only (C1, declined).
- Hiding the card on a failed read (F1, declined: looks like a free day).
- Any https Join link (S3, declined: phishing).
- Holding the release for Google (V2, declined).
- Two PRs (outside voice 7, declined: one running branch).
- Offices on Claude's own Google Calendar connector: the app cannot read it (audit).
- A per calendar "Show on Today" switch: not asked for.

### What already exists

`api()` and the token store (reused), `outsideGuests` and `PUBLIC_MAIL` (reused, domain rule exported),
`addressesIn` (reused), `openExternalGuarded` (reused after own checks), `AllClearTipCard` pattern
(followed), `NextJobChip` (pattern for the chip), `raiseGoogleCard` (unchanged, now also raised by the
card's reads), `ClosingTimeBar` (extended for E5).

### Dream state delta

After this ships the owner sees the rest of today, tomorrow when today thins out, joins calls and sees
what waits per meeting, all in the app. Still missing for the 12 month ideal: the Day Lanes Today
view with the team's work on the same line, and Outlook calendars.

### Error and rescue registry

As Section 2's two tables, plus `GoogleAuthError network` and `other` (rescued, F1 line, no mark).
16 rows, 0 critical gaps.

### Failure modes registry

```
  CODEPATH            | FAILURE MODE            | RESCUED | TEST | USER SEES              | LOGGED
  --------------------|-------------------------|---------|------|------------------------|-------
  token               | invalid_grant           | Y       | Y    | F1 + Sign in again     | Y
  token               | invalid_client          | Y       | Y    | F1 + reason            | Y
  token               | network / other         | Y       | Y    | F1 line                | Y
  calendarList        | offline / 429 / 5xx     | Y       | Y    | F1 or cached list      | Y
  events, 1 calendar  | 403 / 404 / null        | Y       | Y    | others shown           | Y
  events              | over 1,000              | Y       | Y    | "cut short" line       | Y
  parse               | bad row                 | Y       | Y    | row left out           | Y (count)
  cache               | stale generation        | Y       | Y    | nothing                | Y
  cache               | date not covered        | Y       | Y    | no false empty line    | n/a
  sleep / midnight    | late timer              | Y       | Y    | fresh read on wake     | Y
  today:open          | unknown key / refused   | Y       | Y    | nothing                | Y
  Join                | double click            | Y       | Y    | one browser tab        | n/a
  E4b click           | card already answered   | Y       | Y    | nothing                | n/a
  E5                  | read over 5 s           | Y       | Y    | closing goes on        | Y
  card render         | script in a title       | Y       | Y    | shown as text          | n/a
```

15 failure modes, 0 critical gaps.

### Scope expansion decisions

Accepted: E1, E2, E3, E4, E4b, E5, the next event chip (D1 reopen). Deferred: none. Skipped: none.

### Diagrams

System architecture (Section 1), data flow with shadow paths (Section 4), state ordering for the
generation number (Section 4), error flow (Section 2 tables), deployment: no migration, one release
(Section 9), rollback: one step, next release without the card (Section 9), user flow (Section 11).

### Stale diagram audit

Files this plan touches with ASCII diagrams: `docs/designs/google-workspace.md` (sign in and broker
diagram): still accurate; the Today reader is an app call like the held change, not through the broker.
No other diagrams in touched files.

## Implementation Tasks
Synthesized from this review's findings. Each task derives from a specific
finding above. Run with Claude Code or Codex; checkbox as you ship.

- [ ] **T1 (P1, human: ~1d / CC: ~1.5h)** — reader — `readTodayEvents(account, calendarList)` in google.ts, per account and stateless: C1 calendars (real id shapes), ET1 types, paging, declined, outside guests, per calendar skip on non auth errors, error kinds for F1 (dedupe moved to T2)
  - Surfaced by: Final spec, Reader; spec rounds 1 to 3; outside voice 5, 9
  - Files: src/main/google.ts, src/shared/google.ts
  - Verify: node test with fetchImpl fixtures (Section 6 rows reader, generation)
- [ ] **T2 (P1, human: ~1d / CC: ~1h)** — todayEvents — pure `todaySections` with cross account dedupe, counting, fold, countdown text, per account covered instants, `JOIN_HOSTS`, `todayCardSlot`
  - Surfaced by: D2, D2a, ET1, E3; outside voice 3, 12
  - Files: src/shared/todayEvents.ts, test/today-events.test.cjs
  - Verify: `npm test` with pinned TZ, DST days, midnight
- [ ] **T3 (P1, human: ~4h / CC: ~45min)** — refresh (A1) — `TodayCalendar` copies per account, 15 minute expiry, run again flag, parallel accounts with 60 s deadline, 5xx twice rule, calendarList cache, config change clears; `today:get` IPC; renderer `useToday` store with the minute tick
  - Surfaced by: A1; eng outside voice 3, 4, 5, 7, 9, 10, 13
  - Files: src/main/todayCalendar.ts, src/main/index.ts (wiring), src/preload/index.ts, src/renderer/src/shell/useToday.ts
  - Verify: `test/today-calendar.test.cjs` with a fake clock; manual sleep and wake shows no failure line
- [ ] **T4 (P1, human: ~1d / CC: ~1h)** — Today card and chip — card after blockers, F1 lines, fold, a11y, i18n; next event chip in BottomBar
  - Surfaced by: D1 (reopened), F1, Section 11; outside voice 1, 2
  - Files: src/renderer/src/components/TodayCard.tsx, src/renderer/src/components/AskMeTab.tsx, src/renderer/src/shell/BottomBar.tsx, locale files
  - Verify: component tests; not counted in Needs you; manual check on an All clear board
- [ ] **T5 (P1, human: ~4h / CC: ~30min)** — links — E1 Join URL from conference, location, description, checked against S3 hosts when the row is built; E2 htmlLink check with authuser; both open through `app:openExternal`; chip via `openNeedsYou({ focus: 'today' })` and the All clear exclusion
  - Surfaced by: E1, E2, S3; outside voice 4, 8
  - Files: src/main/google.ts, src/main/index.ts
  - Verify: unit tests for host checks; manual Join on a Meet and a Zoom event
- [ ] **T6 (P1, human: ~4h / CC: ~45min)** — E4 and E4b — `waitingFor` matching and click to open
  - Surfaced by: E4, E4b; spec rounds 1 to 3; outside voice 12
  - Files: src/shared/todayEvents.ts (or todayWaiting.ts), src/renderer/src/components/TodayCard.tsx, AskMeTab.tsx
  - Verify: unit tests for address, domain, public domain, group, recurring, mixed case
- [ ] **T7 (P2, human: ~2h / CC: ~20min)** — E5 closing bar list
  - Surfaced by: E5; spec round 2
  - Files: src/renderer/src/components/ClosingTimeBar.tsx
  - Verify: component test with a 5 s timeout
- [ ] **T8 (P1, human: ~30min / CC: ~10min)** — V1 and docs — rewrite the Calendar scope reason (drop "only on the owner's request"), add FEATURES.md lines; owner sends the text to Google the same day as the release (V2)
  - Surfaced by: V1, V2; outside voice 6
  - Files: docs/google-verification.md, docs/FEATURES.md
  - Verify: read back; owner confirms it was sent

Effort assumption: features ~30x and tests ~50x human to CC.

### Completion Summary

```
  +====================================================================+
  |            MEGA PLAN REVIEW — COMPLETION SUMMARY                   |
  +====================================================================+
  | Mode selected        | SELECTIVE EXPANSION                         |
  | System Audit         | calendar is member only; app already calls  |
  |                      | Google itself; Claude connector offices out |
  | Step 0               | D1 card (reopened: plus chip), D2 rule of 3 |
  | Section 1  (Arch)    | 0 issues found                              |
  | Section 2  (Errors)  | 16 error paths mapped, 0 GAPS               |
  | Section 3  (Security)| 1 issue found, 1 High severity (S3)         |
  | Section 4  (Data/UX) | 11 edge cases mapped, 0 unhandled           |
  | Section 5  (Quality) | 0 issues found                              |
  | Section 6  (Tests)   | Diagram produced, 0 gaps                    |
  | Section 7  (Perf)    | 0 issues found                              |
  | Section 8  (Observ)  | 0 gaps found                                |
  | Section 9  (Deploy)  | 1 risk flagged (Google review timing, V2)   |
  | Section 10 (Future)  | Reversibility: 5/5, debt items: 1           |
  | Section 11 (Design)  | 0 issues                                    |
  +--------------------------------------------------------------------+
  | NOT in scope         | written (10 items)                          |
  | What already exists  | written                                     |
  | Dream state delta    | written                                     |
  | Error/rescue registry| 16 rows, 0 CRITICAL GAPS                    |
  | Failure modes        | 15 total, 0 CRITICAL GAPS                   |
  | TODOS.md updates     | 0 items proposed                            |
  | Scope proposals      | 6 proposed, 6 accepted (EXP + SEL)          |
  | CEO plan             | written                                     |
  | Outside voice        | codex not run (owner rule); native Plan     |
  |                      | fallback completed, 12 findings             |
  | Lake Score           | 7/7 recommendations chose complete option   |
  | Diagrams produced    | 7 (arch, data flow, ordering, error, deploy,|
  |                      | rollback, user flow)                        |
  | Stale diagrams found | 0                                           |
  | Unresolved decisions | 0                                           |
  | Reality rows         | 7/7 rows (PLAN_REALITY), 2 unverified       |
  +====================================================================+
```

### Unresolved Decisions

None.

## Eng review (2026-12-16): target docs/designs/today-calendar.md

Fixed target: this plan, as cleared by the CEO review (final spec section). Report file: this file.

### Scope Challenge

**A. Assessment.**
- Existing solutions: `api()` and `GoogleTokens` (`src/main/google.ts:69`, `googleAuth.ts:283`);
  `onSystemResume` re-arms timers after sleep (`src/main/index.ts:8151`), clear then set, as
  `armAlwaysOnBeats` (`index.ts:8041`); `allWindows` for push (`index.ts:1245`); `addressesIn`
  (`src/shared/mailHolds.ts:41`); `outsideGuests` (`src/shared/google.ts:198`); `openExternalGuarded`
  (`src/main/openExternal.ts:11`); renderer tests render with `react-dom/server`
  (`test/first-day.test.cjs`), pure modules load with `test/load-ts.cjs`.
- Minimum change: all approved items are needed; nothing deferrable without breaking an approved row.
- Complexity: about 14 changed files [estimated] (google.ts, google shared, new todayCalendar.ts,
  index.ts, preload, new todayEvents.ts, new TodayCard.tsx, AskMeTab.tsx, BottomBar.tsx,
  ClosingTimeBar.tsx, locales, google-verification.md, FEATURES.md, 3 test files) and 2 new main or
  shared modules plus 1 component. Gate trips (8+ files).
- Search [Layer 1]: timers freeze in sleep and do not fire missed ticks; resume can fire twice; clear
  and re-arm on resume, keep it idempotent (Electron powerMonitor docs; electron PR 47162).
- TODOS.md: nothing blocks this; nothing to add.
- Distribution: no new artifact; ships in the normal Mac and Windows release.

**B. Complexity selectors.** Feature cuts: none proposed (every item has a CEO answer; the
outside voice's two PR split was declined under owner rule `one-running-branch`). Structure
(`plan-eng-review-structure`): decided without a question under owner rule
`no-code-arrangement-questions` ("never ask file/module layout choices; pick the recommended one").
Scope record: feature answers: CEO ledger D1 to S3; structure: Shape B below (auto, owner rule);
accepted scope: the final spec unchanged; pending remedies: none.

**C. Findings.**
1. [INFORMATIONAL] (confidence: 9/10) `src/main/index.ts:8151` `function onSystemResume(reason: string): void {`
   is the one place wake re-arms timers; the plan adds its own `powerMonitor` listeners. Applied:
   the Today refresh is re-armed from `onSystemResume`, not new listeners (one way to do one task).
2. [INFORMATIONAL] (confidence: 8/10) `src/main/index.ts:1245` `const allWindows = new Set<BrowserWindow>();`
   index.ts is about 8,300 lines; putting the timer, cache and generation there scatters the refresh
   policy. Applied: Shape B.

Scope Challenge result: scope accepted as-is.

### Section 1: Architecture

**Two shapes.**
```
  Shape A (plan as written)                 Shape B (picked)
  google.ts: readTodayEvents(deps)          google.ts: readTodayEvents(deps)  (unchanged)
  index.ts: timer, cache, generation,       todayCalendar.ts: class TodayCalendar
            midnight, focus gap, IPC          get(): TodayView; open(key, kind); configChanged();
                                              resumed(); focused(); stop()
                                              deps: read, now, setTimer, push, openExternal
                                            index.ts: 6 lines of wiring + IPC handlers
```
Depth: B hides the whole refresh policy (5 minutes, midnight, 60 s focus gap, generation, one in
flight, covered dates, link lookup) behind six calls and is testable with a fake clock; A leaves it
in an 8,300 line file where the next change copies the nearest timer. Pick B.

Red flags on B: (2) leakage: the D2 counting rule must live only in `todayEvents.ts`; the chip and the
card both read `todaySections` output, never count again. (8) hand-synced list: the S3 host list lives
once, in `src/shared/todayEvents.ts` (`JOIN_HOSTS`), used by main only. (5) split ownership: the cache
is owned by `TodayCalendar` only; the renderer keeps the pushed view, never edits it. No other flags.

```
  Google ──api()──> readTodayEvents ──> TodayCalendar (cache, gen, timers) ──push──> every window
                                          ^  configChanged (google:* handlers)          │
                                          ^  resumed (onSystemResume)                   v
                                          ^  focused (win focus)            TodayCard / chip / E5
                                          └─ open(key) <──── today:open ────────────────┘
```

Realistic failure per path: Google 5xx at 9:00 (F1 line, last list); window focus spam (60 s gap);
wake after a night (resumed reads at once; covered dates stop a false empty day); config change mid
read (generation drops it). All handled in the spec.

No new findings beyond Scope Challenge C.

Dispositions: C1 applied (one resume path), C2 applied (Shape B), both under owner rules for code
arrangement; no behavior change.

**Amended by A1 and the eng outside voice (supersedes the Shape B box and diagram above):**
```
  Google ──api()──> readTodayEvents(account, calendarList)   google.ts, stateless, per account
                         │ raw rows
                         v
  TodayCalendar  (todayCalendar.ts)  per account: rows, covered instants, readAt, calendarList cache
     get(now) -> view, starts a read if any copy > 15 min old or not covering today+tomorrow
     one read at a time + run again flag; accounts in parallel; 60 s deadline
     configChanged(accounts) clears copies; deps: read, now, accounts
                         │ today:get (invoke)
                         v
  useToday store (renderer, one minute tick) ──> todaySections (dedupe, count, sections)
                         ├──> TodayCard (Needs you)   ├──> next event chip   └──> E5 closing list
  Join / Open: URL checked in main at build ──> app:openExternal
```
C1 (one resume path) is void: no resume hook remains.

### Section 2: Code quality

- Shared code: `addressesIn` reused for E4 (2 callers: `mailHolds.ts`, new `todayEvents.ts`);
  the public mail domain test becomes an exported helper used by `outsideGuests` and E4 (2 callers,
  same contract). Net: about 10 lines moved, no new helper beyond that [estimated].
- Error handling: `readTodayEvents` returns a per account result `{ok, rows} | {ok:false, kind}`; no
  throw crosses into `TodayCalendar` except programmer errors.
- ASCII diagrams in touched files: none in google.ts or AskMeTab beyond comments; add one to
  `todayCalendar.ts` for the refresh triggers.

No issues found.

### Section 3: Tests

Framework: `node:test` via `npm test` (`tools/run-tests.cjs`), `.test.cjs` files, `load-ts.cjs` for TS,
`react-dom/server` for components.

```
CODE PATHS                                              USER FLOWS
[+] src/shared/todayEvents.ts (new)                     [+] Owner glances at the day
  ├── todaySections                                       ├── [GAP] card lists rest of today
  │   ├── [GAP] count 2/3/4 left, ended drops out         ├── [GAP] tomorrow appears at 2 left
  │   ├── [GAP] all day exclusive end, multi day          ├── [GAP] chip shows next, opens card
  │   ├── [GAP] OOO/focus shown, not counted              └── [GAP] all clear board: chip stays
  │   ├── [GAP] empty lines; uncovered date no line     [+] Owner joins a call
  │   └── [GAP] DST 23/25 h, pinned TZ, midnight          ├── [GAP] Join 10 min before, Meet + Zoom
  ├── dedupe              [GAP] instant, keeps copies     └── [GAP] evil.com link: no Join
  ├── joinHostAllowed     [GAP] hosts, http, subdomain  [+] Owner follows N waiting
  └── waitingFor          [GAP] 7 match rules + case      └── [GAP] click clears filter, opens card
[+] src/main/google.ts readTodayEvents                  [+] Error states
  ├── [GAP] paging, cap, eventTypes repeated              ├── [GAP] F1 line, last list kept
  ├── [GAP] C1 real ids: group/resource/import kept,      ├── [GAP] first read fails: lines only
  │         personal address left out
  ├── [GAP] 400/410 one calendar skipped
  └── [GAP] 403 one calendar; 503 list; auth kinds        └── [GAP] Sign in again only invalid_grant
[+] src/main/todayCalendar.ts (new)                     [+] Closing
  ├── [GAP] 15 min expiry, day not covered, run again     └── [GAP] E5 list; 5 s timeout, closing goes on
  ├── [GAP] removed account dropped on landing
  ├── [GAP] 5xx twice before a line; auth at once
  └── [GAP] coverage per account: one failed, no "Nothing tomorrow"
[+] TodayCard / BottomBar chip / ClosingTimeBar
  ├── [GAP] not counted; after blockers; behind rest line while a blocker shows
  └── [GAP] plain text title with <script>
Existing behavior at risk (regression, carried as approved invariants):
  ├── [★★★ TESTED] Needs you count and order: test/askme-order.test.cjs
  ├── [★★★ TESTED] held calendar changes: test/calendar-held.test.cjs
  └── [★★★ TESTED] Google tools and token refusal: test/google.test.cjs, google-review-fixes.test.cjs
COVERAGE: 0/24 new paths tested (all new; tests are part of the build) | existing at risk: 3/3
QUALITY: planned ★★★ for every new path | GAPS: 24 (0 E2E, 0 eval)
```

Proposed tests (each a new file or a row in one):
- `test/today-events.test.cjs` (unit): sections, counting, dedupe, hosts, waitingFor, DST.
  Value: protects=D2/D2a/ET1 rule and day edges; fails_when=a focus block counts or an ended event
  stays; why_new=no calendar day logic exists; seam=none; no_claim=real Google shapes (fixtures from the API reference).
- `test/today-calendar.test.cjs` (integration, fake clock and fetchImpl): reader and controller.
  Value: protects=F1, generation, refresh triggers; fails_when=a removed account's events stay or a
  wake shows a free day; why_new=no refresh controller exists; seam=none (deps already injectable); no_claim=real network, quota and powerMonitor (fake timers).
- `test/today-card.test.cjs` (component, renderToString): card, chip, closing list.
  Value: protects=not counted, placement after blockers, plain text; fails_when=the card adds to the
  count or renders HTML; why_new=AskMe tests do not know this card; seam=none; no_claim=visual layout (design review).
- Placement and count (eng outside voice 11): `askme-order.test.cjs` covers only the order comparator,
  and AskMeTab cannot render under `renderToString` (store and `window.api`). The card's placement and
  "never counted" are proven by a pure helper (`todayCardSlot(blockers, showRest)`) with unit rows, plus
  source text checks in the style of the existing AskMe tests (the Today card is not in the count
  sum; the chip id is in the All clear exclusions). The `invalid_grant` mark is tested at
  `GoogleTokens` with a fake refresh, not at the reader. Value: protects=owner rule 2026-12-01 and the
  count; fails_when=the card sits above a blocker, is counted, or the chip closes the column;
  why_new=no Today card exists; seam=the pure slot helper; no_claim=the rendered column layout
  (design review and manual check).

Tests made obsolete: none. No LLM or prompt change: no eval.

Dispositions: all tests are the required proof of approved behavior (CEO ledger rows); no new
choices.

### Section 4: Performance

- Google calls (A1, 15 minutes): 1 events call per calendar per 15 minutes while the app is open,
  calendarList hourly; 12 calendars about 1,200 calls a day [estimated]; 1 read in flight per business.
- Memory: at most 1,000 events per calendar for 2 days; rows clipped to 200 chars a field: under 1 MB [estimated].
- Renderer: one minute tick; `waitingFor` is events x waiting items (tens) per tick: negligible.
- No loops of blocking calls; every Google call has the existing `CALL_TIMEOUT_MS` (`google.ts:79`).

No issues found.

### Outside voice (eng, Claude Plan subagent, native fallback; Codex not run under owner rule)

All 14 findings were checked against the code (`App.tsx:394-405`, `store.ts:1124`,
`index.ts:7672`, `index.ts:8252`, `AskMeTab.tsx:117`, `google.ts:45-47`) and hold.

| # | Sev | Finding | Disposition |
|---|---|---|---|
| 1 | High | C1 id rule dropped every shared calendar (`@group.calendar.google.com`) | Applied: leave out only personal addresses; tests use real id shapes |
| 2 | Med | Chip click closed the column first and could not reach a folded card | Applied: `openNeedsYou({ focus: 'today' })`, All clear exclusion, Show rest |
| 3 | Med | Per account reader could not dedupe across accounts; calendarList cache owner unclear | Applied: raw rows per account, dedupe in `todaySections`, `TodayCalendar` owns the list cache |
| 4 | Med | "One read in flight" contradicted the generation diagram | Applied: one read plus a run again flag; generation dropped |
| 5 | Med | Wake and unlock reads would flash a false failure line | Applied: network and 5xx lines only after 2 failures in a row, retry on the next tick |
| 6 | Med | No Sign in again rule for accounts that are not read | Applied: from stored state, except the build key reason |
| 7 | Med | Coverage for the whole cache could show a false "Nothing tomorrow" | Applied: per account, by instants |
| 8 | Med | Key only open channel added no safety beside `app:openExternal` | Applied: URL checked at build, opened through `app:openExternal` |
| 9 | Med | Main timers, hooks, push and generation more than needed | Asked as A1; owner set 15 minutes; window asks, copy expires |
| 10 | Med | No shared renderer home for the data | Applied: `useToday` store set up at app start |
| 11 | Med | Test plan claimed coverage the seams cannot give | Applied: pure slot helper, source text checks, `GoogleTokens` test |
| 12 | Low | Per calendar 400/410 had no rule | Applied: skip on any non auth, non network error |
| 13 | Low | One slow read could block the rest for minutes | Applied: accounts in parallel, 60 s deadline |
| 14 | Low | Bookkeeping stale (status line, tasks, per read log) | Applied: status, T1/T2/T3/T5, logs on change or failure only |

Cross model tension: finding 9 reversed the spec review's "main drives refresh"; settled by A1.

### Eng completion

- Scope Challenge: 2 informational (applied). Sections 1 to 4: 0 open issues after the outside voice.
- Outside voice: 14 findings, 13 applied, 1 asked (A1, answered).
- NOT in scope (eng): background reads while the app is closed; any Google push notification channel;
  calendars other than Google.
- Failure modes with no test and no handling: none. Critical gaps: 0.
- Parallel lanes: T2 (pure) first; then T1 and T3 in one lane (shared `TodayCalendar` contract), T4,
  T5, T6, T7 after T2 in a second lane; T8 any time. Mostly sequential: one builder is enough.

## Design review (2026-12-16)

System audit: UI scope is the Today card (Needs you), the next event chip (bottom bar) and the E5
row (closing bar). DESIGN.md points to `branding/DESIGN.md` (v2 Studio), which every choice is
measured against. No earlier design review of this plan. Mockups: HTML/CSS in the app's tokens
(owner rule: no image generator), `/Users/moblizeit/.gstack/projects/agentvivekkumar-dontbemichael/designs/today-card-20261216/today-card.html`.

Step 0: 4/10. The plan said what shows, not how. Focus: all 7 passes (owner).

### Pass 1: Information architecture, 4 → 9
First: the next event and its Join; second: the cards that wait on you; third: the rest of the day.
P1 keeps both first and second in view on a busy day; P2 stops the chip reading as a job.
```
  Needs you column (cards waiting)          Needs you column (board clear)
  ┌ Needs you 2 ─────────────────┐          ┌ Needs you ───────────────────┐
  │ ┌ Today  Wed 16 Dec      (i) ┐│          │ ┌ Today  Wed 16 Dec      (i) ┐│
  │ │ 2:30 Acme call  in 8m [Join]││          │ │ 5 rows, then N more today   ││
  │ │ 4:00 Design sync            ││          │ │ ── Tomorrow, Thu 17 ──       ││ (fewer than 3 left)
  │ │      • 2 waiting on you     ││          │ └─────────────────────────────┘│
  │ │ 4 more today                ││          │ All clear.                     │
  │ └─────────────────────────────┘│          └────────────────────────────────┘
  │ ask card                       │
  │ ask card                       │          Bottom bar: [composer] [Next 3:00 job] [◷ In 8 min Acme call]  [+ Hire]
  └────────────────────────────────┘
```
Remaining: the column itself has no room rules below 800 px tall beyond scrolling (existing behavior).

### Pass 2: Interaction states, 5 → 9
```
  FEATURE        | LOADING                 | EMPTY                          | ERROR                               | SUCCESS            | PARTIAL
  ---------------|-------------------------|--------------------------------|-------------------------------------|--------------------|-------------------------------
  Today card     | "Reading your calendar" | "Nothing else today" and       | amber line per account, Sign in     | rows as 5A         | rows plus amber line; no empty
                 | (2A)                    | "Nothing tomorrow" (only when  | again when a new sign in helps; no  |                    | line for a day an account
                 |                         | every account covers the day)  | list ever: only the lines           |                    | failed to cover
  Next event chip| hidden                  | hidden (nothing timed left)    | "Calendar not read" only when every | "In 8 min" / "Now" | shows from what was read
                 |                         |                                | account failed and none was read    |                    |
  Join           | n/a                     | absent (no allowed link)       | refused link: no Join (S3)          | opens the browser  | n/a
  N waiting      | n/a                     | absent at 0                    | n/a                                 | opens first card   | n/a
  E5 row         | cache at once           | row absent                     | row absent                          | up to 3 events     | n/a
```

### Pass 3: Journey, 6 → 9
```
  STEP | OWNER DOES                       | FEELS                 | PLAN SPECIFIES
  -----|----------------------------------|-----------------------|-----------------------------------------------
  1    | opens the app in the morning     | wants the day at once | "Reading your calendar", then the card (2A)
  2    | glances while asks wait          | busy, scanning        | next 2 events first, asks in view (P1)
  3    | sees "In 8 min" on the chip      | reminded, not nagged  | indigo countdown, no coral (P2)
  4    | clicks Join                      | in the call fast      | one click, known hosts only (E1, S3)
  5    | sees "2 waiting on you"          | prepared              | coral link opens the first card (E4b)
  6    | late day, fewer than 3 left      | thinks of tomorrow    | Tomorrow under the divider (D2)
  7    | closes the office                | leaves knowing        | tomorrow's first 3 in the closing bar (E5)
```
5 second: the next event; 5 minute: what waits for that meeting; long term: one place for the day
without opening Google. Gap left: nothing reminds the owner when the app is behind other windows
(no notifications, NOT in scope).

### Pass 4: Generic design risk, 8 → 9
Mode: OPERATE (app UI). No hard rejection. Litmus: 1 brand in first screen n/a (a card inside the
app); 2 one anchor YES (the next event row); 3 scannable by headings YES ("Today", "Tomorrow");
4 one job per section YES; 5 cards necessary YES (a card among the column's cards, quieter shadow);
6 motion n/a (none); 7 premium without decorative shadow YES. No blacklist pattern: no left border,
no icon circles, no gradient; mono only for times and counts, as the app does.

### Pass 5: Design system alignment, 3 → 9
5A names every token from `branding/DESIGN.md` §3, §4.2 and §7.8. New component vocabulary: one
(the event row), built from the Ask me card's type. The chip reuses the Next job chip shape (P2).

### Pass 6: Responsive and accessibility, 3 → 8
6A sets Tab stops, spoken labels, 28 px targets, focus ring, RTL. Desktop app: the column width is
fixed by the shell; long titles ellipsize with the full title in the tooltip. Remaining: contrast of
`indigo-text` 11 px on `card` is checked at build (the app's token pair is already used at this size).

### Pass 7: Unresolved decisions
None open. Settled in passing (small mechanics, owner rule): "N more today" stays open until the
column hides; E5 row uses the 5A tokens.

### NOT in scope (design)
- Notifications or a sound before a meeting: the app has none today; a separate decision.
- A Today view or week view (`studio-home.md` Day Lanes is later work).
- Event colors from Google: the app keeps its own calm palette.

### What already exists
`NextJobChip` (`BottomBar.tsx:327`) shape, Ask me card type (§7.8), InfoTip, the office stops
amber card (§7.6a), the closing bar (§7.23), tokens in `src/renderer/src/design/tokens.css`.

### TODOS.md updates
None proposed: every approved fix is in the plan's tasks.

## Approved Mockups

| Screen/Section | Mockup Path | Direction | Notes |
|---|---|---|---|
| Today card, busy day | /Users/moblizeit/.gstack/projects/agentvivekkumar-dontbemichael/designs/today-card-20261216/today-card.html (section 1, A) | top, short while cards wait | P1 |
| Next event chip | /Users/moblizeit/.gstack/projects/agentvivekkumar-dontbemichael/designs/today-card-20261216/today-card.html (section 2, A) | own look, bottom bar | P2 |
| Card states | /Users/moblizeit/.gstack/projects/agentvivekkumar-dontbemichael/designs/today-card-20261216/today-card.html (section 3) | anatomy as 5A | Join to 28 px target (6A) |
| Closing row | /Users/moblizeit/.gstack/projects/agentvivekkumar-dontbemichael/designs/today-card-20261216/today-card.html (section 4) | one row under the progress line | E5 |

## Design Implementation Tasks

- [ ] **D1 (P1, human: ~3h / CC: ~20min)** — TodayCard — build the 5A anatomy, P1 short list while cards wait, 2A first read line
  - Surfaced by: P1, 5A, 2A
  - Files: src/renderer/src/components/TodayCard.tsx, locale files
  - Verify: component test for short and full lists, first read line, no "Nothing else today" before a read; compare with the mockup
- [ ] **D2 (P1, human: ~1h / CC: ~10min)** — chip — own look (clock icon, indigo countdown, no "Next")
  - Surfaced by: P2
  - Files: src/renderer/src/shell/BottomBar.tsx
  - Verify: side by side with Next job in the app; tooltip and spoken label
- [ ] **D3 (P1, human: ~2h / CC: ~15min)** — keyboard and screen reader — two stops per row, labels, 28 px targets, RTL
  - Surfaced by: 6A
  - Files: src/renderer/src/components/TodayCard.tsx
  - Verify: Tab through a card; VoiceOver reads the row labels; Arabic mirrors
- [ ] **D4 (P2, human: ~30min / CC: ~5min)** — closing row — E5 layout
  - Surfaced by: E5, mockup section 4
  - Files: src/renderer/src/components/ClosingTimeBar.tsx
  - Verify: closing time with tomorrow events in the app

Effort assumption: features ~30x human to CC.

## Design Review Completion Summary

```
  +====================================================================+
  |         DESIGN PLAN REVIEW — COMPLETION SUMMARY                    |
  +====================================================================+
  | System Audit         | branding/DESIGN.md v2; UI: card, chip, E5   |
  | Step 0               | 4/10, all 7 passes                          |
  | Pass 1  (Info Arch)  | 4/10 → 9/10 after fixes                     |
  | Pass 2  (States)     | 5/10 → 9/10 after fixes                     |
  | Pass 3  (Journey)    | 6/10 → 9/10 after fixes                     |
  | Pass 4  (AI Slop)    | 8/10 → 9/10 after fixes                     |
  | Pass 5  (Design Sys) | 3/10 → 9/10 after fixes                     |
  | Pass 6  (Responsive) | 3/10 → 8/10 after fixes                     |
  | Pass 7  (Decisions)  | 5 resolved, 0 deferred                      |
  +--------------------------------------------------------------------+
  | NOT in scope         | written (3 items)                           |
  | What already exists  | written                                     |
  | TODOS.md updates     | 0 items proposed                            |
  | Approved Mockups     | 1 page (4 sections), 2 choices approved     |
  | Decisions made       | 5 added to plan                             |
  | Decisions deferred   | 0                                           |
  | Overall design score | 3/10 → 8/10                                 |
  +====================================================================+
```

### Unresolved Decisions
None.

## After build: Needs you opens with the day's events (owner, 2026-12-16)

Seen in the live office at 8 pm: nothing waited, so the quiet pill was a plain label and the
column could not be opened, and no event was left today, so the chip was hidden. Tomorrow's
meetings were on the card with no way to see them. Owner: "tomorrow have meetings so it should
show the needs you opened with those".

- When the Today card has events (rest of today, or tomorrow once it shows), Needs you opens at
  launch and when they first appear. Once per change: a column the owner closes stays closed.
- While it shows events, a click outside no longer closes the All clear column (D4 of
  needs-you-empty-state.md no longer applies then); Esc and minimize still do.
- "Nothing needs you" stays grey but becomes a button that opens the column on the Today card.
- Behavior change: the All clear close rule (owner, 2026-10-03) now waits while Today shows events.

## After build: a simpler card (owner, 2026-12-16)

Owner, looking at the live card: "if there is nothing today then dont show. Also show max 3 events
including today and tomorrow in the view. and. hide all under more. keep the interface simple".

- No "Nothing else today" or "Nothing tomorrow" lines. With no events and no failed read the card
  does not show at all.
- At most 3 events, today's first then tomorrow's, whatever else waits (replaces P1's 2 or 5 per
  list). Everything else sits behind one "N more"; Show less folds it back.

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|---|---|---|---|---|---|
| CEO Review | `/plan-ceo-review` | Scope and strategy | 1 | CLEAR | SELECTIVE EXPANSION, 6 proposed, 6 accepted, 0 deferred |
| Outside Review | native Plan subagent (CEO and eng) | Independent second opinion | 2 | completed in host; Codex not used (owner rule) | 12 and 14 findings, all resolved |
| Eng Review | `/plan-eng-review` | Architecture and tests (required) | 1 | CLEAR | 0 issues, 0 critical gaps |
| Design Review | `/plan-design-review` | UI and UX gaps | 1 | CLEAR | score: 3/10 → 8/10, 5 decisions |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | not run | not applicable |

- **OUTSIDE COVERAGE:** design phase: skipped by the owner; CEO and eng phases: native Claude subagent, completed; no external provider.
- **VERDICT:** CEO + ENG + DESIGN CLEARED — ready to implement.

NO UNRESOLVED DECISIONS

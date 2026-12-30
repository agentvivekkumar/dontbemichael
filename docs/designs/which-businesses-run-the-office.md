# Which businesses run the office

Status: built. The name and email of the owner were added 2026-12-23 and ship in 0.7.2.

## Binding decision (owner, 2026-12-18)

Every office is counted: business name, city and state go to the developer. Every place that
describes what the app sends changes to say so, why (the product is 100% free, and to justify the
investment we need to gauge interest and impact), and that this data is never shared with or sold
to anyone. There is no way to stop it: no switch, and DO_NOT_TRACK does not apply (D2).

## Changed: asked first in the EU and four more countries (owner, 2026-12-26)

A new office in the EU, the UK, Norway, Iceland or Liechtenstein gets an empty share box in setup. Without a tick its
record is never sent, only an anonymous count. "No way to stop it" above still holds everywhere else, and for offices set up
before the box. The plan and its decisions: [eu-share-checkbox.md](eu-share-checkbox.md).

## Added: the industry line and the website (owner, 2026-12-21)

The first weekly counts showed 10 of 30 offices as `other`, which says nothing about what they
do. Setup already asks those owners for their industry in their own words
(`companyProfile.industry`), so the record now carries it as `industry`: plain text, at most 80
characters, empty when none was typed. It is part of the fingerprint, so an office that types or
changes it sends again. The website from the company profile goes with it as `website` (plain
text, at most 200 characters, empty when none), so a business can be told apart from another of
the same name. Every place that lists what is sent says so.

Since 0.7.2 the record also carries the standard industry as `industry_group`, beside the owner's own words
([standard-industry-names.md](standard-industry-names.md)).

## Added: the owner's name and public email (owner, 2026-12-23)

"posthog should also capture name and email of the business owner." Decided the same day:

- **Email:** the company profile's Public email. No new field. Never the address of a Claude or Google sign in,
  or of a connected mailbox: those were not given to us.
- **Offices already set up:** their owners were told no person's name is sent, so they are asked once, by a
  card on Needs you. Save sends both, Not now sends neither for good. `companyProfile.ownerContact` holds the
  answer; unset sends neither. Setup sets it to `yes`, as it says so by both fields; an office continued from its
  record skipped those fields and is asked.
- **Required in setup** (owner, later the same day): Details does not go on without a public email that has the shape
  of an address, for a first business and an added one. A business left half set up goes back to Details for it.
  Settings, the Needs you card and an office continued from its record do not require it.
- **Used for:** contact about the app (help, how it is going, important news). No newsletters or offers.

Sent as `owner_name` and `owner_email`, on the office's one PostHog entry (`$set`) and not on each weekly event, so
there is one place to correct or delete. D2 (no switch) still covers the business record.

Open: an owner who said yes has no way to stop it in the app. After we delete the two on request, the next
weekly send brings them back.

## The ask (owner, 2026-12-18)

"it's a desire to know at least which businesses are running the office. this helps in
understanding the impact of the product on small businesses. i think just capturing business
name and city, state would be enough and wont break privacy issues."

## What is true today

- The developer has no record of which business runs an office: no server, no install id
  (`TELEMETRY.md:3-4`). Usage stats with a random install id existed behind `COLLECT_USAGE_STATS`,
  were never turned on, and were deleted in f4826db8 (2026-11-11).
- Automatic failure reports are always on, closed fields only, sent with a bot key shipped in
  official builds to the private repo `dontbemichael-reports/failures`, then copied into public
  `auto-report` issues by an hourly Action (`src/shared/failureReport.ts:16`,
  `src/main/failureSender.ts:26,128-151`). `DO_NOT_TRACK` stops sending (`src/main/doNotTrack.ts:6-9`).
- Business name and city leave the computer only in a case study the owner chooses to send, from
  their own mailbox, after ticking that we may publish it (`TELEMETRY.md:77-90`).
- Company profile: `businessName`, `businessCity` ("city, region") per office in `config.json`
  (`src/main/config.ts:262-271`), and `companyProfile.address { city, region, country }`
  (`src/shared/companyProfile.ts:15-47`, `cityLine()` at :153).
- Public promises this would change:
  - `TELEMETRY.md:3`: "**The app sends no usage data.** It has no code that reports how you use it ... and no install id."
  - `TELEMETRY.md:59-61`: "**Never sent:** ... your office, team member or customer names ..."
  - `TELEMETRY.md:101-102`: "nothing is sent in the background."
  - `README.md:349`: "**No usage data.** The app sends nothing about how you use it."

## Binding decisions found

- Owner 2026-09-24, usage stats: "never sends without having shown the choice" (superseded for this
  send by D1, 2026-12-18; it still governs any other send)
  (`docs/designs/auto-report-failures.md:33,117`). Decision log 9104d35b lifted it for failure
  reports only (D14, 2026-10-27); it still governs any other send.
- Failure reports: private reports repo plus an Action that copies to the main repo (D13); owner
  fixable things are never filed (D11); `DO_NOT_TRACK` honoured (D15).

## Premise (0A)

The real need: know how many offices run, which kinds of business, and where, to judge the
product's impact on small businesses (and later to tell their stories). Doing nothing costs only
that: today the only signals are GitHub download counts, issues and case studies.

Before D1, this review read it this way (D1 since decided it, see the binding decision above):
business name plus city names a real business, and for a sole trader the business name is often
the owner's own name. That is identifying data, not usage counts, so it needs the owner's choice
(the 2026-09-24 rule) and a changed public promise. The plan solves the need directly only if the
owner sees what is sent and agrees; a background send would trade the app's clearest trust promise
for the count.

## Reality rows

| Row | Verdict | Receipt |
| --- | --- | --- |
| premise-table | pass, unverified=0 | each claim above has a receipt |
| already-done | pass: nothing sends business identity; usage stats were deleted | `CHANGELOG.md:393`, f4826db8 |
| surface-check | pass: the reports repo and bot key exist; no endpoint for this yet | `failureReport.ts:16`, `tools/failure-reports/README.md:9-13` |
| binding-decisions | finding, resolved: the 2026-09-24 "shown the choice" rule was the binding default; D1 supersedes it for this send | `auto-report-failures.md:33,117` |
| numbers | n/a in the ask; install counts unknown `[measured: none]` | |
| deferred-asks | pass: no linked issue | |
| pr-count | pass: one PR on the running branch | |

## The plan (working, after D1 to D6)

### What is sent

One record per business, closed fields only:

| Field | From | Notes |
| --- | --- | --- |
| `name` | `businessName` (per office, `config.ts:262`) | trimmed, at most 120 characters; no name, nothing is sent |
| `city`, `region` | decided as a whole: if `companyProfile.address.city` is set, city and region come from the address (region as stored, empty allowed); else both come from `businessCity` ("city, region") split on its last comma, with no comma all of it is the city ("Austin TX" arrives whole as the city; setup does not enforce the format, `businessProfile.ts:8`) | at most 80 characters each; may be empty |
| `country` | `companyProfile.address.country` (E3) | may be empty |
| `kind` | `businessType` (E2): `restaurant-food`, `retail-shop`, `pro-services`, `home-services`, `saas-consulting` as stored; `core` or unset in an office that has a business name (setup's "Something else" stores nothing, `OnboardingWizard.tsx:61,440`) becomes `other`; anything else becomes `unknown` | a closed list |
| `week` | the ISO week of the send, UTC, as `2026-W51` | the last seen signal (E1) |
| office id | sha256 of the office's own random id (`randomUUID`, `officeSettings.ts:269`), first 16 hex characters | PostHog's `distinct_id`: one office is one entry, and a renamed business or a corrected place updates that entry |

Nothing else: no install or device id (the office id is a random number for the office, sent
hashed), no person's name or email, no app version, no usage. Text fields are
sent as plain text: control characters and line breaks removed, whitespace collapsed, cut to length.
Nothing in the app shows these records; the developer reads them in PostHog.

### When

- When the office has a business name: after setup finishes, and when the company profile is
  saved with a change to any sent field, through any writer: the sender listens on
  `onConfigWritten` (`config.ts:728`), not on one IPC handler, so `foundations.setProfile`
  (`index.ts:1017`) and the Settings save both count. A change in the same week updates the same
  entry.
- Again once per ISO week (UTC) while the app runs (E1): checked 5 minutes after the app opens and
  every 6 hours after; a record is sent when this week has no successful send of the same fields.
- Offices set up before this release are counted the same way: the first check after the update
  sends their record (D1: every office). The owner learns it from the release notes and the info
  icon; there is no card.
- What was sent is kept per office in `officeDataPath('office-count.json')`, the pattern every
  office file uses (`index.ts:1287,1427`): a local fingerprint of the sent fields (never sent) and
  the week of the last successful send, written only after a send succeeds. The file joins
  `APP_DATA_ENTRIES` (`factoryReset.ts:90`), so a reset erases it and `test/factory-reset.test.cjs`
  stays green; after a reset the office sends again, updating the same entry.
- The office id comes from the open office (`currentOfficeId()`); with no office open nothing is
  sent.
- Every business on the computer is counted while its office is the one open; a business whose
  office is never opened after the update is not counted until it is.
- No key built in, no send: only a tagged release build carries the key. Dev runs, CI, test copies
  and source builds carry none, even when `OFFICE_COUNT_KEY` is set on the computer that builds them
  (owner, 2026-12-29: made up test offices had shown up as businesses, because the key was in the
  developer's shell). Pinned by a test.
- Nothing stops it (D2): no switch, and `DO_NOT_TRACK` does not apply. Builds from source never
  send (no destination is built in), as with failure reports.
- A send that fails waits for the next check (6 hours); at most one try per check, nothing is shown
  to the owner, and the failure is only logged locally.

### What the owner reads (everywhere, D1)

The words, the same idea in each place:

> Don't Be Michael is 100% free. To justify the investment we need to see interest and impact,
> so the app tells us your business name, city, state, country and kind of business, and once a
> week that your office is running. We keep it in our PostHog account and never share or sell it
> to anyone.

- In the app: an info icon beside Business name in setup (the wizard's own field,
  `OnboardingWizard.tsx:716-729`) and in Settings, Company profile (`CompanyProfileFields.tsx`).
- `TELEMETRY.md`: every line this makes false changes: the opening "sends no usage data ... no
  install id" line, line 11 "What the app does send is listed below: automatic failure reports, and
  a case study ...", "Never sent: ... your office ... names", "nothing is sent in the background"
  (case studies), "one of two times the app itself reaches the web", and the "To stop it" section
  (DO_NOT_TRACK stops failure reports, not this). A new section says what is sent, when, why, that it is kept in the
  developer's PostHog account (US cloud, `us.i.posthog.com`, client IP discarded), and that it is
  never shared or sold. The sentence that counts the app's own web requests (`TELEMETRY.md:94`, "one of two times") is
  rewritten as a list without a count, PostHog included (updates and failure reports already
  make the count wrong).
  One sentence says how to be removed: "To have your business removed, email
  hello@dontbemichael.com" (D8); README says the same.
- `README.md`: "Your data", its "No usage data" line and its "two exceptions" passage about the
  app's own web requests (rewritten as a list without a count, PostHog named).
- The release notes, under Behavior changes; `docs/FEATURES.md`.
- `branding/DESIGN.md` (the website spec kept in this repo): section 9.20 trust card "the app sends
  no usage data" (`:2630`) and section 9.16 Where your data lives (`:2411`), so a rebuilt website
  does not bring the old promise back.
- The website (a separate repo, a production deploy): its privacy words change too, live no later
  than the release that starts sending. That is the owner's follow up there, not this change.

### Where it goes (A3 = PostHog, D7)

- One PostHog project the developer owns, with **Discard client IP data** turned on (project
  settings) before the first release that sends. The app ships only its public `phc_` project key,
  which can add events and never read them, so the list stays readable only in the developer's
  PostHog account.
- Each send is one `office_running` event: `distinct_id` is the business's id (below), properties
  `name`, `city`, `region`, `country`, `kind`, `week`, and the same fields set on the person
  (`$set`), so each business is one person in PostHog with a last seen date. `$ip` is sent as null,
  as the old sender did (`git show f4826db8^:src/main/analytics.ts:252-257`).
- The office id: sha256 of the office's own random id, first 16 hex characters. A rename or a
  corrected place updates the same entry (`$set`); a business run from two computers is two entries.
- PostHog US cloud. The host `https://us.i.posthog.com` is a constant in the code, never a build
  value, so no build can send elsewhere. The key is a build value, injected in official release builds only next to `FAILURE_REPORT_KEY` (`release.yml:76`, so
  the Windows leg gets it too); builds from source have none and never send. The release build fails
  if the key does not start with `phc_` (a personal `phx_` key could read the list), and a
  blocking release step before build and publish, on every leg (Mac, Windows, Linux) of a tag build,
  fails when the key is missing; a manual dry run (`workflow_dispatch`) does not need it. The Mac leg
  is the gate (`release.yml:33`: Windows and Linux legs never stop the release), and the secret is
  shared, so a missing key stops the release there (unlike the failure canary at `release.yml:310-321`, which never blocks).
- Each event also carries `$geoip_disable: true`, so PostHog adds no location of its own.
- Reading the list: "running" means seen in the last few weeks, not the number of entries.
- Anyone could send a fake entry with the public key (accepted with D7). Failure reports are
  untouched: a different service, key and code path, and nothing here reaches the public repo.

### Files (estimate, 14)

| File | Change |
| --- | --- |
| `src/shared/officeCount.ts` (new) | pure: build the record from an office's fields, plain text rule, `kind` list, office id, ISO week, "is a send due" |
| `src/main/officeCount.ts` (new), `src/main/factoryReset.ts`, `src/main/index.ts` | the sender: per office `office-count.json` state (listed in `APP_DATA_ENTRIES`), the 5 minute and 6 hour checks, one POST to PostHog with a timeout |
| `src/main/index.ts` | start the checks; hand the open office's fields; send again after a profile save or business switch |
| `electron.vite.config.ts`, `.github/workflows/release.yml` | inject the PostHog key and host in official builds only |
| `src/renderer/src/components/OnboardingWizard.tsx`, `src/renderer/src/components/CompanyProfileFields.tsx` | the info icon beside Business name in setup and in Settings |
| `src/renderer/src/i18n/locales/en.json` | the info icon's words |
| `TELEMETRY.md`, `README.md`, `branding/DESIGN.md`, `docs/FEATURES.md` | the disclosure (see What the owner reads) |
| `test/office-count.test.cjs` (new), `test/case-study-docs.test.cjs` | record, `kind` mapping, id, week, due, sender, state, no key no send, the info icon in setup and Settings, `DO_NOT_TRACK` does not stop this send while it still stops failure reports, the `phc_` build check, doc pins |

## Temporal interrogation (0I)

```text
HOUR 1  foundations  shared/officeCount.ts: record from config (name, place as a whole, kind map,
                     country), plain text rule, office id, ISO week UTC, isDue(state, record, week)
HOUR 2-3 core        main/officeCount.ts: office-count.json read (corrupt = empty), one in flight
                     guard, POST https://us.i.posthog.com/i/v0/e/ with a 10 s timeout, state write
                     only after a 2xx; timers 5 min after open, every 6 h; onConfigWritten (config.ts:728)
                     with a changed sent field calls check now
HOUR 4-5 integration build define __OFFICE_COUNT_KEY__ only, host a constant (electron.vite.config.ts,
                     next to __REPORT_KEY__); build fails on a non phc_ key; release.yml blocking
                     step on both legs; info icon in OnboardingWizard.tsx and CompanyProfileFields.tsx
HOUR 6+  tests/docs  pure tests, sender tests with a fake fetch, DO_NOT_TRACK pin, doc pins in
                     TELEMETRY, README, DESIGN.md; FEATURES line; release notes Behavior changes
```

Effort: human team about 2 days; CC + gstack about 1 hour. Feasibility blockers: none in code.
Owner steps before the first release that sends: create the PostHog project with Discard client IP
on, add `OFFICE_COUNT_KEY` to release secrets, update the website words.

## Review sections

**Current scope.** Mode SELECTIVE EXPANSION (D3, recommended, owner chose it). Accepted: A1 (D1 owner
answer, every office counted, disclosure everywhere), A2 (D2 = C, nothing stops it), E1 (D4, weekly
resend), E2 (D5, kind), E3 (D6, country), A3 (D7 = PostHog). Deferred: none. Rejected: none.
Pending: none (S3-1 answered in Section 3, D8 = A).

### Section 1: Architecture

```text
 Renderer                         Main process                                  Outside
 ┌──────────────────────┐  config write   ┌──────────────────────────────┐
 │ OnboardingWizard     │───────────────▶ │ config.ts onConfigWritten    │
 │ CompanyProfileFields │  (info icon     │   └─ officeCount.checkNow()  │
 │  (InfoTip, words)    │   words only)   │ main/officeCount.ts          │  HTTPS POST   ┌─────────────┐
 └──────────────────────┘                 │   timers 5 min, 6 h          │─────────────▶ │ PostHog US  │
                                          │   in flight guard            │  phc_ key     │ (write only │
 config.json (per office) ──read────────▶ │   shared/officeCount.ts      │  $ip null     │  from app)  │
 office-count.json (per office) ◀─write──│     record, id, week, isDue  │  geoip off    └─────────────┘
                                          └──────────────────────────────┘                     │
                                                                              developer reads ─┘ only in
                                                                              their PostHog account
```

Data paths:

```text
happy  : name set → record → due (new week or changed fields) → POST 2xx → state { fingerprint, week }
nil    : no businessName → no record → nothing sent, nothing stored
empty  : name set, place empty → city "", region "", country "" sent; kind from map
error  : POST fails / times out / non 2xx → logged locally (fixed words), state unchanged,
         next 6 h check tries once again
no key : build without key → sender never starts
```

State per office (office-count.json, `{ fingerprint, week }`; `isDue` compares both): `absent → sent(fingerprint F, week W)`; `sent(F, W) → sent(F', W')` only after a
2xx in a later week or for a changed id; a failed send leaves it as it was. No backward transition.

Coupling: one new module, read only on config; no coupling to failure reports (separate key, host,
code). 10x/100x: one small request per office per week; PostHog's free tier covers 1 million events
a month. Single point of failure: PostHog; when it is down, the count waits. Rollback: a release
without the key stops all sends (the build value is empty); minutes, at the next release.
Platform: none; this stays one record. **OK**

### Section 2: Error and rescue map

```text
CODEPATH                    | WHAT CAN GO WRONG                 | RESCUE                      | OWNER SEES
----------------------------|-----------------------------------|-----------------------------|-----------
read office-count.json      | missing                           | treat as empty              | nothing
                            | corrupt JSON                      | treat as empty, overwrite on next success (each stored office may send once more that week; it updates the same entry) | nothing
build record                | name blank / only spaces          | no record, no send          | nothing
                            | businessType unknown value        | kind "unknown"              | nothing
POST to PostHog             | offline / DNS / TLS               | log "office count: network", retry next check | nothing
                            | timeout 10 s                      | abort, log "office count: timeout" | nothing
                            | 401/403 (bad key)                 | log "office count: key refused"; build check prevents | nothing
                            | 429 / 5xx                         | log status, retry next check (6 h is the backoff) | nothing
write office-count.json     | disk full / permission            | log "office count: state not saved"; may resend next check | nothing
```

No catch all: each branch logs a fixed phrase (owner rule: fixed words, never paths). The owner sees
nothing by design (D2: no control). **OK**

### Section 3: Security and threat model

| Threat | Likelihood | Impact | Mitigated |
| --- | --- | --- | --- |
| Someone extracts the key and reads the list | High (key ships) | High | Yes: `phc_` keys only write; build rejects any other key |
| Someone floods fake entries with the key | Medium | Low (a noisier list) | Accepted (D7); rotate the key if it happens |
| Name used to inject markup or links where read | Low | Low | Plain text rule; read only in PostHog |
| IP or location kept | High by default | Medium | Discard client IP on, `$ip` null, `$geoip_disable` |
| A sole trader's name is personal data (GDPR); no objection path | Medium | Medium | Accepted by owner (D2) |
| Owner asks to be deleted | Medium | Medium | Yes (D8): email hello@dontbemichael.com; developer deletes the person in PostHog |

### Section 4: Data flow and interaction edge cases

```text
config ──▶ VALIDATE (name non blank) ──▶ TRANSFORM (trim, strip controls, cut, map kind, id, week)
       ──▶ isDue? ──▶ POST ──▶ PERSIST state ──▶ done
shadow: nil name → stop | long text → cut | odd unicode → NFC | timeout → no persist
        two checks at once → in flight guard returns the running promise | switch mid send → the
        send finishes with the fields it captured; state is keyed by id, so no cross talk
```

Async ordering: invariant "at most one event per office id per week after a success, plus one per changed field set". Operations:
timer check and config write check. Order A: timer starts, awaits POST; save calls check, gets the
same in flight promise; after it settles, the save's fields are compared again and sent if changed.
Order B: save first, timer joins it. Mechanism: one module level promise plus re-check after settle.
Test: a fake fetch held open, a second check started, released; assert one POST, then a second POST
only when fields changed.

Interactions: the only UI is an info icon; no submit, no list. **OK**

### Section 5: Code quality

New code follows failureSender's shape (pure shared module plus main sender). No duplication: the
old PostHog sender is gone, so nothing to reuse but its known fields. Small functions, none past 5
branches. **OK**

### Section 6: Tests

```text
ITEM                         | TYPE | HAPPY                    | FAILURE                   | EDGE
record from config           | unit | all fields               | no name → null            | place from address vs businessCity, last comma, no comma
kind map                     | unit | each pack value          | -                         | core/unset with name → other; anything else → unknown
office id                    | unit | stable across runs       | -                         | rename keeps the id; two offices, two ids
ISO week UTC                 | unit | mid week                 | -                         | Sunday 23:59 UTC vs Monday 00:00 UTC; week 53
isDue                        | unit | new week → due           | same week same id → not   | changed id same week → due
sender                       | unit | 2xx → state written      | 500/timeout → no write    | concurrent checks → one POST
no key no send               | unit | key empty → no fetch     | -                         | -
DO_NOT_TRACK                 | unit | set → this still sends   | -                         | failure reports still stop
build check                  | unit | phc_ passes in a release | phx_ / other / empty fails | not a release: always empty (no send)
info icon                    | pin  | setup and Settings       | -                         | -
docs                         | pin  | new words in TELEMETRY, README, DESIGN.md | old "no usage data" gone | -
```

no_claim for the sender tests: PostHog's acceptance of the payload (fetch is faked; first live check
is the owner seeing the first entry after the release). 2am test: no key, no fetch. Hostile test: a
`phx_` key fails the build. **OK**

### Section 7: Performance

One request of under 1 KB a week per office; a state file of one line per business. Nothing on the
UI thread. **No issues found.**

### Section 8: Observability

PostHog is the dashboard: persons = businesses, last seen, filters by kind and country; a weekly
trend of `office_running` is the "running" count. Local log lines with fixed words for each failure.
Release: the blocking key step. **OK**

### Section 9: Deployment and rollout

Order: owner creates the PostHog project (Discard client IP on) and adds `OFFICE_COUNT_KEY`; website
words go live; then the release. No migration; existing offices send at their first check (D1). The
blocking step means a release cannot ship without the key, which is intended. Rollback: release
without the key or rotate it in PostHog. First hour check: the developer's own office appears in
PostHog. **OK**

### Section 10: Long term

Reversibility 4/5 (stopping is easy; what was sent stays in PostHog until deleted). Debt: one more
web host in the privacy words. Phase 2 could be anything else counted; each would need its own
disclosure. **OK**

### Section 11: Design and UX

UI is one info icon beside Business name, in setup and in Settings, using the existing InfoTip and
the D1 words. States: none (no loading, error or empty; nothing is shown about sends). Keyboard and
screen reader: InfoTip already is a button with a label. No mockup needed: no layout choice. **OK**

## Decision ledger

| ID and owner | Contract and evidence | Current | Proposed | Status | Exact approval and scope |
|---|---|---|---|---|---|
| A1 (owner) | How the business is counted: what is sent, and how the owner agrees. Promises `TELEMETRY.md:3,59-61,101`, `README.md:349`; rule "never sends without having shown the choice" (2026-09-24) | nothing is sent | collected from every office (no Yes or No), business name, city, state; the promise changes everywhere to say so, why, and that it is never shared or sold | approved (owner's own answer, not A, B or C) | D1, owner 2026-12-18: "change everywhere and say we collect this info as it is a 100% free product and in order to justify the investment we need to gauge the interest and impact and clear tell we never share or sell this data to anyone." Scope: what is sent and the disclosure. Supersedes the 2026-09-24 "shown the choice" rule for this send only. Whether an owner can stop it is A2 |
| A2 (owner) | Whether an owner can stop the count. Failure reports: no switch, DO_NOT_TRACK stops them (D14, D15). Privacy laws such as GDPR let a person object to processing based on legitimate interest; a sole trader's business name is personal data there | n/a | A: a Settings switch, on by default, plus DO_NOT_TRACK; B: DO_NOT_TRACK only, like failure reports; C: nothing stops it | approved (C) | D2 answer C, owner 2026-12-18, over recommendation A. Scope: no Settings switch, and DO_NOT_TRACK does not stop this send (it still stops failure reports) |
| E1 (owner, 0G) | Still running: a record sent once tells you an office was set up, not that it runs today. Owner ask: "which businesses are running the office" | send at setup and on change only | each office resends its record at most once a week while the app runs, so the record shows when it was last seen | approved (A, add) | D4 answer A, owner 2026-12-18. Scope: the same record resent at most once a week while the app runs; last seen kept |
| E2 (owner, 0G) | Kind of business: setup already stores it (`businessType`, `config.ts:262`: restaurant and food, retail, professional services, home services, SaaS and consulting, other). Owner goal: impact on small businesses | not sent | send the kind of business with the record | approved (A, add) | D5 answer A, owner 2026-12-18. Scope: the kind of business from setup's fixed list, one word |
| E3 (owner, 0G) | Country: city and state alone can be ambiguous across countries; the profile has it (`companyProfile.address.country`) | not sent | send the country with the record | approved (A, add) | D6 answer A, owner 2026-12-18. Scope: the country from the company profile |
| S3-1 (owner, Section 3) | What an owner can ask after sending: GDPR gives a right to erasure; PostHog can delete a person; D2 covers only stopping | n/a | A: the privacy page says how to ask for removal (email hello@dontbemichael.com) and that the developer deletes that business in PostHog; B: say nothing about removal | approved (A) | D8 answer A, owner 2026-12-18. Scope: one sentence in TELEMETRY and README with hello@dontbemichael.com; the developer deletes that business in PostHog on request |
| A3 (owner, 0I blocker) | Where the record goes. Promise: never shared; the list must not be readable by anyone else. The failure reports key ships inside the app and has issue write on the private reports repo, and GitHub issue write also reads (spec review F5.1); the hourly Action copies that repo into public issues (`TELEMETRY.md:63-65`) | n/a | A: PostHog, with its public write only project key, one person per business, IP discarded; B: a Google Form the developer owns, write only, rows land in a private Sheet; C: sealed records in a new private GitHub repo | approved (A, PostHog) | D7 round 2 answer A, owner 2026-12-18 (round 1: "would using posthog be better?"). Scope: PostHog with its public write only key, one person per business, Discard client IP on |

## Answered: D1 (A1)
Owner's own answer (above). Options offered were A ask, B on with switch, C no names.

## Former currentDecision (A1)
Commitment comparison:

```text
Commitment              | Source            | Current | A ask, owner picks       | B on, shown with switch | C anonymous count
What is sent            | owner ask         | nothing | name, city, state, country, app version | same as A        | country, state, app version
Owner agrees how        | 2026-09-24 rule   | n/a     | picks Yes or No, nothing pre chosen | sees a ticked switch | picks Yes or No
Existing offices        | pending           | n/a     | asked once               | on after update, told once | asked once
Answers "which businesses" | owner ask      | no      | yes, for owners who say Yes | yes, most offices   | no, only where
Public promise change   | TELEMETRY, README | n/a     | rewrite: sent only if you said Yes | rewrite: sent unless switched off | smaller rewrite
Where it goes           | pending (eng)     | n/a     | private reports repo, never public | same            | same
Stop it                 | D15               | n/a     | Settings switch, DO_NOT_TRACK | same              | same
```

Question: D1 — A1: How should the app count which businesses run the office? Project: Don't Be Michael. ELI10: today the app tells nobody that an office exists, and its privacy page promises no usage data and never your office name. A business name with its city names a real business, often the owner's own name for a one person shop, so sending it means changing that promise and letting the owner choose (your 2026-09-24 rule: never send without showing the choice). Stakes: the count you want versus the app's clearest trust promise. Recommendation: A because it gets you names and places from every owner who agrees, keeps your rule, and the page can say truthfully that nothing is sent unless you said yes. Note: options differ in kind, not coverage, no completeness score.
Header: How to count
A) Owner says Yes or No (recommended)
Effort M, low risk; setup's last step and Settings show exactly what is sent (business name, city, state, country) with Yes and No, nothing pre chosen; existing offices are asked once; sent once and on change to the private reports repo, with a Settings switch and DO_NOT_TRACK to stop it. ✅ Keeps your rule and an honest privacy page. ✅ Names and places from every owner who agrees. ❌ Some owners will say No, so the count is a floor.
B) On by default, shown with a switch
Effort M, medium risk; setup shows the same line with the switch already on, and existing offices start sending after the update with a one time notice. ✅ Counts nearly every office. ✅ Still shows the choice. ❌ Sends a name before most owners read the line, a weaker fit for privacy laws that want a clear yes.
C) Count without names
Effort M, low risk; Yes or No as in A, but only country and state are sent, never the name or city. ✅ Nothing identifying leaves. ✅ Smallest promise change. ❌ Does not tell you which businesses, only where offices run.

## Answered: D2 (A2) = C, no way to stop it

## Former currentDecision (A2)
Commitment comparison:

```text
Commitment            | Source           | Current | A switch + DNT        | B DNT only (like failure reports) | C no way to stop
Collected by default  | D1               | n/a     | yes                   | yes                               | yes
Owner can stop it     | pending          | n/a     | Settings switch, and DO_NOT_TRACK | DO_NOT_TRACK in the shell  | no
Fit with privacy laws | GDPR objection   | n/a     | right to object met   | met only for technical owners     | not met
Count completeness    | owner ask        | n/a     | nearly all            | nearly all                        | all
```

Question: D2 — A2: Can an owner stop their business from being counted? Project: Don't Be Michael. ELI10: you chose to count every office and say so plainly. Laws like GDPR let a person object to this kind of collection, and for a one person shop the business name is the owner's own name. Failure reports stop only with a shell setting (DO_NOT_TRACK), which owners will not find. A switch in Settings, on by default, lets the few who mind turn it off and keeps nearly every office counted. Stakes: a complaint or legal objection from an owner abroad versus a slightly smaller count. Recommendation: A because it meets the right to object at almost no cost to the count. Note: options differ in kind, not coverage, no completeness score.
Header: Stop it
A) Settings switch, on by default (recommended)
Effort S, low risk; one switch in Settings with the same words as the privacy page, on by default, plus DO_NOT_TRACK; turning it off stops future sends. ✅ Owners who mind can say no. ✅ Nearly every office still counted. ❌ One more switch in Settings.
B) DO_NOT_TRACK only
Effort S, low risk; works like failure reports: only the DO_NOT_TRACK shell setting stops it. ✅ Same as failure reports. ✅ No new switch. ❌ Owners who are not technical have no way to object.
C) No way to stop it
Effort S, low risk; every office is counted, always. ✅ The fullest count. ✅ Simplest. ❌ Ignores DO_NOT_TRACK, which the app honours everywhere else, and gives no way to object.

## Mode

SELECTIVE EXPANSION (D3, owner 2026-12-18). Core fixed by A1 and A2. HOLD checks: 14 files
(listed under Files); destination PostHog (A3); the smallest change sends one closed record.

## Answered: D4 (E1) = A, add

## Former currentDecision (E1)
Commitment comparison:

```text
Commitment        | Source    | Current            | A add             | B defer       | C skip
When it is sent   | A1        | setup and on change | plus once a week while the app runs | as Current | as Current
Tells "still running" | owner ask | no             | yes, last seen    | no            | no
Privacy words     | A1        | name, city, state  | plus "and once a week while the app runs" | as Current | as Current
```

Question: D4 — E1: Should each office also say it is still running? Project: Don't Be Michael. ELI10: a record sent at setup tells you a business set up the office, not whether it still uses it next month. If each office resends the same record about once a week while the app is open, you see when each business was last seen, which is the real answer to "which businesses are running the office". Nothing new is sent, only the same record again. Stakes: knowing active offices versus a list that only grows. Recommendation: A because "running" is the word in your ask and a one time send cannot answer it. Note: options differ in kind, not coverage, no completeness score.
Header: Still running
A) Add (recommended)
Effort S, low risk; the same record goes again at most once a week while the app runs, and the record keeps a last seen date. ✅ Tells you which offices are active. ✅ Nothing new is sent. ❌ A weekly send to describe on the privacy page.
B) Defer to TODOS.md
Effort S (zero implementation now); build the one time send first and add the weekly resend later. ✅ Smaller first change. ✅ Can add once you see the list. ❌ Until then you cannot tell active from abandoned.
C) Skip
Effort S (zero implementation); send only at setup and on change. ✅ Simplest. ✅ Fewest sends. ❌ Never tells you if an office stopped.

## Answered: D5 (E2) = A, add

## Former currentDecision (E2)
Commitment comparison:

```text
Commitment        | Source         | Current           | A add               | B defer   | C skip
Record fields     | A1, E1         | name, city, state | plus kind of business (from setup's list) | as Current | as Current
Impact by kind    | owner goal     | no                | yes, e.g. how many restaurants | no | no
```

Question: D5 — E2: Should the record also say what kind of business it is? Project: Don't Be Michael. ELI10: setup already asks the owner to pick a kind of business: restaurant and food, retail, professional services, home services, SaaS and consulting, or anything else. Sending that one word lets you see impact by kind (say, how many restaurants run an office) without guessing from names. It is a choice from a fixed list, nothing typed. Stakes: impact by kind of business versus one more field on the privacy page. Recommendation: A because your goal is impact on small businesses, and the kind is the cheapest way to see which ones it helps. Note: options differ in kind, not coverage, no completeness score.
Header: Kind
A) Add (recommended)
Effort S, low risk; the record carries the kind of business picked in setup, one word from the fixed list. ✅ Impact by kind of business. ✅ Nothing typed, from a fixed list. ❌ One more field to name on the privacy page.
B) Defer to TODOS.md
Effort S (zero implementation now); send name, city and state first, add the kind later. ✅ Smaller first change. ✅ Easy to add later. ❌ Records sent before then lack it.
C) Skip
Effort S (zero implementation); keep to name, city and state. ✅ Exactly your ask. ✅ Fewest fields. ❌ Kinds can only be guessed from names.

## Answered: D6 (E3) = A, add

## Former currentDecision (E3)
Commitment comparison:

```text
Commitment        | Source        | Current                 | A add        | B defer    | C skip
Record fields     | A1, E2        | name, city, state, kind | plus country | as Current | as Current
Place is unambiguous | owner goal | not always (Paris, Texas or France) | yes | no | no
```

Question: D6 — E3: Should the record also carry the country? Project: Don't Be Michael. ELI10: city and state can point to two places (Paris in Texas or Paris in France, where the state field may be empty), and some countries have no states. The company profile already holds the country. Adding it makes every place on your list clear. Stakes: a clean map of where offices run versus one more field. Recommendation: A because it costs one field the app already has and removes every doubt about where a business is. Note: options differ in kind, not coverage, no completeness score.
Header: Country
A) Add (recommended)
Effort S, low risk; the record carries the country from the company profile. ✅ Every place is clear. ✅ Already in the profile. ❌ One more field to name on the privacy page.
B) Defer to TODOS.md
Effort S (zero implementation now); add the country later. ✅ Smaller first change. ✅ Easy to add. ❌ Early records may be ambiguous.
C) Skip
Effort S (zero implementation); keep city and state only. ✅ Exactly your ask. ✅ Fewest fields. ❌ Some places stay ambiguous.

## Spec review round 1 (2026-12-18)

Score 5/10, FAIL. Applied without a question (mechanics, owner rule 2026-10-27): stale premise text
marked superseded; full list of false lines in TELEMETRY.md and README; existing offices stated;
local state file; `kind` closed list; city split; plain text rule; `key` dropped (the receiver
groups by the fields); timing in numbers; website live no later than the release. Open: where the
record goes (A3, below), and deletion on request (Section 3).

## D7 first round (A3): owner asked "would using posthog be better?"; options revised

## Former currentDecision (A3), round 1
Commitment comparison:

```text
Commitment            | Source         | Current | A Google Form           | B sealed GitHub issues      | C own server
Readable with the app's key | promise  | n/a     | nothing to read: no key, write only | ciphertext only | write only
Developer reads it in | owner ask      | n/a     | a Google Sheet           | a small decrypt script      | whatever is built
New infrastructure    | none today     | n/a     | one Form and Sheet       | one private repo, one key pair, a token | a server to run and pay for
Fake rows possible    | any open send  | n/a     | yes                      | yes                         | yes, unless more is built
Separate from failure reports | F2.3, F5.2 | n/a  | yes                      | yes, own repo and token     | yes
New web host for the app | disclosure  | n/a     | docs.google.com          | api.github.com (already used) | the server's
```

Question: D7 — A3: Where should each office's record go, so only you can read the list? Project: Don't Be Michael. ELI10: the record has to travel from every computer to you, with no server today. Reusing the failure reports channel is not safe: its key ships inside the app, and anyone who pulls it out could read every business on the list, and that repo is copied to public issues every hour. A Google Form only accepts answers: the app can add a row, nobody can read rows back, and you see them in a private Google Sheet. Stakes: your promise that the list is never shared. Recommendation: A because it keeps the list private with no key in the app and no server, and you read it in a sheet. Note: options differ in kind, not coverage, no completeness score.
Header: Destination
A) Google Form to a Sheet (recommended)
Effort S, low risk; you create one Google Form with the five fields and a week; the app posts each record to it; answers land in your private Sheet, where you can sort by business and see the last week seen. ✅ Nothing in the app can read the list. ✅ No server, readable in a sheet. ❌ Relies on Google Forms keeping its answer address stable, and anyone could add a fake row.
B) Sealed records on GitHub
Effort M, medium risk; the app encrypts each record to your public key and files or updates one issue per business in a new private repo with its own token; you read them with a small script and your private key. ✅ Stays on GitHub. ✅ A pulled key shows only scrambled text. ❌ Reading the list needs the script and your key; more moving parts.
C) A small server you run
Effort L, medium risk; a small web service (for example a Cloudflare Worker) accepts records and stores them. ✅ Full control, can reject junk. ✅ Room for later features. ❌ A server to build, secure and keep paying for.

## Answered: D7 round 2 (A3) = A, PostHog

## Former currentDecision (A3), round 2
Commitment comparison:

```text
Commitment            | Source        | A PostHog                         | B Google Form          | C sealed GitHub issues
Readable with what ships in the app | promise | no: the phc_ project key only writes (PostHog privacy docs) | no: a form only takes answers | ciphertext only
Last seen per business (E1) | D4      | built in: one person per business, last seen and weekly charts | sort the sheet yourself | a script
Developer reads it in | owner ask     | PostHog: list of businesses, filters by kind and place, trends | a Google Sheet | a decrypt script
Infrastructure        | none today    | one PostHog project, free tier (the app had a PostHog sender, deleted in f4826db8) | one Form and Sheet | repo, key pair, token
IP addresses          | privacy       | Discard client IP turned on in the project | Google sees it | GitHub sees it
Fake rows possible    | open send     | yes                               | yes                    | yes
Named on the privacy page | D1        | PostHog, as the place it is kept  | Google                 | GitHub
```

Question: D7 — A3 (round 2): Where should each office's record go: PostHog, a Google Form, or GitHub? Project: Don't Be Michael. ELI10: yes, PostHog fits better. Its project key is public by design and can only add data, never read it, so shipping it in the app keeps the list private. It also does the "still running" part for you: each business becomes one entry with a last seen date, and you can filter by kind of business and place and watch the count over time. The app had a PostHog sender before, so little is new. Turn on "Discard client IP" in the project so no IP address is kept. Stakes: the promise that the list is never shared, and how easily you can read it. Recommendation: A because it is write only from the app, gives you last seen and trends without building anything, and costs nothing at this size. Note: options differ in kind, not coverage, no completeness score.
Header: Destination
A) PostHog (recommended)
Effort S, low risk; one PostHog project with Discard client IP on; the app sends one event per business per week with its public phc_ key, keyed so each business is one entry; you see the list, last seen, kinds and places there. ✅ Write only from the app. ✅ Last seen and trends built in. ❌ A third party holds the list, named on the privacy page, and anyone could send a fake entry.
B) Google Form to a Sheet
Effort S, low risk; the app posts each record to a Form you own; rows land in your private Sheet. ✅ Write only from the app. ✅ A plain spreadsheet. ❌ Last seen and trends are yours to build in the sheet, and Forms' answer address is not an official API.
C) Sealed records on GitHub
Effort M, medium risk; records encrypted to your key, one issue per business in a new private repo. ✅ Stays on GitHub. ✅ A pulled key shows scrambled text. ❌ Needs a script and your private key to read.

## Spec review round 2 (2026-12-18)

Score 7/10, FAIL. Applied (mechanics): `other` for "Something else"; `key` leftover removed;
PostHog named in the owner's words and TELEMETRY (US cloud, chosen as the old sender's host); web
request count three; never opened offices; plain text rule trimmed to sanitising; no send under the
test harness; `$geoip_disable`; `phc_` build check and a missing key release check; id limits
stated; D2 pinned by tests; file count 12.

## Spec review round 3 (2026-12-18)

Score 7/10, FAIL on three narrow gaps, all applied: the info icon in setup's own name field
(`OnboardingWizard.tsx`); `branding/DESIGN.md` and TELEMETRY line 11 added to the disclosure; the
missing key step blocks the release; place fallback decided as a whole; "test harness" replaced by
"no key built in, no send". Loop stops at 3 rounds; remaining issues: none known.

## Answered: D8 (S3-1) = A

## Former currentDecision (S3-1)
Commitment comparison:

```text
Commitment        | Source        | A say how to remove | B say nothing
Fits D2           | D2            | yes, nothing stops sending | yes
Right to erasure  | GDPR, CCPA    | met on request      | not offered
Work for you      | owner         | delete a person in PostHog when asked (rare) | none
Privacy words     | D1            | one more sentence   | as planned
```

Question: D8 — S3-1: Should the privacy page say how a business can ask to be removed from the count? Project: Don't Be Michael. ELI10: you chose that nothing stops the count. Removal is a different thing: after a business has been counted, privacy laws in Europe and California let it ask you to delete what you hold. PostHog can delete one business in a click. One sentence on the privacy page, "To have your business removed, email hello@dontbemichael.com", covers it. Stakes: a complaint you cannot answer versus a rare email. Recommendation: A because it costs one sentence and a rare click, and keeps your "never shared or sold" promise easy to stand behind. Completeness: A 10/10, B 6/10.
Header: Removal
A) Say how to remove (recommended)
Effort S, low risk; TELEMETRY and README add one sentence with the email; when asked, you delete that business in PostHog. ✅ Meets erasure requests. ✅ Sending stays as decided. ❌ A removed business is counted again at its next weekly send unless it stops using the app.
B) Say nothing
Effort S (zero implementation); the page names no removal path. ✅ Fewest words. ✅ No requests to handle. ❌ An owner who asks has nowhere written to turn, and laws that grant erasure still apply.

## Outside voice (DeepSeek V4 Pro, adversarial, 2026-12-18)

One pass (`codex exec -p deepseek-review`, read-only). 12 findings; disposition:

| # | Finding | Disposition |
| --- | --- | --- |
| 1 | Not every office: only the open one; never opened ones wait | Rejected: an office never opened is not running, which is what is counted (E1). Setup requires a name (`businessProfile.ts`), so only offices from before business mode go uncounted; stated |
| 2 | Removal is not durable: the next weekly send recreates it | Covered by D8: the owner chose A with that downside on the option |
| 3 | `distinct_id` from editable fields splits renames, merges look alikes | Applied (mechanics): hashed random office id |
| 4 | "Never share" while PostHog stores it | No change: the words say "we keep it in our PostHog account"; PostHog stores it for us, nobody receives it for their own use |
| 5 | Website words not gated | Applied as a land step in the release notes and land checklist; the website is a separate repo the app cannot check |
| 6 | `config:update` misses other writers | Applied: `onConfigWritten` |
| 7 | Key check misses Linux, breaks dry runs | Applied: every leg of a tag build; dry runs exempt |
| 8 | Web request count wrong | Applied: a list without a count |
| 9 | "Austin TX" loses the state | Applied: arrives whole as the city; stated |
| 10 | Same week edits make new persons | Resolved by 3 |
| 11 | Corrupt state claim | Applied: corrected |
| 12 | Host is a build value | Applied: host is a constant |

No finding reopens an owner decision.

Approval readiness: PASS. Rows checked: A1 (D1 owner's own answer), A2 (D2 = C), E1 (D4 = A),
E2 (D5 = A), E3 (D6 = A), A3 (D7 round 2 = A), S3-1 (D8 = A). Mechanics applied without a question
under the owner's 2026-10-27 rule (plan reviews decide small mechanics): spec review rounds 1 to 3,
outside voice dispositions 3, 5 to 12. No unanswered rows.

## Review outputs

REALITY: already-done pass: nothing sends business identity today (f4826db8 removed usage stats).
REALITY: binding-decisions resolved: the 2026-09-24 "shown the choice" rule is superseded for this
send by D1. PLAN_REALITY: checked against `config.ts:262-271`, `OnboardingWizard.tsx:61,440,716-729`,
`CompanyProfileSettings.tsx:35`, `config.ts:728`, `release.yml:47,76,310-321`, `TELEMETRY.md:3,11,59-61,94,101-102`,
`README.md:343,349`, `branding/DESIGN.md:2411,2630`.

### NOT in scope

- An owner switch or DO_NOT_TRACK for this send: rejected by D2 (C).
- Counting offices never opened after the update: rejected (outside voice 1): not running.
- A server side block list after removal: not chosen; D8's option named the resend.
- The website's own privacy page: owner's follow up in the website repo (no TODO here).

### What already exists

- Company profile and business fields (`config.ts`, `companyProfile.ts`): reused as the source.
- Failure reports (`failureSender.ts`): the pattern (pure shared module plus main sender, build
  value key, official builds only) is reused; its key, repo and code are not.
- The old PostHog sender (deleted, `f4826db8^:src/main/analytics.ts`): host and `$ip: null` reused.
- InfoTip: reused for the disclosure icon.
- `onConfigWritten` (`config.ts:728`): reused as the change trigger.

### Dream state delta

```text
TODAY            → THIS PLAN                                → 12 MONTHS
no idea who runs   list of businesses, kind, place, last      impact stories: which kinds stay,
the office         seen, weekly running count in PostHog      where offices cluster, featured cases
```

### Failure modes registry

| Codepath | Failure | Rescued | Test | Owner sees | Logged |
| --- | --- | --- | --- | --- | --- |
| POST | network, timeout, 429/5xx | retry next 6 h check | yes | nothing (D2) | fixed words |
| POST | 401/403 | build check prevents; logged | yes (build check) | nothing | fixed words |
| state file | corrupt / unwritable | treat as empty / resend | yes | nothing | fixed words |
| release | key missing | blocking step on tag builds | pin in release.yml test | release fails | CI |

Critical gaps: 0.

### Scope expansion decisions

| Proposal | Answer | Status |
| --- | --- | --- |
| E1 weekly still running send | D4 = A | accepted |
| E2 kind of business | D5 = A | accepted |
| E3 country | D6 = A | accepted |

## Implementation Tasks

Synthesized from this review's findings. Each task derives from a specific
finding above. Run with Claude Code or Codex; checkbox as you ship.

- [ ] **T1 (P1, human: ~3h / CC: ~15min)** — shared — Build the record, office id, week and isDue
  - Surfaced by: What is sent; Section 6 rows record, kind map, office id, ISO week, isDue
  - Files: `src/shared/officeCount.ts`, `test/office-count.test.cjs`
  - Verify: `node --test test/office-count.test.cjs` (record, kind map against every pack, office id hash,
    ISO week, isDue on fingerprint and week, non string fields, length cut, control strip, NFC)
- [ ] **T2 (P1, human: ~4h / CC: ~15min)** — main — Sender with state, timers, onConfigWritten, one in flight
  - Surfaced by: When; Sections 2 and 4 (error map, async ordering)
  - Files: `src/main/officeCount.ts`, `src/main/index.ts`, `src/main/factoryReset.ts`, `test/office-count.test.cjs`, `test/factory-reset.test.cjs`
  - Verify: sender tests with a fake fetch (2xx, 500, timeout, two checks at once, no key, DO_NOT_TRACK,
    request body fields, corrupt and wrong shape state, first write creates the folder, a
    `harnessHome` only write sends nothing); source pin for start, stop and onConfigWritten in index.ts
  - Also: `createOfficeCountSender(deps)`; `stop()` in quit, switch and reset teardown; timers unref
- [ ] **T3 (P1, human: ~2h / CC: ~10min)** — build — Key build value, phc_ check, blocking release step
  - Surfaced by: Where it goes; outside voice 7 and 12
  - Files: `electron.vite.config.ts`, `.github/workflows/release.yml`, test pin
  - Verify: build check test (`^phc_[A-Za-z0-9._-]+$` after trim passes; `phx_`, bare `phc_`, spaces fail; empty passes); release.yml pin
- [ ] **T4 (P1, human: ~1h / CC: ~10min)** — UI — Info icon beside Business name in setup and Settings
  - Surfaced by: What the owner reads; spec round 3 item 1
  - Files: `src/renderer/src/components/OnboardingWizard.tsx`, `src/renderer/src/components/CompanyProfileFields.tsx`, `src/renderer/src/i18n/locales/en.json`
  - Verify: pin test for both places; words have no dashes
- [ ] **T5 (P1, human: ~2h / CC: ~10min)** — docs — Disclosure everywhere, removal line
  - Surfaced by: D1, D8; spec rounds 1 and 3; outside voice 8
  - Files: `TELEMETRY.md`, `README.md`, `branding/DESIGN.md`, `docs/FEATURES.md`, `test/case-study-docs.test.cjs`
  - Verify: doc pins: new words present, "sends no usage data" gone, removal email present
- [ ] **T6 (P2, owner)** — release — PostHog project, secret, website words before the release
  - Surfaced by: Section 9
  - Files: none in this repo
  - Verify: the developer's own office appears in PostHog within an hour of the release

### Completion Summary

- Mode: SELECTIVE EXPANSION. Scope proposals: 3 proposed, 3 accepted, 0 deferred.
- Decisions: 8 asked (D1 to D8), 0 unresolved. Critical gaps: 0.
- Sections 1 to 11 reviewed; Section 11 small (one info icon).
- Spec review: 3 rounds (5, 7, 7 of 10), all findings applied.
- Outside voice: DeepSeek V4 Pro, completed, 12 findings: 9 applied, 1 resolved by another, 2
  rejected with reasons, 0 open.
- Tasks: 6 (5 P1, 1 owner step).

## Engineering review (2026-12-18)

Target: this plan (named by the owner's choice D9). Prerequisite offer skipped: the target is itself
a CEO reviewed design doc.

### Scope challenge

- Complexity: 14 files, 2 new modules (`shared/officeCount.ts`, `main/officeCount.ts`): the gate
  trips. Structure: original arrangement, auto decided under the owner's standing rule "never ask
  file or module layout choices; pick the recommended one" (memory, no-code-arrangement-questions).
  A smaller arrangement (one main module) loses tests that run without Electron, the pattern
  `failureSender.ts` already uses. Scope accepted as is.
- Reuse: no PostHog library: `posthog-node` was dropped in fc9a02fb after the old sender went in
  f4826db8; one `fetch` POST needs none (boring tech, no new dependency).
- Search: PostHog capture is `POST {host}/i/v0/e/` with `api_key`, `distinct_id`, `event`,
  `properties` ([capture docs](https://posthog.com/docs/api/capture)); `$set` inside properties sets
  person properties. `$geoip_disable` is the property posthog-node's `disableGeoip` adds (the old
  sender relied on it, `f4826db8^:src/main/analytics.ts:203-207`); Discard client IP in the project
  stays the guarantee. [Layer 1]
- TODOS.md: nothing blocks this plan.
- Distribution: release CI only; covered by T3.

REALITY: premise-table pass unverified=0: phc_ write only (PostHog privacy docs), host and $ip
(`f4826db8^:analytics.ts:198,257`), onConfigWritten (`config.ts:728`), random office id
(`officeSettings.ts:269`), setup name field (`OnboardingWizard.tsx:716-729`) `docs/designs/which-businesses-run-the-office.md`
REALITY: already-done pass: origin/main has no office count or PostHog work since 2026-12-18 `git log origin/main`
REALITY: surface-check pass: `/i/v0/e/` route and fields match the capture docs; release env at `release.yml:70-76`
REALITY: binding-decisions pass: D1 to D8 in this plan's ledger honoured; decision search shows no conflicting branch decision `gstack-decision-search`
REALITY: numbers finding: effort figures `[estimated]`; PostHog free tier 1M events a month `[estimated: PostHog pricing, re-check before gate]`; event size under 1 KB `[estimated]` `docs/designs/which-businesses-run-the-office.md`
REALITY: deferred-asks pass: no linked issue `n/a receipt: owner ask in chat, 2026-12-18`
REALITY: pr-count pass: one PR, on the running branch with the release `memory: one-running-branch`

### Section 1: Architecture

Two shapes. A (chosen): pure `shared/officeCount.ts` (record, kind map, office id hash, ISO week,
isDue) plus `main/officeCount.ts` (state file, timers, trigger, POST). B: one `main/officeCount.ts`
with the pure parts as unexported functions. A hides the wire and storage details in the sender and
the rules in a module tests can load without Electron; B needs Electron stubs to test the rules.
Pick A.

Red flags: hand synced list (the `kind` list repeats the pack `businessType` values in
`resources/packs/*.json`): fix with a test that every pack's `businessType` maps to a kind other
than `unknown`. No other flag.

Findings:
1. [P2] (confidence 9/10) Release gate on non Mac legs: `release.yml:33` makes Windows and Linux legs
   `continue-on-error`, so their key check fails only that leg. The Mac leg is the gate; the secret
   is shared, so a missing key fails the Mac leg and stops the release. Plan text corrected.
2. [P2] (confidence 8/10) Office id source: the open office's id comes from `currentOfficeId()`
   (`officeSettings.ts`); with no office open (first run before setup) nothing is sent. Plan text
   added.
3. [P1] (confidence 10/10, outside voice pass 1, partial) A new data file must join
   `APP_DATA_ENTRIES` (`factoryReset.ts:90`) or `test/factory-reset.test.cjs:107-124` fails; and
   per office state belongs in `officeDataPath`. Plan text corrected; T2 files updated.
4. [P3] (confidence 9/10) Development builds have no key, so the owner's own dev office never sends;
   only release builds count. Stated.

Dispositions: 1 to 4 applied as mechanics (owner rule 2026-10-27); the kind map test goes into T1.

Outside voice pass 2 (DeepSeek V4 Pro, completed; pass 1 timed out after finding the reset list):
5. [P1] (9/10) Host still listed as a build define in the hour plan: removed; only the key is a define.
6. [P1] (9/10) State must hold `{ fingerprint, week }` so a same week change is due: applied.
7. [P2] (8/10) A business switch writes `harnessHome` (`index.ts:5026`), fires `onConfigWritten`,
   then `restartApp` exits (`restart.ts:24-36`), cutting the POST: the listener ignores writes that
   only change `harnessHome`; the relaunched app sends at its 5 minute check. Applied.
8. [P2] (9/10) Timer teardown: `stop()` from `teardownAndQuit` (`index.ts:7000`), the switch
   teardown (`index.ts:4990`) and `stopForReset` (`index.ts:7122`); timers `unref()`. Applied.
9. [P2] (8/10) No module level state: `createOfficeCountSender(deps)` like `createFailureSender`
   (`failureSender.ts:65`), one instance held in `index.ts`, since `bootstrapHiveServices` runs more
   than once (`index.ts:4889,5011,8461`). Applied.
10. [P2] (8/10) Tests: a source pin for the `index.ts` wiring (start, stop, onConfigWritten); the
   request body asserted (api_key, hashed distinct_id and never the raw office id, `$set`, `$ip`
   null, `$geoip_disable`, no paths); corrupt and wrong shape state; non string config fields;
   length cut, control strip, NFC. Applied to T1 and T2.
11. [P3] (9/10) `mkdirSync(dirname(path), { recursive: true })` before the first state write
   (`officeDataPath` only joins, `config.ts:596-604`). Applied.
12. [P3] (9/10) Type check `businessName` and `businessCity` before `trim()`
   (`readStoredConfig` spreads unvalidated JSON, `config.ts:559-578`). Applied.
13. [P3] (8/10) Key check `^phc_[A-Za-z0-9._-]+$` after trim. Applied.

Dispositions: 5 to 13 applied as mechanics (owner rule 2026-10-27); none changes an owner decision.

### Section 2: Code quality

- Sender shape mirrors `failureSender.ts` (`createOfficeCountSender(deps)`); no shared helper needed: the two send to different hosts
  with different keys and payloads (one caller each; no extraction).
- `isDue` and the record builder stay under 5 branches each.
- Fixed log words, never paths or names (owner rule on report fields).

No issues found beyond Section 1.

### Section 3: Tests

Framework: node:test with `loadTs` (`test/*.test.cjs`, `node tools/run-tests.cjs`). Coverage from
Section 6 of the CEO review is carried as is, plus the kind map pack test (Section 1). Regression
rule: no existing behavior changes except the docs; the doc pins in `test/case-study-docs.test.cjs`
that assert "no usage data" wording must be updated to the new words, not deleted.

```text
NEW                              TEST                                    TYPE
record / kind / office id / week  office-count.test.cjs                  unit
kind map covers every pack        office-count.test.cjs (reads packs)    unit
isDue                             office-count.test.cjs                  unit
sender 2xx/500/timeout/concurrent office-count.test.cjs (fake fetch)     unit
no key no send; DO_NOT_TRACK      office-count.test.cjs                  unit
phc_ build check                  office-count.test.cjs (config fn)      unit
release step                      release pin (release.yml text)         pin
info icon setup and Settings      pin                                    pin
docs words                        case-study-docs.test.cjs               pin
```

No E2E: nothing in the UI changes beyond an icon. Flakiness: the ISO week tests use fixed dates.

### Section 4: Performance

One POST a week per office, a one line per office state file, a 6 hour timer. No issues found.

### Engineering outputs

Approval readiness (eng): PASS. Owner rows unchanged (A1, A2, E1, E2, E3, A3, S3-1). Engineering
findings 1 to 13 are mechanics applied under the owner's 2026-10-27 rule; structure auto decided
under the no-code-arrangement rule. No unanswered rows.

NOT in scope (eng): a PostHog library (one `fetch`); batching events; any UI beyond the info icon.

What already exists: `failureSender.ts` (factory and deps pattern), `officeDataPath` (per office
files), `onConfigWritten` (change trigger), `APP_DATA_ENTRIES` (reset list), InfoTip.

Failure modes: 0 critical gaps (every failure path has a rescue, a fixed log line and a test).

Worktree parallelization: Lane A: T1 then T2 (shared then main, T2 needs T1). Lane B: T3 (build and
release). Lane C: T4 and T5 (UI words and docs). Launch A, B and C; merge; run the full suite.
Conflict flag: `en.json` only in lane C.

Test plan: `~/.gstack/projects/agentvivekkumar-dontbemichael/moblizeit-mit-ceo-review-mixed-topics-57ab9a-eng-review-test-plan-20261218-235314.md`.

Completion summary (eng):
- Step 0: scope accepted as is (structure auto decided: original arrangement).
- Reality rows: 7/7 emitted, 0 unverified premises.
- Architecture: 4 issues (plus 9 from the outside voice). Code quality: 0. Tests: diagram produced,
  gaps folded into T1 and T2. Performance: 0.
- Failure modes: 0 critical gaps. Unresolved decisions: 0.
- Outside voice: DeepSeek V4 Pro via Codex, pass 1 timed out (one finding read from its log),
  pass 2 completed with 9 findings, all applied.
- Parallelization: 3 lanes.
- Lake Score: 0/0 (no completeness scored questions in this review).

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 1 | CLEAR | 3 proposals, 3 accepted, 0 deferred |
| Outside Review | `codex exec -p deepseek-review` (adversarial) | Independent 2nd opinion | 3 | completed (CEO 1, eng 2 of which 1 timed out) | 22 findings; 22 resolved; 0 unresolved |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 1 | CLEAR | 13 issues, 0 critical gaps |
| Design Review | `/plan-design-review` | UI/UX gaps | 0 | not run | — |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | not run | — |

- **OUTSIDE COVERAGE:** DeepSeek V4 Pro through Codex. CEO phase: completed, 12 findings. Eng phase:
  pass 1 timed out at 10 minutes with no answer (one finding read from its log and applied); pass
  2 completed, 9 findings, all applied.
- **CROSS-MODEL:** native review and DeepSeek agreed the host must be a constant and the release
  check matters; DeepSeek alone found the reset list, the switch race, timer teardown and the
  state shape.
- **VERDICT:** CEO + ENG CLEARED — ready to implement.

NO UNRESOLVED DECISIONS

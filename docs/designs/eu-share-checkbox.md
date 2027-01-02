# A box in setup for the information we receive

Status: built 2026-12-26 (T1 to T5), ships in 0.7.5. Still open: the website's privacy page, live before the release
(docs/website-changes.md, 15 to 17), and T6, the privacy lawyer, was dropped (owner, 2026-12-31).

## One tick for everything (owner, 2026-12-31)

"what we need is that checkbox gives consent to get us data like rest of the world. we do not need more permissions to then
put their name and location or testimonial on the website. the checkbox just need to say in minimal words that allows us to
use the data. we do not sell stays true."

Replaces rule 10, the words in A2 and the info text below. Ships in 0.7.9.

- **The box says:** "The makers of this app may use my business details, name and email, and show my business and any testimonial
  I give on their website. My data is never sold. I can stop anytime in Settings." The website is in the visible words, not only
  behind the icon, because a yes only covers what is read. The icon lists what is shown and how to be taken off.
- **It still starts empty,** and no tick still means only the anonymous count.
- **A tick from 0.7.5 to 0.7.7** was put under "only if you say yes when we ask". It keeps those words in Settings and that
  promise: the record says `agreed: yes`, and we ask by email before listing it. Unticking and ticking again puts it under the
  new words.
- A new tick stores `shareSite: 'yes'` beside `shareInfo`, and its record says `agreed: website`. Only those may be listed
  without asking.
- The owner's own name shows only with a testimonial they give; the email never does.

## The ask (owner, 2026-12-26)

"in order for eu compliance, add a checkbox on the onboarding that is checked by default and says "We get this info to
understand our user base and for feedback. You can email at hello@dontbemichael.com to remove this anytime""

## Premise (0A)

- **Real need:** a business in the EU can use the app without us breaking EU privacy law (GDPR) over what the app sends us.
- **Today:** setup tells the owner behind an info icon and offers no choice. Finishing setup records `ownerContact: 'yes'`.
- **The conflict:** under GDPR a pre-ticked box is not consent (Recital 32; EU Court of Justice, Planet49, C-673/17,
  2019-10-01). A ticked box can still be useful as an easy way to say no, when we rely on "legitimate interest" instead of
  consent. That basis needs the right to object shown clearly and separately (Article 21(4)), and saying no has to work.
- **Doing nothing:** no visible choice for anyone, EU or not.
- This is a product review, not legal advice. A privacy lawyer should confirm the basis chosen.

| Premise | Claim | Receipt | Verdict |
|---|---|---|---|
| P1 | Setup offers no choice; Finish records yes | `OnboardingWizard.tsx:582` | verified |
| P2 | The owner's name and email are sent only when `ownerContact` is `yes` | `officeCount.ts`, `countRecord` (`told`) | verified |
| P3 | The business record is sent whatever `ownerContact` says | `officeCount.ts`, `countRecord` | verified |
| P4 | A business removed by email comes back at the next weekly send | `TELEMETRY.md`, "To be removed" | verified |
| P5 | The app's words also allow listing the business on our site and emailing the owner; the asked sentence names neither | `en.json:737`, `en.json:1454` | verified |
| P6 | A pre-ticked box is not consent | CJEU press release cp190125en, CMS law note (secondary sources; judgment text not read) | verified |

## What already exists (0B)

- `companyProfile.ownerContact` (`yes`, `no`, unset) already stores an answer, travels with the office and is checked before the
  name and email are sent. Extend it or sit beside it; do not build a second system.
- `ContactCard` asks older offices once, with Not now. `answerContact` saves it.
- The tick box look exists in the wizard (`ToggleRow`, 18px, `accentColor: var(--cth-ink)`).

## Dream state (0C)

```
  CURRENT                         THIS PLAN                        12 MONTHS
  told behind an info icon  --->  a visible box in setup     --->  every office can see and change
  no choice, no way out           that really stops the send       its answer; removal stays removed
```

## The plan (after D1 to D10)

**What the owner sees.** In setup, once the typed country is one of the 31, a box appears right under the address, empty, with the
D6 words and an info icon holding the full list. Next works with or without a tick. Any other country: no box, all as today.

**What is stored.** One new field on the company profile, `shareInfo`:

| `shareInfo` | Who | Business record | Owner's name and email |
|---|---|---|---|
| `yes` | set up in the 31, ticked | sent weekly | sent |
| `no` | set up in the 31, not ticked, or unticked later | never sent; one anonymous count a week instead (A7) | never sent |
| unset | every other country, and every office set up before this (D4) | sent weekly, as today | as `ownerContact` says, as today |

**Rules.**

1. Finish writes `yes` or `no` only when the box applies to the final country and the office is not continued from its record. A
   continued office keeps its own answer. Finish spreads the whole profile
   today (`OnboardingWizard.tsx:582`), so it must take an answer left from an earlier country out, not only skip writing one.
   For a new office outside the 31 it also writes `ownerContact: 'yes'`, as today, even after a tick was put on and off.
2. `cleanCompanyProfile` keeps only fields it knows (`companyProfile.ts:124`), so `shareInfo` is added there, as `yes` or `no` only;
   without that every save would erase a no. Ticking and unticking set `shareInfo` and `ownerContact` together through one helper, so the older contact card never asks an
   office that already answered.
3. The sender asks `saidNo(config)` first, which reads `shareInfo` only: an older office that said Not now to the contact card
   (`ownerContact: 'no'`) sends as today; a no goes to the anonymous count (rule 9) and never reaches the named record. `countRecord`
   also returns nothing for a no, as the second lock, in the one place that builds the named record (E1).
4. Settings, Company profile shows the box whenever `shareInfo` is set, whatever the country is now, so a no can always be seen
   and a yes can always be taken back. Unticking works once Settings is saved.
5. In setup, for the 31, the two lines "Shared with the makers of this app." and the Business name info say sharing happens only
   with the tick. Same height as today's line, so nothing jumps while the country is typed.
6. **Error reports and diagnostics are untouched (R1).** `failureReport.ts`, `failureSender.ts` and `doNotTrack.ts` are not edited
   and never read `shareInfo`.
7. The country is matched as typed, ignoring case, accents and spaces, in English and in the country's own language, from the names
   in `privacyRule.ts`. Two letter codes (`DE`, `IT`) count only when the field is left, so typing "Denmark" or "Israel" never
   flashes the box; the country field needs its own "left" event for this. The matching has its own cleanup of
   the typed text (accents, spaces): the one in `privacyRule.ts` does not remove accents and stays as it is. The 15 own names the list
   misses today are added for the box (E7), and a two language name ("Suomi / Finland") is tried part by part (E8). A name the app does not know shows no box (owner: only for these countries).
8. A record with `shareInfo: 'yes'` carries `agreed: 'yes'`, on the office's one PostHog entry and on the weekly event, whose
   arrival date is the proof. Other records do not have the field, and it joins the fingerprint only when present, so no existing
   office sends an extra record after the update.
9. **The anonymous count (A7).** An office with `shareInfo: 'no'` sends, at most once a week, its own event `office_running_anonymous`:

   | Sent | Example | Gives us |
   |---|---|---|
   | `region` | `europe` (never the country) | how many such offices run each week |
   | `week` | `2027-W03` | active this week, and the trend |
   | `since` | `2027-01`, the month it was first counted | installs by month, and how many of each month still run |
   | `first` | `yes` on its first count only; left out for an office that once ticked | new offices |

   No name, place, kind, app version, office id or hash. PostHog needs an id on every event, so each week gets a new random one, kept
   in memory for tries of the same week and never on disk (E2), with `$process_person_profile: false`, `$ip: null` and `$geoip_disable`. Two sends of one office can't be joined, so we can
   see how many are active, never when one office was last active. `since` and the week are kept in `office-count.json`,
   in a shape of their own beside today's (E3). PostHog charts count different ids, not events.
   After an untick the anonymous count starts the next week, without `first`, and `since` is the month it began (D9). It is on from the
   first release with the box (D10). The separate
   event name keeps the "new customer" email from firing. Never sent by offices that ticked or were never asked: those are in the
   named count. The one exception: an office that ticks later is in both counts for that week. A business moved to another
   computer is counted as new there, because this file stays on the old one.
10. (Only for a tick from before 0.7.9, see One tick for everything.) An EU, UK or EEA business goes on our website only after we ask it by email and it agrees. This is a rule for us, not app code.

## Decision ledger

| ID and owner | Contract and evidence | Current | Proposed | Status | Exact approval and scope |
|---|---|---|---|---|---|
| A1a (owner) | Where the box shows. D2 of 2026-12-18: nothing stops the count | nowhere | only when the typed country is in the EU; every other country has no box and works as today | approved | D1 answer, owner 2026-12-26 |
| A1b (owner) | In the EU, how the box starts and what no tick means | no box | starts empty; without a tick the office sends us nothing at all; a tick is consent | approved | D2 answer A, owner 2026-12-26. Replaces "checked by default" of the ask, and D2 of 2026-12-18 for EU offices only |
| A4 (owner) | EU offices already set up, never asked | send every week | unchanged: they keep sending; only offices set up after this get the box | approved | D4 answer C, owner 2026-12-26. Accepted risk: those EU businesses never agreed |
| R1 (owner) | Automatic error reports and diagnostics. They use their own sender and hold no business details | always on; DO_NOT_TRACK stops them | unchanged: the box never affects them, ticked or not. A test proves it | approved | Owner message 2026-12-26: "also ensure this does not stop error reports and diagnostics" |
| A2 (owner) | The words on the box | info icons only | "Share my business details, name and public email with the makers of this app, to understand their user base and for feedback. I can stop anytime in Settings or by emailing hello@dontbemichael.com." An EU business is listed on our site only after we ask it by email | approved | D6 answer A, owner 2026-12-26 |
| A5 (owner) | Which countries see the box | none | the 27 EU countries, the UK, Norway, Iceland and Liechtenstein | approved | D7 answer A, owner 2026-12-26 |
| A6 (owner) | Proof that an owner agreed (GDPR Article 7(1)) | none on our side | the record of an office with `shareInfo: 'yes'` carries `agreed: yes`; nobody else's record has the field | approved | D8 answer A, owner 2026-12-26 |
| A7 (owner) | A count of the offices that did not tick, without knowing which | nothing sent without a tick (D2) | rule 9: one event a week with no id, `europe`, the week, the setup month and first time or not | approved | Owner message 2026-12-26: "if it is possible to still have data to know eu users without identify that will be still useful". Amends D2 for this event only. The month instead of the exact date, and no last active date per office, keep it anonymous |
| A3 (owner) | Taking it back after a tick | email; the business comes back at the next weekly send | EU offices that were asked see the same box in Settings; unticking stops the send at once; email still removes what we hold | approved | D5 answer A, owner 2026-12-26. Reopens "Stop sharing: not now" (2026-12-23) for asked EU offices only |

## Answered: D1 (A1)

Owner, 2026-12-26, own words: "show this tick box only if the typed country is EU for other cases dont even give a
choice." Settles where the box shows. The start state in the EU and what unticking stops stay open (A1b).

### Former currentDecision (A1)

Commitment comparison:

| Commitment | Source | Current | A | B | C | D |
|---|---|---|---|---|---|---|
| Box at start | Ask: ticked | none | ticked | empty | empty in EU, EEA and UK; ticked elsewhere | ticked |
| Unticked sends | D2 2026-12-18 | n/a | nothing | nothing | nothing | business record, no name or email |
| Counts as consent in the EU | goal | no | no; an opt out under legitimate interest | yes | yes in the EU | no |
| Every office counted | D2 2026-12-18 | yes | all but those who untick | only those who tick | mixed | yes |

Question: D1 — A1: How should the box start, and what should unticking it stop? Project: Don't Be Michael. ELI10: EU law says a box that is already ticked does not count as someone agreeing (EU Court of Justice, Planet49, 2019). It can still work as an easy way to say no, if unticking really stops the sending. Today nothing stops the business record. Stakes: a box that looks like consent but is not, or that changes nothing, is worse in the EU than no box. Recommendation: A because it keeps the ticked box you asked for and makes it honest, as a way to say no; have a privacy lawyer confirm. B is the legally safest. Note: options differ in kind, not coverage — no completeness score. Net: most businesses counted (A) against firmest consent (B).
Header: The box
A) Ticked, untick stops all (recommended)
Starts ticked, as you asked; unticking sends us nothing at all. Effort S, risk medium. ✅ Most offices are still counted. ✅ Saying no truly works. ❌ Not consent under EU law: it rests on legitimate interest, which a lawyer should confirm. Replaces your "nothing stops the count" rule for those who untick.
B) Empty, tick to share
Starts empty; nothing is sent unless the owner ticks it. Effort S, risk low. ✅ Real consent under EU law. ✅ One simple rule everywhere. ❌ Many owners will skip it, so you lose much of the count and the contact emails.
C) Empty only in Europe
Empty when the country is in the EU, EEA or UK, ticked elsewhere; unticked sends nothing. Effort M, risk medium. ✅ Real consent where the law asks for it. ✅ Keeps the count elsewhere. ❌ Country is typed by hand, so spellings must be matched, and two behaviors must be kept up.
D) Ticked, untick hides person
Starts ticked; unticking stops the owner's name and email, but the business is still counted. Effort S, risk high. ✅ Keeps every office counted. ✅ Smallest change. ❌ A one person business is often its owner's own name, so saying no would not fully work in the EU.

## Answered: D2 (A1b) = A, starts empty

### Former currentDecision (A1b)

| Commitment | Source | Current | A | B | C |
|---|---|---|---|---|---|
| Shows only for EU countries | D1 | n/a | same | same | same |
| Box at start | Ask: ticked | none | empty | ticked | ticked |
| Unticked sends | open | n/a | nothing | nothing | business record, no name or email |
| Counts as consent | goal | no | yes | no, an opt out | no |

Question: D2 — A1b: For EU businesses, how should the box start, and what happens when it is not ticked? Project: Don't Be Michael. ELI10: the box now shows only to EU owners, so it exists purely to follow EU law, and that law does not accept a box that is already ticked as someone's agreement. Starting it empty now costs you only the EU owners who skip it; every other country is counted as before. Stakes: with a ticked box, an EU complaint could find no valid agreement. Recommendation: A because it is the only option that is real consent, and the cost is now limited to the EU. B can be defended as an easy way to say no, but needs a lawyer to back it. Note: options differ in kind, not coverage — no completeness score. Net: firm compliance (A) against more EU businesses counted (B).
Header: EU box
A) Empty, tick to share (recommended)
Starts empty; an EU office sends us nothing unless its owner ticks it. Effort S, risk low. ✅ Real consent under EU law. ✅ Costs only EU owners who skip it. ❌ Changes your "checked by default" for the EU, and some EU offices will not be counted.
B) Ticked, untick stops all
Starts ticked, as you asked; unticking sends us nothing. Effort S, risk medium. ✅ Counts most EU offices. ✅ Saying no truly works. ❌ Not consent: it rests on legitimate interest, which a privacy lawyer should confirm.
C) Ticked, untick hides person
Starts ticked; unticking stops only the owner's name and email, the business is still counted. Effort S, risk high. ✅ Every EU office is counted. ✅ Smallest change. ❌ Weakest in the EU: a one person business is often its owner's own name, so no is not fully no.

## Mode

HOLD SCOPE (D3, owner 2026-12-26). About 14 files (estimate): over 8, but most are words, docs and tests; no new class or
service. The smallest change that makes the tick true: one stored answer, one check in the record the sender builds.

## Answered: D4 (A4) = C, leave them as they are

### Former currentDecision (A4)

| Commitment | Source | Current | A | B | C |
|---|---|---|---|---|---|
| EU offices already set up | not in the ask | sent every week, never asked | stop until the owner ticks | stop until the owner ticks | keep sending |
| Owner is asked | rule 2026-12-23: older offices asked once | no | one card on Needs you | no | no |
| Already sent records | D8 2026-12-18 | kept until asked | kept until asked | kept until asked | kept until asked |

Question: D4 — A4: What about EU offices that are already set up? Project: Don't Be Michael. ELI10: the box in setup reaches only new offices. EU businesses already running the app keep sending their details every week without ever having been asked. Stakes: leaving them as they are leaves the EU problem in place for every business you have today. Recommendation: A because it applies the same rule to old and new offices and reuses the contact card you already have on Needs you. Note: options differ in kind, not coverage — no completeness score. Net: one card for a few owners (A) against losing them quietly (B) or staying exposed (C).
Header: Old offices
A) Stop, then ask once (recommended)
After the update an EU office stops sending; one card on Needs you asks, with the same words and Not now. Effort S, risk low. ✅ Old and new offices follow one rule. ✅ Some will say yes and stay counted. ❌ One more card for those owners.
B) Stop, do not ask
EU offices stop sending; the owner can still tick the box if they find it in Settings. Effort S, risk low. ✅ Nobody is bothered. ✅ Legally clean. ❌ You lose nearly all current EU businesses from the count.
C) Leave them as they are
Only new EU offices get the box; the rest keep sending. Effort S, risk high. ✅ No change for anyone. ✅ Count stays whole. ❌ Those businesses never agreed, which is the problem this work is meant to fix.

## Answered: D5 (A3) = A, same box in Settings

### Former currentDecision (A3)

| Commitment | Source | Current | A | B | C |
|---|---|---|---|---|---|
| Way to stop after ticking | Ask: email us; "Stop sharing" link declined 2026-12-23 | email only | same box in Settings, and email | email only | email only |
| Stays stopped | Ask: "remove this anytime" | no, back within a week | yes, once unticked | no | yes, for that business, by a block we add in PostHog |
| Who sees it | D1 | n/a | EU offices asked in setup | nobody | nobody |

Question: D5 — A3: After an EU owner ticks the box, how can they take it back? Project: Don't Be Michael. ELI10: your sentence promises removal anytime by email. Today, when we delete a business on request, the app sends it again within a week, so the promise would be false. EU law also says stopping must be as easy as agreeing, and a tick is easier than an email. You said not now to a stop link in Settings on 2026-12-23; I raise it again only for EU offices because of this law. Stakes: a promise the app breaks by itself every week. Recommendation: A because it is the one option where the app itself keeps the promise, and it reuses the same box. Note: options differ in kind, not coverage — no completeness score. Net: a small box in Settings (A) against manual work or a broken promise.
Header: Taking it back
A) Same box in Settings (recommended)
EU offices that were asked see the same box in Settings; unticking stops the sending at once, email still removes what we hold. Effort S, risk low. ✅ Removal stays removed. ✅ As easy to stop as to agree. ❌ One more line in Settings for those offices.
B) Email only
Keep only the email; a removed business comes back at its next weekly send. Effort S, risk high. ✅ Nothing more to build. ✅ Settings stays short. ❌ Makes "remove this anytime" untrue and is weak under EU law.
C) Email, blocked by us
Keep only the email; you delete the business and block it in PostHog by hand. Effort S, risk medium. ✅ No change in the app. ✅ Removal stays removed. ❌ Hand work for every request, not checked yet that PostHog can block one business, and an email is still harder than a tick.

## Answered: D6 (A2) = A, clear yes, no site listing

### Former currentDecision (A2)

| Commitment | Source | Current | A | B | C |
|---|---|---|---|---|---|
| Says what a tick agrees to | consent, D2 | n/a | yes | yes | no |
| Why, in the owner's words | Ask | n/a | yes | yes | yes |
| How to stop | Ask; D5 | n/a | Settings or email | Settings or email | email |
| EU business listed on our site | info icon text, today | allowed | only after we ask it by email | allowed by the tick | not said |
| Full list of what is sent | info icon | yes | info icon | info icon | info icon |

Question: D6 — A2: What should the box say? Project: Don't Be Michael. ELI10: your sentence explains why we get the information, but it never asks the owner to agree, so a tick beside it does not clearly mean yes. The app also says elsewhere that we may list the business with its logo on our site, which your sentence does not mention, and EU law wants each use named. Stakes: a tick covers only what the words say. Recommendation: A because it keeps your reason and your email, makes the tick a clear yes, and leaves the site listing for a separate ask. Note: options differ in kind, not coverage — no completeness score. Net: a short clear box (A) against more uses in one tick (B).
Header: The words
A) Clear yes, no site listing (recommended)
"Share my business details, name and public email with the makers of this app, to understand their user base and for feedback. I can stop anytime in Settings or by emailing hello@dontbemichael.com." Effort S, risk low. ✅ A tick clearly means yes. ✅ Short. ❌ You must email an EU business before showing it on your site.
B) Clear yes, with site listing
The same, plus "They may also list my business and logo on their site." Effort S, risk medium. ✅ One tick covers everything. ✅ No later email. ❌ Fewer will tick, and EU law prefers a separate yes for each use.
C) Your sentence as written
"We get this info to understand our user base and for feedback. You can email at hello@dontbemichael.com to remove this anytime." Effort S, risk medium. ✅ Your exact words. ✅ Shortest. ❌ Reads as a notice, so a tick may not count as agreeing; it also leaves out Settings.

## Answered: D7 (A5) = A, EU plus those four

### Former currentDecision (A5)

| Commitment | Source | Current | A | B |
|---|---|---|---|---|
| 27 EU countries | D1 | no box | box | box |
| Norway, Iceland, Liechtenstein | same law (EEA) | no box | box | no box |
| United Kingdom | same rule in UK law | no box | box | no box |
| All others | D1 | no box | no box | no box |

Question: D7 — A5: Should the UK, Norway, Iceland and Liechtenstein see the box too? Project: Don't Be Michael. ELI10: you said EU. These four are not in the EU, but the same privacy law applies there: three through the European Economic Area, and the UK kept its own copy. Stakes: without the box, their businesses are in the same position EU ones are in today. Recommendation: A because it is the same law and only four more names in a list. Note: options differ in kind, not coverage — no completeness score. Net: the same protection for the same law (A) against counting every UK business (B).
Header: Countries
A) EU plus those four (recommended)
The box shows for the EU, the UK, Norway, Iceland and Liechtenstein. Effort S, risk low. ✅ Covers everywhere this law applies. ✅ The app already knows these names. ❌ UK owners who skip the box are not counted.
B) EU only
The box shows for the 27 EU countries only. Effort S, risk medium. ✅ Exactly what you said. ✅ Every UK business is still counted. ❌ The same law is not followed for those four.

## Temporal interrogation (0I)

- **Hour 1:** unset is not no. Offices set up before this must keep sending (D4).
- **Hours 2 to 3:** the country sits last on the Business step, the owner's name near the top: the line by the name must already
  be true before the country is typed. Until then it reads as today; it changes when the box appears, on the same screen.
- **Hours 4 to 5:** Privacy for Research uses the same country names (`STRICT`). One base list of the 31; `STRICT` stays
  that list plus Switzerland and Brazil, with exactly the names it has today. Added spellings are for the box only, so no team
  member's privacy rule changes.
- **Hour 6 and later:** the existing tests pin exact words in setup, `TELEMETRY.md` and README; they change in the same commit.

Effort: about a day for a person, about 45 minutes for Claude Code.

## Review sections

### Section 1: Architecture

Current scope: HOLD SCOPE (D3). Accepted: A1a (D1), A1b (D2), A2 (D6), A3 (D5), A4 (D4, leave as is), A5 (D7), A6 (D8), A7 (owner message), R1 (owner message).
Deferred: none. Rejected: asking existing offices (D4).

```
  OnboardingWizard ──┐
   (box, 31 countries)│ shareAnswer(ticked)     config.json
  CompanyProfile ────┼────────────────────▶ companyProfile.shareInfo ──▶ office.json (travels)
   Settings (box)    ─┘                              │
                                                     ▼
                                   countRecord ── 'no' ──▶ no record; anonymous count, no id
                                                     │ yes or unset
                                                     ▼
                                              PostHog, weekly

  crash, stuck member ──▶ failureReport ──▶ failureSender ──▶ private reports repo   (no link to the box)
```

- One field, one gate with a second lock behind it, one new small file (`shareInfo.ts`), one new event to the same address. **OK**
- Agents cannot write it: `foundations.setProfile` takes `ProfileFacts` only. **OK**
- Rollback: an older version does not know the field and would send a no's business record again. Fix forward instead of going
  back; say so in the release notes for us. **WARNING**, accepted: the app updates forward only.
- Scale and single points of failure: no change.

### Section 2: Error and rescue map

| Codepath | What can go wrong | Class | Rescued | Owner sees |
|---|---|---|---|---|
| Finish saves the answer | disk or IPC error | Error from `updateConfig` or `addBusiness` | yes, existing catch | "could not save setup"; nothing sent, no office yet |
| Settings saves an untick | disk or IPC error | Error from `updateConfig` | yes, existing Settings save error | the save failed; the old answer stands |
| Stored value is damaged | not `yes` or `no` | none, `cleanCompanyProfile` drops it | read as unset | sends as an older office does |
| Country not recognized | typo or rare spelling | none | by rule 7 | no box |

0 gaps. A damaged value counts as unset; only a hand edited file can cause it.

### Section 3: Security and privacy

| Threat | Likelihood | Impact | Handled |
|---|---|---|---|
| A no is ignored by some other sender | Low | High | One sender exists (`officeCount.ts`); the gate is in the record it builds; test |
| A typo in the country sends without asking | Medium | Medium | Common names, own language names, full official names and a country written with its region or code ("England, UK", "Germany (EU)", 0.7.5 ship review) matched; the rest is by the owner's rule (D1) |
| EU offices set up before this never agreed | Certain | Medium | Accepted by the owner (D4) |
| We cannot show who agreed | Medium | Medium | `agreed: yes` on the record (A6, D8) |
| An office that unticks is recognised by timing | Medium while few EU offices run | Medium | Accepted by the owner (D9); not marked as new |
| The anonymous count is traced to one office | Low | Medium | no id, no country, a month and not a day, IP dropped; in the first weeks very few offices share a month |
| EU device rules (ePrivacy Article 5(3)) ask for a yes for reading data from a computer, "regardless of whether or not it is personal data" (EDPB Guidelines 2/2023, point 10; local processing, 3.2) | High on a strict reading | Low to medium: nobody is identified | On from the first release (D10), accepted by the owner; the lawyer (T6) is asked first about it. The UK has an exception for statistics, with notice and an easy way to object; the owner is told in the info icon. If the lawyer says no, rule 9 alone goes in the next release |
| The data goes to PostHog in the US | Certain | Low to medium | Said in the info icon and privacy page; a lawyer should confirm the transfer terms |

### Section 4: Data flow and edge cases

```
  typed country ─▶ match ─▶ box shown? ─▶ tick ─▶ Finish ─▶ profile ─▶ countRecord ─▶ send
     empty: no box; Next already refuses an empty country
     two letters while typing: wait for leaving the field
     unknown: no box
```

| Interaction | Edge case | Handled | How |
|---|---|---|---|
| Tick, then change Germany to USA | stale yes | yes | rule 1 writes nothing |
| Tick, go to Details and Back | tick lost | yes | held with the profile |
| Add a business, leave half way, return | tick lost | yes | the draft saves the profile, once a name or type is there, as today; with neither, nothing at all is kept |
| A half set up business from before the update, reopened past this step | never saw the box | yes | Finish finds no tick, so it saves a no; nothing is sent |
| Address suggestion fills the country | field never focused | yes | matched on any change while not focused |
| Untick while a send is out | one last send | yes | that send began before the save; the check that follows sends nothing |
| No, then a tick in the same week | in both counts that week | accepted | the named record is due at once; from the next week only the named one |
| Untick, then tick in the same week | no send until next week | yes | the weekly rule, unchanged |
| Asked office moves to another country | box gone, no way back | yes | rule 4 shows it whenever set |
| Two businesses, one EU | answers mix | yes | the answer is in each office's own profile |

Both orders of save and send: a check reads settings fresh each time and runs again after a save, so no send can start after a no is
saved.

### Section 5: Code quality

- The box is one small component used by setup and Settings, beside `ToggleRow`'s look, not a third style.
- A no is checked before the record is built (E1), so `no-name` keeps its name. The country names move to `src/shared/shareInfo.ts`,
  and `STRICT` builds on them (E5). No over engineering found.

### Section 6: Tests

| Behavior | Test (unit unless said) | Rejects | `no_claim` |
|---|---|---|---|
| `no` never sends the business, name or email | `office-count.test.cjs`, sender with a fake network | any `office_running` event | real PostHog |
| The anonymous count holds exactly the rule 9 fields; two weeks have different ids; none is the office's hash | same | any extra field, a repeated id | that PostHog drops the IP |
| At most one a week; none in the week of an untick and no `first` after it (G5); `first` only once; a lost answer or a failed save tries again with the same id (G3, G4) | same, fake clock | double counts, a send beside the named record | real weeks |
| Offices with `yes` or unset never send it | same | an office counted twice | none beyond protects |
| `yes` and unset send as today | same | an older office going silent | real PostHog |
| **Error reports are sent with `yes`, `no` and unset (R1)** | same file as the DO_NOT_TRACK test: a report is filed with a no saved, and neither failure file mentions `shareInfo` | the box gating reports | real GitHub |
| Untick saved during a held send: nothing after it | same, held network | a send after a no | none beyond protects |
| 31 countries in English, own language (the 15 added names too), two names in one, codes; not USA, Canada, Australia, Switzerland, Brazil | `owner-contact.test.cjs` | a missing or extra country | every spelling |
| `Denmark`, `Israel` typed letter by letter never flash the box | same | early two letter match | layout |
| `agreed` is on a ticked office's record only; an unset office keeps its old fingerprint | `office-count.test.cjs` | proof missing, or every office resending | real PostHog |
| Box starts empty; words exact, no dashes | server render of the fields | a ticked start | how it looks |
| Finish: ticked, unticked, other country, continued office | `finishAnswer`, the helper Finish calls | yes by default | a real Finish click |
| Settings shows it only when set; untick sets both fields | server render | a one sided change | none beyond protects |
| Privacy for Research unchanged | existing `privacy-rule.test.cjs` | a changed list | none beyond protects |

Friday night test: a no saved, a week of checks, one anonymous count and nothing else, and one error report filed. Look once in the real app (dev build,
Germany, then USA) at the smallest window. Run on Node 20 as CI does. No prompt or model change, so no evals.

### Section 7: Performance

One lookup in a small set per keystroke in one field. No issues found.

### Section 8: Observability

No log line for a no: the owner's choice is visible in Settings. Expect EU and UK businesses new after the release to fall in the
PostHog list; that drop is the feature working, not a fault. No new alert.

### Section 9: Deployment

1. Website privacy words live first (`docs/website-changes.md` rows). 2. App release. 3. In a release build set up as Germany without a
tick: no `office_running` event arrives for it, and one `office_running_anonymous` with no person does. Add a PostHog chart:
different ids by week and by `since`, and new offices by `first`. No migration. Rollback: fix forward (Section 1).

### Section 10: Long term

Reversibility 4/5. One debt item: EU offices from before this stay never asked (D4). In a year `shareInfo` still explains itself:
yes, no, or never asked.

### Section 11: Design

```
  Business step:  name ─ type ─ owner, website ─ address ─ country
                                                             │ one of the 31
                                                             ▼
                              [ ] Share my business details, name and public email ... (i)
                                                             │
                                                            Next (works either way)
```

- Order: the box follows the field that causes it, before Next. No error, no "required" mark, no second push to tick it.
- States: hidden, empty, ticked. The whole line is the label, 18 px box, keyboard Space, focus ring as the other ticks.
- The visible sentence is long for the short text rule; it stays, because a yes only covers what is read.
- Info icon text: "We get your business name, website, city, state, country, kind of business, industry, what you do if you typed it,
  your name and public email, once a week. We keep it in our PostHog account in the US and never sell it. We show your business on our
  site only if you say yes when we ask. Without a tick we only count that one more office in Europe is
  running and the month it was set up, never which one. Error reports are separate and hold none of this."

## Outside voice (DeepSeek V4 Pro through Codex, 2026-12-26)

8 findings; each was checked against the code. No path was found where the box affects error reports.

| # | Finding | Severity given | Disposition |
|---|---|---|---|
| 1 | An answer given for Germany survives a change to USA, because Finish spreads the profile | Critical | Right about the code; rule 1 already asked for it. Now says to take it out. Test in Section 6 |
| 2 | `cleanCompanyProfile` drops unknown fields | High | Right; rule 2 now says so |
| 3 | A draft with no name and no type is not saved | High | Not a gap: today nothing on that page is kept then, and no tick means nothing is sent. Table reworded |
| 4 | Building the list from `STRICT` could drop Switzerland and Brazil | High | Right to warn; 0I now fixes the direction of the sharing, with a test |
| 5 | The older contact card still asks EU offices that never answered it | Medium | Kept: that card is today's behavior and D4 leaves those offices as they are. It asks only about the name and email |
| 6 | The existing text cleanup keeps accents | Medium | Right; rule 7 now says the box has its own |
| 7 | The country field has no "left" event | Medium | Right; rule 7 now says it is needed |
| 8 | A damaged value such as `No` still sends | Low | The proposed fix gives the same result (unset sends). Only a hand edited file can hold it; Section 2 already says so |

Cross model: both reviews agree on one gate in `countRecord` and that error reports are separate. No open disagreement.

Approval readiness: PASS. Rows checked: A1a (D1 owner's own words), A1b (D2 = A), A2 (D6 = A), A3 (D5 = A), A4 (D4 = C), A5 (D7 = A),
A6 (D8 = A), A7 and R1 (owner messages 2026-12-26). A7 came after the outside review, which has not seen it. The outside findings changed wording only, no accepted behavior.

## Review outputs

REALITY: premise-table pass 6 premises, unverified=0 `src/renderer/src/components/OnboardingWizard.tsx:582`
REALITY: already-done pass nothing on origin/main adds a choice for this send `src/shared/officeCount.ts:132`
REALITY: surface-check pass no command, flag or route is named; the fields and helpers exist `src/shared/companyProfile.ts:43`
REALITY: binding-decisions finding, resolved: D2 of 2026-12-18 (nothing stops the count) is replaced for asked offices in the 31 countries only `docs/designs/which-businesses-run-the-office.md:10`
REALITY: numbers pass 27 + 4 = 31 countries [measured: D7 list]; file count and effort [estimated] `src/shared/privacyRule.ts:114`
REALITY: deferred-asks pass no linked issue `docs/designs/eu-share-checkbox.md:5`
REALITY: pr-count pass one change on the running branch `docs/designs/eu-share-checkbox.md:1`

### NOT in scope

- Asking EU offices already set up: rejected by the owner (D4).
- A choice in any other country: rejected by the owner (D1).
- Site listing inside the box: rejected (D6); we ask by email.
- Warning about a country the app does not recognize: not asked for; no box shows (D1).
- Deferred: none.

### What already exists

`ownerContact`, `cleanCompanyProfile`, `countRecord`, the country names in `privacyRule.ts`, the wizard's tick style, `InfoTip`, the
Settings save and `office.json` are all reused. Nothing is rebuilt.

### Dream state delta

New offices in the 31 countries choose, can change it, and a no stays a no. Still short of the ideal: offices from before this.

### Failure modes

| Codepath | Failure | Rescued | Test | Owner sees | Logged |
|---|---|---|---|---|---|
| Finish | save fails | yes | existing | an error, setup stays open | yes |
| Settings | save fails | yes | existing | an error, old answer stands | yes |
| `countRecord` | a no is lost or ignored | n/a | yes, new | the box in Settings shows the real answer | no |
| Country match | typo | by rule 7 | yes, new | no box | no |

0 critical gaps.

### Behavior changes

Agents: none. Research's privacy rule, Michael and every member work as before.
The app: in 31 countries a new office sends nothing about the business until its owner ticks; until then it is only counted, without saying which it is. Error reports: no change.

### Stale diagrams

`src/shared/officeCount.ts` (header) and `src/main/officeCount.ts` (header: "Nothing stops it otherwise: no switch") become untrue; both
change in T2.

## Engineering review (2026-12-26)

Target: this plan. Eight or more files, no new service. The file arrangement is not asked (owner's standing rule: take the recommended
one): one new small file, `src/shared/shareInfo.ts`, holds the 31 names, the match and the answer helpers. Scope accepted as is.

### Findings

Architecture:

- E1 [CRITICAL] (confidence: 9/10) `src/main/officeCount.ts:67` `const record = countRecord(deps.readConfig()); if (!record) return 'no-name';`
  A null record can no longer say why. Rule 3 (null for a no) and rule 9 (a no sends the anonymous count) need the no checked first, or
  an office with no name and one that said no look the same. **Fix:** the sender asks `saidNo(config)` first and goes to the anonymous
  path; `countRecord` still returns null for a no as the second lock. `no-name` keeps its name, so less changes.
- E2 [CRITICAL] (confidence: 9/10) `src/main/officeCount.ts:97` `note('state not saved');` and `:85` (a timeout counts as failed)
  The named count survives a repeat because the id is always the same. The anonymous one makes a new id each time, so a lost answer or a
  full disk would add one more office every 6 hours. **Fix:** the random id is kept in memory for its week and reused on every try;
  nothing is kept on disk. PostHog counts unique ids per week, not events. A restart right after a lost answer can still count one twice.
- E3 [INFORMATIONAL] (confidence: 9/10) `src/shared/officeCount.ts:178` `const { fingerprint, week } = v`
  The state file has one shape, and each save replaces it whole. **Fix:** two shapes, `{ fingerprint, week }` (named, unchanged) and
  `{ since, week }` (anonymous). Each parser reads only its own, so a file from today still works.
- E4 [CRITICAL] (confidence: 8/10) plan rule 9, "After an untick the anonymous count starts the next week"
  An office that unticks would go quiet in the named list and appear in the anonymous count as a new one the week after. With few EU
  offices that points at who it is, and it counts as an install that is not one. **Owner decision D9.**
- E5 [INFORMATIONAL] (confidence: 9/10) `src/shared/privacyRule.ts:21` `import { cleanCompanyProfile, type CompanyProfile } from './companyProfile';`
  The profile file can't import the country list back without a loop. **Fix:** `shareInfo.ts` imports types only; `privacyRule.ts` takes
  the names from it.
- E6 [CRITICAL] (confidence: 8/10) plan T6, no order given between the lawyer's answer and the release. **Owner decision D10.**

Code quality:

- E7 [INFORMATIONAL] (confidence: 9/10) `src/shared/privacyRule.ts:114` `const STRICT = new Set([`
  Measured against each country's own languages: 15 names are missing, so an owner who types one is counted without being asked: Belgien,
  България, Κύπρος, Kıbrıs, Česko, Ελλάδα, Latvija, Lietuva, Lëtzebuerg, Luxemburg, Slovensko, Espanya, Ísland, Noreg, Y Deyrnas Unedig.
  **Fix:** add them, plus Ελλάς, Cymru and Alba, for the box only.
- E8 [INFORMATIONAL] (confidence: 8/10) `src/shared/photon.ts:103` `country: str(p.country)`
  OpenStreetMap writes some countries in two languages ("Suomi / Finland", "Κύπρος - Kıbrıs"). The app asks in English today, so this shows
  only if that changes or a name is pasted. **Fix:** the match also tries each part around ` / ` and ` - `.
- E9 [INFORMATIONAL] (confidence: 9/10) `src/renderer/src/components/OnboardingWizard.tsx:582`
  What Finish saves is worked out inside the click, where no test reaches. **Fix:** `finishAnswer(profile, resuming)` in `shareInfo.ts`
  returns the profile to save; Finish only calls it. The source check in `test/owner-contact.test.cjs` changes to the new call.

Tests: gaps G1 to G5 in the diagram, G6 to G8 from the outside review. Performance: no issues found (one small set lookup per key press in one field; one small request a
week).

### Test diagram

```
CODE PATHS                                              USER FLOWS
[+] shareInfo.ts                                        [+] Setup
  asksToShare(country, typing)                            |- [planned] Germany: box, empty, Next works
   |- [planned] 31, English, own name, code               |- [planned] USA: no box
   |- [G1] the 15 added names; two names in one           |- [planned] tick, change to USA: no answer saved
   |- [planned] codes wait while typing                   |- [planned] continued office keeps its answer
   `- [planned] empty, unknown, USA, Switzerland: no      `- [G2] an address suggestion fills Germany: box shows
  finishAnswer(profile, resuming)
   `- [planned] yes / no / other country / continued    [+] Settings
[+] officeCount.ts (shared)                               |- [planned] box only when an answer exists
  countRecord: no -> null                [planned]        |- [planned] untick sets both, stops the send
  countEvent: agreed only on yes         [planned]        `- [tested] a failed save says so, old answer stands
  anonymousEvent: exact fields           [planned]
[+] officeCount.ts (main), once()                       [+] Error reports (R1)
   |- saidNo -> anonymous                [planned]        `- [planned] sent with yes, no and unset
   |- [G3] lost answer, then again: same id
   |- [G4] state not saved: no second office            PRIVACY FOR RESEARCH
   |- [G5] no, then a tick, then a no (D9)                `- [tested] strict countries unchanged
   `- named path for yes and unset       [tested]
```

Legend: [tested] today, [planned] already in Section 6, [G] added by this review. No AI prompt changes, so no evals. No browser test: the
rules are pure and the screen is checked by server render, then by eye in the dev app.

| Gap | Test, in `test/office-count.test.cjs` unless said | Value |
|---|---|---|
| G1 | `owner-contact.test.cjs`: the 15 names and "Suomi / Finland" show the box | protects=owners asked in their own words; fails_when=a name is dropped; why_new=measured gap; seam=none; no_claim=every spelling |
| G2 | `owner-contact.test.cjs`: fields rendered with a filled country and no typing show the box, `DE` too | protects=the address suggestion path; fails_when=the box waits for a key press; why_new=the usual way in; seam=none; no_claim=a real click |
| G3 | a timeout, then 200: both requests carry one id | protects=one office counted once; fails_when=a new id per try; why_new=the named count never had this risk; seam=none; no_claim=PostHog's own counting |
| G4 | a write that throws, then the next check: the same id again | protects=a full disk adds no offices; fails_when=an id made per check; why_new=as G3; seam=none; no_claim=after a restart |
| G5 | tick, untick: nothing that week, then no `first`; no, yes, no: the same, with `since` starting again | protects=an owner who takes a yes back; fails_when=the count still points at them; why_new=E4; seam=none; no_claim=none beyond protects |
| G6 | an unset office with `ownerContact: 'no'` still sends its business record, no name or email, and never the anonymous event | protects=older offices (D4); fails_when=the wrong field is read; why_new=outside finding 4; seam=none; no_claim=real PostHog |
| G7 | `privacy-rule.test.cjs`: every spelling in today's `STRICT`, written out, still keeps customers' names in. Written before the list moves | protects=Research privacy; fails_when=England, Wales or any other name is lost in the move; why_new=today's test tries 8 names; seam=none; no_claim=none beyond protects |
| G8 | today's fingerprint of a fixed record (Pho Saigon Kitchen, Austin, TX, restaurant: `1558a16e50b6d446`, measured) stays the same | protects=no office resends after the update; fails_when=`agreed` is always in the fingerprint; why_new=comparing new code with itself proves nothing; seam=none; no_claim=real PostHog |

### Decisions of this review

| ID | Contract and evidence | Current | Proposed | Status | Exact approval |
|---|---|---|---|---|---|
| E1, E2, E3, E5, E7, E8, E9, G1 to G8 | How the approved behavior is built and proven | as written before | the fixes above | approved | Owner's standing rule 2026-10-27: small mechanics in a plan review take the recommendation. No approved behavior changes |
| E4 | An office that ticked and later unticks | counted anonymously from the next week, as a new office | counted anonymously from the next week, without `first`; `since` is the month that count began | approved | D9 answer B, owner 2026-12-26. Accepted risk: with few EU offices the timing can show who it is |
| E6 | Whether the anonymous count is on before the lawyer answers | not said | on in the first release with the box; removed in the next one if the lawyer says no | approved | D10 answer B, owner 2026-12-26. Accepted risk: if the answer is no, data was already sent for owners who did not agree |

### Answered: D9 (E4) = B, keep counting them

Header: After untick

Question: D9 (E4): What should happen when an EU owner ticks the box, then unticks it later in Settings? Project: Don't Be Michael. ELI10: their named record stops at once either way. The plan then started counting them anonymously the next week. With only a few EU offices, one name going quiet and one anonymous office appearing a week later shows who it is, so it would not really be anonymous. It would also look like a new install. Stakes: someone who took back their yes could still be recognised. Recommendation: Send nothing more, because it is the only option where taking back a yes truly ends the sending, and you lose very little: you still see in PostHog that the business stopped. Note: options differ in kind, not coverage, so no completeness score. Net: a clean stop (A) against a slightly fuller count (B).

A) Send nothing more (recommended). After an untick the app sends nothing at all about that office, not even the anonymous count. Effort S, risk low, nothing to maintain. ✅ A stop is a full stop. ✅ Installs are never counted twice. ❌ Weekly totals leave out the few who change their mind.
B) Keep counting them. The anonymous count starts the next week, without calling it a new office. Effort S, risk medium. ✅ Weekly totals include everyone. ✅ Not counted as a new install. ❌ With few EU offices, the timing can still show who it is.

| Choice | Current | A | B |
|---|---|---|---|
| E4 after an untick | anonymous from the next week, marked new | nothing at all | anonymous from the next week, not marked new |
| E6 before the lawyer answers | not said, pending | pending | pending |

### Answered: D10 (E6) = B, send from the start

Header: Lawyer first

Question: D10 (E6): Should the anonymous count wait until your privacy lawyer has answered? Project: Don't Be Michael. ELI10: the EU rule on reading data from someone's computer covers anonymous data too, so read strictly, even this count needs a yes. It would be sent only by owners who did not tick the box. The UK allows it for statistics, but only with an easy way to object, which we do not have. Stakes: this whole change is for EU law, and this one part may go against it. Recommendation: Wait for the answer, because the only cost is a later start: the box ships now, and the count is built and switched on in the next release after a yes. Note: options differ in kind, not coverage, so no completeness score. Net: no legal doubt (A) against numbers from day one (B).

A) Wait for the answer (recommended). The count is built and tested but switched off; one line turns it on in a later release. Effort S, risk low. ✅ Nothing doubtful is sent. ✅ The box is not held up. ❌ No numbers for EU offices that say no until then, and offices that come and go before it are never counted.
B) Send from the start. The count is on in the first release with the box; if the lawyer says no, the next release removes it. Effort S, risk medium. ✅ EU numbers from day one. ✅ No later release needed. ❌ If the answer is no, data was already sent for owners who did not agree.

| Choice | Current | A | B |
|---|---|---|---|
| E6 before the lawyer answers | not said | off, on after a yes | on |
| E4 after an untick | keep counting, not marked new (D9) | same | same |

### Outside voice, second pass (DeepSeek V4 Pro through Codex, 2026-12-26)

8 findings, each checked against the code. No path was found where a no sends the named record or where error reports are affected.

| # | Finding | Severity given | Disposition |
|---|---|---|---|
| 1 | A half finished setup from before the update is saved as a no | High | Kept: it is not an office yet, so D4 does not cover it. A no is the safe side, and Settings can change it |
| 2 | No, then a tick in the same week, links the two sends | High | Kept: that owner has just agreed to share who they are, and no earlier week can be joined to it |
| 3 | No, yes, no starts `since` again | High | Kept: `since` is the month the count began (D9), never sold as the setup month there. G5 now covers it |
| 4 | The gate must read `shareInfo`, never `ownerContact` | High | Right; rule 3 now says so, test G6 |
| 5 | Tick on and off, then USA, could leave `ownerContact: 'no'` | Medium | Right; rule 1 now says so, in the Finish test |
| 6 | Moving the country list could lose England or Wales unseen | Medium | Right; test G7, written first |
| 7 | The fingerprint test could compare the new code with itself | Medium | Right; test G8 with today's measured value |
| 8 | `publicProfile` would carry `shareInfo` along | Low | Not a gap: it carries `ownerContact` the same way today, and only named fields are read (`publicTerms.ts:67`) |

Approval readiness: PASS. Rows checked: E4 (D9 = B), E6 (D10 = B); E1, E2, E3, E5, E7, E8, E9, G1 to G8 (owner's standing rule for small
mechanics, 2026-10-27; no approved behavior changes).

### Reality rows, engineering

REALITY: premise-table pass 9 code claims, each with its line in Findings, unverified=0 `src/main/officeCount.ts:67`
REALITY: already-done pass origin/main has no commit after 0.7.4 on these files `src/shared/officeCount.ts:127`
REALITY: surface-check pass no command or flag named; `$process_person_profile` is in PostHog's capture docs `src/shared/officeCount.ts:192`
REALITY: binding-decisions pass D1 to D8 kept; D9 and D10 added `docs/designs/eu-share-checkbox.md:96`
REALITY: numbers pass 31 countries and 15 missing names [measured: script over `STRICT`]; effort [estimated] `src/shared/privacyRule.ts:114`
REALITY: deferred-asks pass no linked issue; the exact install day and last active date per office are left out because they need an id (A7) `docs/designs/eu-share-checkbox.md:5`
REALITY: pr-count pass one change on the running branch `docs/designs/eu-share-checkbox.md:1`

### Failure modes, new paths

| Codepath | Failure | Test | Handled | Seen by |
|---|---|---|---|---|
| Anonymous send | no network or an error | yes, fake network | tries again at the next check, same id | the office log |
| Anonymous send | the answer is lost, then a restart | no | one office counted twice that week | nobody; accepted, a count only |
| State file | damaged | yes, existing kind | read as none: counted as new once more | nobody; accepted |
| `saidNo` | reads the wrong field | G6 | n/a | the test |

0 critical gaps.

NOT in scope, added: an exact install day or a last active date per office (needs an id); an easy way to object to the anonymous count
(for T6 to decide). TODOS.md: none. Parallel work: sequential, T1 then T2 and T3, then T4 and T5; one shared module.

### Completion summary, engineering

- Scope Challenge: scope accepted as is
- Reality rows: 7/7, 0 unverified premises
- Architecture Review: 6 issues found, 6 resolved
- Code Quality Review: 3 issues found, 3 resolved
- Test Review: diagram produced, 8 gaps identified, all added to the plan
- Performance Review: 0 issues found
- Failure modes: 0 critical gaps
- Unresolved decisions: 0
- Outside voice: DeepSeek V4 Pro through Codex, completed, 8 findings, 5 changed the plan
- Parallelization: 1 lane, sequential
- Lake Score: N/A

## Implementation Tasks

- [x] **T1 (P1, human: ~3h / CC: ~10min)** Shared rules: the `shareInfo` field, the 31 country match, the answer helper
  - Surfaced by: A1a, A1b, A5; outside findings 1, 2, 4, 6
  - Also: E5, E7, E8, E9, G1, G7 (write G7 before moving the list)
  - Files: new `src/shared/shareInfo.ts`, `src/shared/companyProfile.ts`, `src/shared/privacyRule.ts`, `test/owner-contact.test.cjs`, `test/privacy-rule.test.cjs`
  - Verify: `node --test test/owner-contact.test.cjs test/privacy-rule.test.cjs`
- [x] **T2 (P1, human: ~4h / CC: ~15min)** The count: a no sends only the anonymous count, a yes carries `agreed`, error reports proven untouched
  - Surfaced by: A1b, A6, A7, R1, E1, E2, E3, D9, D10, G3 to G6, G8
  - Files: `src/shared/officeCount.ts`, `src/main/officeCount.ts`, `test/office-count.test.cjs`
  - Verify: `node --test test/office-count.test.cjs test/failure-sender.test.cjs test/failure-report.test.cjs`
- [x] **T3 (P1, human: ~3h / CC: ~12min)** The box in setup and Settings, and the two lines that must stay true
  - Surfaced by: A2, A3; outside findings 1, 7; Section 11; E9, G2
  - Files: `CompanyProfileFields.tsx`, `OnboardingWizard.tsx`, `CompanyProfileSettings.tsx`, `en.json`
  - Verify: onboarding and owner contact tests; then the dev app as Germany, then USA, at the smallest window
- [x] **T4 (P1, human: ~1h / CC: ~6min)** Words: `TELEMETRY.md`, `README.md`, `docs/FEATURES.md`, `branding/DESIGN.md`, `which-businesses-run-the-office.md`
  - Surfaced by: they say every office is counted and there is no switch
  - Verify: the words test in `test/office-count.test.cjs`; no dashes
- [x] **T5 (P1, human: ~20min / CC: ~3min)** `docs/website-changes.md`: the privacy page says who sees the box, what a yes covers, how to stop, the US storage, the anonymous count, and that EU businesses are listed only after a yes by email
  - Surfaced by: Section 9; live before the release
  - Verify: rows added; the edit itself is a website session
- [x] **T6 (P2, owner)** Dropped. Owner, 2026-12-31: no lawyer, it goes as it is. Was: Soon, since the anonymous count is on from the first release (D10): a privacy lawyer reads the box, the info text and the privacy page
  - Ask first: may offices that did not tick be counted anonymously (rule 9), in the EU and in the UK
  - Surfaced by: 0A, Section 3; also D4, the offices never asked, and the PostHog US transfer
  - Verify: the owner's word

### Completion Summary

| Item | Result |
|---|---|
| Mode | HOLD SCOPE (D3) |
| Decisions | 8 asked (D1 to D8), 0 unresolved, plus R1 |
| Sections 1 to 11 | 1 warning (rollback), 0 gaps, 9 edge cases, all handled |
| Error and rescue map | 4 rows, 0 gaps |
| Failure modes | 4, 0 critical gaps |
| Outside voice | DeepSeek V4 Pro through Codex, completed: 8 findings, 8 resolved |
| Lake Score | N/A (no question was scored for coverage) |
| TODOS.md | nothing added |
| Reversibility | 4/5 |
| Accepted risk | EU offices from before this were never asked (D4) |

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 1 | CLEAR | mode: HOLD_SCOPE, 0 critical gaps |
| Outside Review | Codex, DeepSeek V4 Pro | Independent 2nd opinion | 2 | completed | 16 findings; 16 resolved; 0 unresolved |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 1 | ISSUES OPEN | 17 issues, 0 critical gaps; all 17 resolved in the plan |
| Design Review | `/plan-design-review` | UI/UX gaps | 0 | not run | none |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | not run | none |

- **OUTSIDE COVERAGE:** Codex with DeepSeek V4 Pro, plan review, completed twice (8 findings each); the second pass covered the anonymous count.
- **CROSS-MODEL:** Claude and DeepSeek agree that a no never reaches the named record and that error reports are separate; no open disagreement.
- **VERDICT:** CEO + ENG CLEARED, ready to implement. "Issues open" means the review found work and put it in the plan, not that any is left undecided.

NO UNRESOLVED DECISIONS

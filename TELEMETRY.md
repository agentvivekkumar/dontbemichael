# Telemetry

**Don't Be Michael is 100% free.** To justify the investment we need to see interest and impact, so
the app tells us which businesses run the office: your business name, website, city, state, country,
kind of business, industry and what you do if you typed it, and once a week that your office is
running (below). We keep it in our PostHog account and never sell it. We may list your business by
name, place, website and logo on dontbemichael.com. The owner's name and public email come with it, so
we can contact you about the app; an office set up before we said so sends them only if its owner agrees. Beyond that
the app does not report how you use it: no launch counts, no feature counts, no message counts, and
no install id.

The app does keep its own record of each team member's token use, cost and tool
calls, read from the engine's OpenTelemetry output over a local connection
(`src/main/telemetry.ts`). That record feeds the cost figures, the circuit
breaker and Pulse. It stays on your computer and is never sent anywhere.

What the app does send is listed below: which businesses run the office, automatic failure
reports, and a case study only when you choose to send one.

## Which businesses run the office

Official builds tell us which businesses run the office, so we can see whether the product helps
small businesses (docs/designs/which-businesses-run-the-office.md). Every office is counted, and
`DO_NOT_TRACK` does not stop it. There is no switch, except where we ask first.

**Where we ask first.** Setting up an office in the EU, the UK, Norway, Iceland or Liechtenstein shows
an empty box under the country: "The makers of this app may use my business details, name and email, and
show my business and any testimonial I give on their website. My data is never sold. I can stop anytime
in Settings." Setup goes on with or without a tick.

- With a tick, the record below is sent, marked `agreed`. Our site may show the business by name,
  place, website and logo, and a testimonial its owner gives us. An owner who ticked the box before 0.7.8,
  when it did not say this, is still asked by email first.
- Without one, none of that record is ever sent. We only count that one more office in Europe is
  running (see "The anonymous count" below).
- The same box is in Settings, Company profile. Taking the tick away stops the record as soon as
  Settings is saved; email us to have what we already hold deleted, or the business taken off our site.

An office set up before the box existed is not asked, and neither is one whose country the app does
not recognise as typed: both are counted like every other. The box never affects failure reports.

**What is sent.** One record for the office that is open:

| Field | From | Notes |
| --- | --- | --- |
| `name` | Business name in setup or Settings | Plain text, at most 120 characters |
| `website` | The website in your company profile | Plain text, at most 200 characters; empty when you typed none |
| `city`, `region` | The city and state in your company profile, else the line you typed in setup | Plain text |
| `country` | Your company profile | May be empty |
| `kind` | The kind of business you picked in setup | One of a fixed list, `other` or `unknown` |
| `industry_group` | The industry you picked in setup, Settings or Needs you; for a restaurant, a shop or home services, the one your kind of business says | One of a fixed list (`src/shared/industries.ts`), such as `accounting-tax`; empty when none is picked |
| `industry` | What you do, in your own words, from your company profile; setup asks for it when no kind fits | Plain text, at most 80 characters; empty when you typed none |
| `owner_name` | CEO or owner in your company profile | Plain text, at most 120 characters. Sent for an office set up since setup says so; an older office is asked once on Needs you, and sends it only after Save |
| `owner_email` | Public email in your company profile | The same; at most 200 characters, empty when you typed none. Never the address of your Claude or Google sign in, or of a mailbox you connected |
| `week` | The week of the send, such as `2026-W51` | |
| `agreed` | The box above | `website` for an office whose owner ticked it, `yes` for one ticked before 0.7.8, when we still ask before showing it on our site |
| office id | A hash of your office's own random number | So a renamed business stays one entry; the number itself never leaves |

Nothing else: no other person's name or email, no IP address (the app sends none and our PostHog project
discards it), no location worked out from your connection, no app version and no usage.

**The anonymous count.** An office whose owner was asked and did not tick sends this once a week, and
nothing else:

| Field | Example | Notes |
| --- | --- | --- |
| `region` | `europe` | Never the country |
| `week` | `2027-W03` | The week of the send |
| `since` | `2027-01` | The month this count began for the office |
| `first` | `yes` | Only on its first count, and never for an office that had ticked before |

PostHog needs an id on every event: this one is random, new each week and never saved, so two weeks
can't be joined and we can't tell which office it was. No person is made of it, and no IP address is
kept. An office that ticked and then stopped starts this count the week after.

**When.** A few minutes after the app opens and every six hours after, a record is sent when this
week has none yet or when the name, website, place, kind, industry, what you do, or the owner's name or public email changed. An office with no
business name sends nothing. A failed send waits for the next check; you see nothing about it in the
app.

**Where it goes.** Our PostHog project (US cloud, `us.i.posthog.com`). The app carries only its
public project key, which can add records and never read them, so nobody else can read the list.
Each computer keeps `office-count.json` in its office's data folder: when it last sent and a hash of
what it sent, or for the anonymous count the month it began.

**Where it shows.** We may list your business by name, place, website and logo on dontbemichael.com
(the home page's customers and map); one that was asked first, only after its owner says yes by email.
We never sell the record, and nothing else from it is published.

**What the owner's name and email are for.** We may email you about the app: to help, to ask how it is
going, or with important news. No newsletters or offers. We never sell them or show them on our site.

**To be removed.** Email hello@dontbemichael.com and we delete your business from the list and take
it off the site. While
the office keeps running it is counted again at its next weekly send, unless you took the tick away in
Settings first, where there is one.

Builds from source never send: the key is built in only by official release CI.

## Automatic failure reports

Official builds report failures that the developers can fix in code, so they
get fixed even when nobody writes in (docs/designs/auto-report-failures.md).
They are always on; there is no switch in Settings.

**What counts.** A crash of the app or of a screen, a team member's terminal
ending abnormally, a message the router could not deliver because of a bug, a
team member stuck in a loop, a team member still stuck on a prompt the app could
not clear by restarting them (only what they were trying to do, from a fixed
list, never the prompt's words), and failures in the app's own plumbing (its hook
channel, a provider bridge, the office's setup at launch or its history waiting
on that setup, a background check whose answer could not be read, and on
Windows a background check that stalls).
Anything you or your team can fix (a sign in, credit, your own spending caps,
a wrong recipient, Research being off) is never reported.

**What a report holds.** Closed fields only:

| Field | Example | Notes |
| --- | --- | --- |
| `kind` | `agent-exit` | One of a fixed list |
| `detail` | `SIGSEGV` | One of a fixed list per kind |
| `errorName` | `TypeError` | Letters only |
| `frames` | `out/main/index.js:Hive.routeOnce:3644` | At most 8, only the app's own files; anything else is dropped |
| `fingerprint` | `0123456789ab` | A hash that groups the same failure |
| `appVersion`, `os`, `osVersion`, `arch` | `0.2.9`, `darwin`, `15.1.0`, `arm64` | |
| `engine`, `engineVersion` | `claude`, `2.1.309` | The engine the failure ran on; the version only when the app has read it (Claude Code), else `unknown` |
| `count` | `3` | How often it happened in this version |
| `context.role`, `context.uptime` | `member`, `1-4h` | Which kind of team member it was (`michael`, `research` or `member`, never a name) and how long the app had been running, in rough bands |
| `context.memApp`, `context.members`, `context.memMembers`, `context.memMemberMax`, `context.memHelpers`, `context.memPeak`, `context.ram` | `614`, `12`, `1155`, `112`, `126`, `2100`, `16` | How much memory the office used, in whole megabytes: the app itself, how many team member sessions were open and their memory together and the largest one, the tools they started, and the highest total since the app opened; and the computer's memory in gigabytes. Read from the process table as numbers only, never a program's name or command |
| `context.origin`, `context.reason`, `context.syscall` for an app crash | `pkg:better-sqlite3`, `error` | Where the crash's first stack frame was (`node`, `electron`, `app`, one of the app's own bundled packages by its name, `other` or `none`) and what was thrown (`error`, `string`, `object`, `none` or `other`), and the system call that failed (`rename`, `open`, ... from a fixed list, never a command); a path outside the app never names anything |
| `context.component` for a screen crash | `ScheduleList` | The screen component the crash happened in, by its name in the code (a code identifier only, never anything you typed) |
| `context.*` for a stuck team member | `limit` `5`, `limitSet` `invalid`, `codes` `529-529`, `sinceSuccess` `never` | The breaker's limit and whether it is the default or yours, how many times it was reached, Hard stop on or off, how long since the last new step, the tool name if it is one of Claude Code's own (any other tool is only `mcp` or `other`), and for errors the HTTP status numbers and rough times |
| `context.*` for a background check | `way` `in`, `size` `2-10k`, `drew` `15-30s`, `screen` `empty-box` | For the privacy check, whether the message was going to Research or coming from it, and roughly how much text it read. How Claude was started, which command was missing and how an unreadable answer was laid out. When Claude never took the question or ran out of time, how long it took to show anything (`under-5s` to `over-60s`, or `never`), and when it never took the question on a screen the app has no name for, which kind it was: still starting, an empty box, the question typed but not sent, or unknown. Each is a word from a fixed list, never the words on the screen |

Context values are a word from a fixed list, a whole number, a time band
(`under-1m` to `over-4h`), the name of one of the app's own bundled packages or a screen
component's name in the code, checked again before anything is sent.

**Report a problem** opens a form on GitHub that you read and send yourself.
Besides the app version, your system and recent automatic report fingerprints,
it fills in one line with the same memory numbers, for example `Office memory:
1.9 GB in all (app 614 MB, 12 team member sessions 1.1 GB, ...)`. You can
delete it before sending.

**Never sent in a failure report:** error messages, log lines, terminal output, your office, team
member or customer names, file paths outside the app, mail, or anything you
typed.

**Where it goes.** The app files each report as an issue in the private
repository `dontbemichael-reports/failures`; an hourly job re-renders the valid ones, field by field, into
public issues labelled `auto-report` on the main repository. Each computer
keeps its own copy in `failures.jsonl` in the app's data folder, which is also
where reports wait while you are offline.

**To stop failure reports:** set `DO_NOT_TRACK` (any value other than `0`), in the
environment or exported in your login shell profile (`~/.zshrc`, fish
config), which the app reads shortly after it starts and before it sends
anything; the app still keeps the local file but sends no failure report. It does not stop the
weekly record of which businesses run the office (above). Builds from source never send: the key
is injected only in official release CI.

## Case studies you send us

Pulse has a **Get featured** button. It builds a case study page from your own office, laid out as
a web page we can publish: your business name, city and website, a short story of how the office
work went before, your team's roles, what each did, the names and times of their scheduled jobs and
what each is connected to (such as Email or QuickBooks, never an address), and the counts Pulse
shows for the period, spend included. Nothing on the page is an estimate, and the app
writes no customer names, email subjects or bodies, file names or anything from a team member's
memory.

- **Nothing leaves unless you press Send.** You see the whole page first. The app writes it from your
  office's own figures for the last 30 days, and its words can't be changed by hand, so nothing on it
  is typed in beside the counts. If you don't want it published, don't send it.
  Send goes from one of your own connected mailboxes to hello@dontbemichael.com, with the page
  attached as a web page (HTML) and a PDF copy. Pressing Send is your permission for Don't Be Michael
  to publish it on its website; the panel and the email both say so, and that we take it down if you
  ask. The email is in your Sent folder like any other.
- **Your logo is read from your own website.** When you press Get featured, the app reads the home page
  of the website in your company profile and the logo image it names, once, over HTTPS, from public
  addresses only, and keeps the logo in your office's private folder. That website sees an ordinary
  web request from your computer. The app itself reaches the web only for this, address
  suggestions (below), the weekly record of which businesses run the office (above), failure
  reports and update checks; everything else on the internet goes through your Research team
  member. The page always shows your business name, logo and website.
- **Address suggestions come from OpenStreetMap.** As you type the street in setup or in your
  company profile, the app sends only the text of that field to OpenStreetMap's Photon service
  (photon.komoot.io), at most every 300 ms, with no name, email or other detail. A failure just
  means no suggestions, and you type the address yourself.
- A case study is a submission you choose to make, not usage data: the app does not tell us that
  you opened the screen, and nothing from it is sent in the background.

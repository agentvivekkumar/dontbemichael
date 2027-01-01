# KPIs: how the business is doing, by department

Status: built 2026-12-31 (owner: "Yes, build it"), ships in 0.7.9.
Look: [role-kpis-mockup.html](role-kpis-mockup.html), approved by the owner 2026-12-31 ("Yes, plan it").

## What the owner gets

A new tab, **KPIs**, beside Pulse. Pulse shows how the team works. KPIs shows how the business is doing.
Pick a team member and see the work they handle: a big number, a chart only where it shows something the
number can't, a tip when there is something to do, and what the team learned. Pick Michael and see the
whole company. Nothing to set up, no targets, no connected system needed.

## Rules from the owner

| # | Rule | Said |
|---|---|---|
| R1 | A KPI depends on the work, the type of business and the facts that office really has | 2026-12-31 |
| R2 | No CRM or email is assumed. The owner telling Michael is a full source | 2026-12-31 |
| R3 | No target, comparison or setup is ever needed. The office makes the numbers itself | 2026-12-31 |
| R4 | One member may do several jobs. KPIs follow the work, not the title | 2026-12-31 |
| R5 | Never copy a connected system. Keep our own data points and summaries | 2026-12-31 |
| R6 | Only to look at: no cards, no alerts | 2026-12-31 |
| R7 | A number the office thinks of shows on its own, says how it is counted, and can be hidden | 2026-12-31 |
| R8 | Its own view beside Pulse | 2026-12-31 |
| R9 | Vibrant charts, numbers and color, never a grid of numbers. No chart for its own sake. Tips welcome | 2026-12-31 |
| R10 | An employee sees the KPIs of the work their job covers, money included. A finance person sees the finance KPIs | 2026-12-31 |

## How it works

1. The owner tells Michael "the Lee job is done, they paid 1,200".
2. Michael hands it to whoever handles Finance, as he does today. If he is alone, he keeps it.
3. That member writes it in its own record, as today, and sends the app one small **fact**: payment, 1,200, Lee, Dec 12, from the owner.
4. The app stores the fact and counts. **The app does the sums, never an AI.**
5. The KPIs tab redraws at once.

The app does not read members' record files. They stay in any format the member likes, so no agreed
columns are needed. This replaces the "agreed columns" idea in the research report.

### Three kinds of message

| Kind | For | Example |
|---|---|---|
| Fact | One thing that happened, or one thing still open | Quote sent to Patel, 3,400, Dec 10, waiting |
| Reading | A total a member read in a connected system. Never the rows behind it | Sales in December 41,200, top 3 customers, read in the books Dec 31 |
| Note | Something learned, or a tip, with the facts it rests on | "Four customers asked for recycled paper" |

- A fact has a lasting id from the member's own record, so a correction replaces it and never adds a second one.
- A reading may name up to 12 parts (a customer, an item) with a value or a date. That is enough for "who brings in most" and "who is late to order", and it is not a copy.
- When a reading covers a period, only the reading counts for that number and period. Nothing counts twice.
- A fact with the same kind, date, amount and name as one from **another member's** record is not saved. (A member's own rows can look alike: a shop sells the same thing twice.) The app asks the member whether it is the same one. When the other one belongs to a different person's area, it asks Michael instead, so nothing is given away. When one of the two does that kind of work and the other doesn't, there is nothing to ask: a sale Finance wrote down gives way to the one from Sales.

### Which KPIs show

A list in the app holds the KPIs from the research. Each says which facts it needs, how many before it
means something, which picture fits, and its headline. A KPI shows when its facts exist, are recent and
are enough. That one test covers R1 and R3: a shop never sees deal length because it never records deals.

- **A kind of fact the list doesn't know**, such as cakes ordered, shows by itself as a count or a total over time (R7).
- **Too few to mean much:** names or "2 of 7", never a percent under 20.
- **Nothing recorded** is never drawn as zero.
- **Headlines are fixed sentences** the app fills in. AI writes only learned lines and tips.

### Whose page a KPI is on

Every fact has a kind of work: sales, marketing, finance, support, front desk, people, IT, operations or
contracts. Customer success counts as support, so it needs no tenth kind.

- A member's page shows the facts it keeps, for all the work it handles, one section for each kind.
- When the work moves to someone else, or the member leaves, its facts and their history show under whoever handles that work now. If nobody does, they show only on Michael's page. Employees see less of this: see What employees see.
- When two members share a kind of work, each sees its own part. Michael's page counts each fact once.

**The one job problem gets fixed first.** Today the app gives each member one department from its title or
hiring card, so "Sales and Marketing" is read as Sales only. A quick background check will read the whole
job text and save the list of work, and run again only when the job text changes. If it fails, the last
list stays, or the one department used today. Company foundations will use the same list. Seating and
colors on the floor keep the single department.

## The screen

| Part | What it does |
|---|---|
| Departments at the top | "Whole company" first, then each department with someone in it. A member is in one department, the one the app already seats it in, whatever else it handles (owner, 2026-12-31). Its page counts all its members together: the department's own work first, then the other work they handle |
| Agents under it | Only when the department has more than one: "Everyone", then each agent, for that agent's KPIs alone. With one agent, its name and role stand there. Research is not there |
| Period | This week, month, quarter, year. Quarter and year follow the financial year in the company profile, or the calendar year |
| One section for each kind of work | Its own color. One big number, then every other chart and list: nothing sits behind a "Show more" (owner, 2026-12-31). The whole company page is one row for each department (see Page design, second round) |
| Tip | At most 2 on a page, naming the facts behind it. It goes away after 14 days, or when a fact behind it changes |
| Learned | Up to 3 lines, each with the names or records behind it |
| Last line | Where the numbers came from and when. "Needs data" sits here only when part of the facts for a KPI exist, and names the missing one |
| Menu on each KPI | How it is counted, Hide. Hidden ones can be shown again from the last line |
| Update now | Asks members to catch up at once. It uses AI, and says so |

**The whole company page** is one row for each department, then the 2 newest tips (see Page design, second round).
**A page with nothing yet** has one quiet line and no empty charts.
**Too few months for columns:** when a month or year has under three months to draw, or a quarter has neither two quarters nor three months, and everything recorded fits in the last 10 weeks, the weeks are drawn instead, marked "Week by week". Not when every week is the same, or when a connected system was read only by the month. Customers and plans show how many were new. A week with nothing recorded is a gap, never a zero.
**Pictures:** columns, one bar per customer against their usual time, one bar split into parts, a line with an event on it, dates along a line, or the number alone.
Color says which work it is and where to look first, never good or bad. Coral stays with Needs you.
Different currencies are shown apart, never added.

## What employees see

An employee's job is already in the app: the **areas** the owner gave them in Settings, People. KPIs follow
that, and what a KPI is about never matters (R10). There is no new setting.

| In an area they | KPIs |
|---|---|
| Run | Everything on the pages of its agents, money, tips and learned lines included. They can hide a KPI for themselves and press Update now |
| Can view | The same pages, to look at only. The line the owner reads when ticking Can view says so |
| Neither | Nothing, and nothing says it exists |

- **It is the same tab.** The departments and agents are those of their own areas. In place of "Whole company", the first page is "Your areas", counted only from those agents.
- **An agent with several jobs** is in one area, so whoever runs that area sees all of its work.
- **When an area gets a new person,** they see its history, and the one before no longer does.
- **When work moves between areas,** earlier facts stay with the area that kept them, and with the owner. The list of work comes from job text, which an employee can edit, so it never opens another area's facts.
- **Facts Michael keeps himself** are for the owner only.
- **A tip or learned line** shows only to someone who may see every fact behind it.
- **Seeing is not approving.** Cards about money still wait for the owner (owner, 2026-12-28). That rule is about approvals, and an earlier version of this plan wrongly used it to hide KPIs.

## Behavior changes

| # | Who | Today | With this |
|---|---|---|---|
| B1 | Every member except Research | Writes its record, tells the app nothing | Also sends the app a fact when it adds or changes a row that is on the list, or a count worth following |
| B2 | Michael | Hands on news for someone's record from members | Also hands on facts the owner mentions in passing, such as a sale, without being asked. The same for an employee, about an area they run: he treats their message as work for the member who keeps that record, and the app hands it over in their own words. Their word is enough, and the fact says who told it |
| B3 | Michael, when nobody's role covers it | Raises a card: hire, or extend a role | For a plain fact, sends it to the app himself and raises no card. Real work nobody covers still gets the card |
| B4 | Every member that keeps such facts | Nothing | Once a week: checks its facts against its record, reads its connected systems again, and writes learned lines and a tip if there is one |
| B5 | Every member except Research, once, a new hire from its second day, and again when the work it handles changes | Nothing | Decides from its own job description and what it really does which things the owner would ask about, and tells the app. Then sends what already exists: from its record, and from the mailbox, calendar or connected system it works in every day. After its first answer the app shows it what arrived, by month, and asks once whether that is everything. It opens the months it left out, sends what is missing, and then says it is whole. Until then the page says the numbers are not complete |
| B8 | Members that work in a mailbox or a calendar | Tell the app nothing about them | Send one small fact for an email that waits for an answer, a meeting ahead and an invitation with no answer: who, a few words, the day, never the text. What is past goes as counts |
| B9 | Every member that keeps such facts, once, when it confirms its earlier work is in | Looks for a lesson or a tip only in the weekly check | Looks once over all of it: one lesson and one tip at most, resting on its facts, or none (owner, 2026-12-31) |
| B10 | Members that read a connected system, a mailbox or a calendar | Send its totals by the month | For this month and the last one, also the total of each week, in the weekly update and the first time (owner, 2026-12-31). Still totals only |
| B6 | Members with several jobs | Asked the foundations questions of one job | Asked those of every job they do |
| B7 | Everyone | | Nobody ever asks the owner or an employee for a KPI fact. A gap shows only on the tab |

**B4 is an ordinary job in Schedules**, "Update the KPIs", Friday afternoon, on by default. The owner can
move it or turn it off. The app sends each member its own note, so Michael spends no turn on it. A member
with nothing new since last time and no connected system is skipped, and the job says so.

### What a member follows

Added 2026-12-31, after the owner asked why an executive admin's page was empty: "why the system is not
generic to figure out kpi as researched for each job description? why i had to observe and ask for this
case?" Until then the app carried a list of kinds and members sent only rows of their own records. A job
nobody thought of, or one that lives in a mailbox and a calendar, had nothing to send, and the page did not
say so.

- The member decides, in B5, from its own job. The app's list of kinds is a start, not a limit. It sends
  `"watch": ["email", "meeting"]`, at most 8, and may send the whole list again when its work changes.
- **Its page names what it follows and has nothing for:** "Nothing recorded yet for emails to answer and
  meetings". A gap is seen by the owner without looking for it. The company page leaves this out.
- The weekly note names what the member follows and what the app still holds as open, with the ids, so it is
  closed under the same id. An email, meeting or invitation sent again under another id is the same one:
  they have no row with an id of their own.
- One member is asked at a time: the next one a minute after the one before has answered, or after ten minutes without an answer. The time is counted from what the app kept, so closing and opening the office never starts it over. The member whose page the owner has open goes first. One that never says what it follows is asked three times, a day apart.
- Tried on 2026-12-31 with real agents: asked once, a member with 52 check reports opened a handful and counted the rest by their names (4 entries). Shown its own counts by month, it read all of them (45 or more). The two rounds cost about 25 to 85 cents for a member with many records, 10 to 20 for one with few, once.
- How many mistakes one report stands for is the member's own reading: repeated runs gave different totals for the same reports, the same months and checks.
- Until a member has said what it follows and that everything is in, its page and the whole company page say that its earlier work is still being collected. A number whose first record is well inside the period says since when. Without this, one new fact sent on the day of the update passed for a whole year (seen 2026-12-31: "7 this year" for a member with 51 earlier check reports). A job edited twice in a day is asked about once.
- A level (cash in the bank, days of stock) needs no connected system.

**What it costs:** B1 adds a few lines to work already being done. B4 is one short turn a week for each
member that keeps facts. B5 is one turn each, once. Measured 2026-12-31, see What the tries showed.

## Build order

On the running branch, one commit or more for each step, tests with each.

| # | Step | Done when |
|---|---|---|
| 1 | **All the work a member handles.** The background check, saved list, used by Company foundations | "Sales and Marketing" gives both; Support changed to Sales gives Sales; a failed check changes nothing |
| 2 | **The store.** Facts, readings and notes in the app database | Reset, backup, restore and a moved office folder all carry them |
| 3 | **The message.** `kpi` as an app address, checked, with a plain answer when it can't be read | A bad one is answered, never dropped; sending twice adds nothing |
| 4 | **The counting.** The KPI list and the sums, as plain functions | Every KPI in the list has a test with facts that show it and facts that must not |
| 5 | **The tab,** with Sales and Finance, light, dark and narrow | Matches the mockup; a new office shows one quiet line |
| 6 | **The instructions,** B1 to B3 and B7 | Real model checks pass (see Checks) |
| 7 | **The weekly job and what to follow,** B4 and B5 | Shown in Schedules; each member is asked once, not again after a restart |
| 8 | **The rest of the KPI list,** all nine kinds of work | Same tests as step 4 |
| 9 | **Employees.** The tab in their app, limited by the office computer | Someone who runs Finance sees all of Finance with its money; asking for any other area's KPIs gets nothing |
| 10 | **A try in made up offices:** one with nothing connected, one with a sales and marketing member, one with an employee who runs Finance | Every number matches a count by hand; the cost of B4 and B5 is written here |
| 11 | **Docs:** FEATURES.md, DESIGN.md, website-changes.md | |

## What the tries showed

2026-12-31, made up offices with real agents (claude-sonnet-5-5) through the app's own message path, each
run at least three times and every number counted by hand.

| Office | What had to come out |
|---|---|
| Michael alone, nothing connected | Three facts told in one breath: sales 1,800, money in 1,200, 600 owed, a lost quote with its reason. No hiring card, no question |
| Sales and marketing in one member, and Finance | 10,975 this quarter after the first catch up, 12,925 after one more order. The newsletter job in the same message was done too |
| An employee who runs Finance | Tells Michael a customer paid 1,725. It counts, under Finance, with their name, and nothing from Sales is visible to them |
| A bakery | "Cakes ordered", a kind nobody listed: 5. Waste 18. From a connected system only the total, 4,780, and three names, never its 40 rows |

**What they changed:** Finance now writes down a payment on the word of whoever runs the area; a finished
job is a sale even when only the payment was mentioned; names that differ by an ending are joined; a sale
that both Sales and Finance sent counts once, under Sales.

**What a member follows, tried the same day** with six made up members who got only the B5 note. Five of the
jobs had a record or a mailbox to look in, one of them a title nobody listed ("Client Happiness"); the sixth
had nothing yet.

| Member | What it chose and what showed |
|---|---|
| Executive assistant, mailbox and calendar, no record of its own | Emails, meetings, invitations. 2 wait, the oldest 3 days; 1 invitation; 10 meetings from the calendar's totals, 2 ahead; answered the same day. After the weekly update 1 waits. Newsletters and focus time never counted |
| HR | Time off, job openings, certificates that run out |
| IT security | Two step login, access left open, last access check, last backup test |
| Stock and shipping | Out of stock, running low, orders to send, sent by the promised day |
| Client Happiness | Its own "client plan" or "plan handover", praise and complaints. The choice differs a little between runs |
| Office assistant with no records | Sends no facts and guesses nothing |

The tries also found: the same email counted twice under two ids, answered emails sent again by the day they
came and the day they went, and a longer everyday rule that made a member miss a row now and then. All three
are fixed. With the final everyday rule a bakery member still missed one cake order in 14 tries (none in 13
with the rule before); the weekly update asks for what was left out.

**A lesson and a tip once history is in, tried the same day** with two made up members: one whose best customer stopped ordering in
September sent that as a lesson and "get in touch with them" as a tip (2 of 2 tries, after the note got an example; before
it, the lesson came without the tip). One with two small payments sent neither (4 of 4). 4 to 8 cents for the whole second round.

**Cost, at pay per use prices:** deciding what to follow and the first facts 9 to 13 cents for each member, once. The weekly update 4
to 6 cents for each member that keeps facts, about 20 to 25 cents a month. These were fresh, short
conversations; a member in a long one costs more.

## What could go wrong

| Risk | What the plan does |
|---|---|
| A member forgets to send a fact | The weekly job compares its record with what the app holds. Until then the number is low, and the last line says when it was last updated |
| A member misreads a connected system | The app can't check it. The number says "read in your books, Dec 31" so the owner can |
| The same thing gets two names ("cake order", "cakes ordered") | The app joins names that differ only by their endings. For the rest, the answer to a new name lists the names in use, only those from areas of the same person, and asks for one of them when it means the same |
| Outside text gets into a tip | Notes are plain text, short, no links, and must rest on stored facts or they are not shown |
| A new hire gets a removed member's id | Removing a member takes its id off its facts; the facts stay |
| An employee gets at another area's numbers | The office computer decides for every request, as for Pulse. Hiding the tab is never the protection |
| A wrong number | The owner tells Michael, the member corrects the record and sends the fact again |

Facts stay on the office computer. An employee's app shows only what it is sent. Facts are not in the weekly count, error reports or anything sent to us.

## Not in this version

- Sharing, printing or exporting the page.
- Alerts of any kind (R6).
- Averages from other businesses.
- Customer success, appointments and donations were not researched. They use the general shapes and a few plain KPIs until an office needs more.
- **Added after use (owner, 2026-12-31):** what a job brings about counts too, not only what waits or goes wrong. Published work and what is planned, drafts that wait, mistakes found by a check and how many are put right, rounds of checking, projects under way, applicants, improvements put live and security risks. This reverses the research's advice to leave out published posts. Likes and followers are still left out of the list.
- **Researched, but with no card of their own:** customers buying more or less, requests that came back, time to the first answer on a request, orders sent complete, share spent with one supplier, unused seats, equipment not returned, oldest stock counts, work not yet reviewed, urgent fixes after a release, customers who may be named. A member that finds one worth following can send it under a plain name, and it gets the general cards.
- **Left out on purpose:** what waits on the owner. Needs you shows that.

## For the builder

Checked against `mit/remove-dead-bits` at 867d013df.

**Reuse**
- Message path: the `ontology` branch in `routeOnce()` in `src/main/hive.ts`, with its handled twice guard and its answer to an unreadable entry. Add `kpi` to **both** lists of app senders in that file (replies to them are dropped, for members and for Research) and to "Messages the app answers" in PROTOCOL.md, which says "Two ids". Research is refused, as for `ontology`.
- Background check: `quickCheckOptions` in `src/main/standingCheck.ts` with an `answerReady` parser. Key the saved answer by a hash of the job text and check it on `roster:write`; there is no job changed event.
- `foundationsTeam()` in `src/main/index.ts` already hands on arrays. Leave `departmentOf` alone: seating, Ask me colors and People areas need one value.
- Period helpers in `src/shared/teamPerformance.ts` stop at month. Add quarter and year beside them with the month the financial year starts.
- Pulse's `Section`, `StatTile`, `Stack` and `Legend` are private to `PulseView.tsx`, and its `money` is dollars only. Move out what both views use; write a currency format for KPIs. No chart library.

**Store**
- One new migration (10) in `src/main/db.ts`: `kpi_facts`, `kpi_readings`, `kpi_notes`, each with `office` and a keeper that can be empty. Add all three to `OFFICE_TABLES`. Hidden KPIs go in a kv key listed in `OFFICE_KV_PREFIXES`.
- Unique key: office, keeper, record id. A change keeps the earlier version with the time it was replaced.
- Text fields are cut to a fixed length. At most 200 facts in one message; the first catch up sends several.
- Clear the keeper in the `agent:deleted` handler in `src/main/index.ts`, beside `officePeople.dropMember`. Stopping or archiving a member is not removing it.

**View**
- `FloorView`, its two saved view lists, the tab after `graph` in `TopBar.tsx` (a test pins tasks, pulse and graph together), the mount and `barHidden` in `App.tsx`, `floorView.kpis` in `en.json`.
- Its own `kpis:updated` event. `pulse:updated` fires only on telemetry.

**Employees** (checked at d1ef5357d)
- Copy how Pulse does it: a `kpis` action in `DOOR_ACTIONS` with its own `COST`. `DOOR_VERSION` stays: 0.7.8 is out with people in it, and another number would shut out everyone who has not updated yet; `DoorDesk.pulse()` in `src/main/doorDesk.ts` and `pulseFor` in `src/shared/pulseForPerson.ts` are the pattern.
- Add `seeKpis` to `VIEW_ACTIONS` in `src/shared/officePeople.ts` and ask `personMay` for each agent. Update now asks for a run action (`giveWork`).
- Count from the allowed facts. Never count the whole office and then cut the answer down.
- Do not run `aboutMoney` on KPIs: it decides whose card something is, nothing else.
- When a member is removed, keep its area on its facts. When an area is removed, its facts are the owner's.

**Weekly job**
- A new `kind` on `ScheduledMission` that the app runs itself, added once to existing offices with a guard like the standup's in `src/main/config.ts`. Do not copy `compact`: that kind is retired and dropped on every read. `heartbeat` is the living example of a job that is not `dispatch`.
- Anything that is not `dispatch` is left out of Run now, the case study and a member's job list. Run now must work for this one: it is what "Update now" calls. Check `firePayload`, `armPlan`, `canRunNow` in `ScheduleList.tsx` and `isUpkeep`.
- Members get B1 only when they next start, so the B5 note must carry the rule itself.

**Checks**
- Unit: counting, periods over a financial year, two currencies, a reading beside facts, work moved, a member removed, an id used again.
- Unit, for employees: runs, can view, neither, two areas, an area handed on, work moved between areas, an employee adding "finance" to an agent's job text, a tip resting on a fact from another area.
- Existing tests to update: the two that expect database version 9, and the ones that pin `barHidden`.
- Real model, 3 runs each: the owner mentions a sale in passing and it is stored with nobody asking anything; Michael alone keeps it with no hiring card; a member with a connected system sends a total and never its rows; "cakes ordered" is not sent under two names; no member asks the owner for a KPI fact.
- Never with a packaged build on the owner's Mac, and check a test copy for the developer key first.

## Page design, second round (owner, 2026-12-31)

Why: with a year of real facts in it, the whole company page was about 4,000 px of the same card pair eight times,
small counts got a full width chart, cards with only a sentence stood empty beside tall ones, and the "still being
collected" notice pushed the numbers down. Mockup: `role-kpis-mockup-2.html` (`?page=marketing`, `?dark=1`).

### Decided by the owner

| # | Decision |
|---|---|
| D1 | **Whole company is one row for each department, on one screen:** name, main number, its months in color, what is open now. A row opens that department, where every card is |
| D2 | **On a department page every chart stays, smaller:** half width, two in a row. No KPI loses its chart |
| D3 | **Tips and lessons also once history is in:** when a member confirms its earlier work is complete, it may send one lesson and one tip, or none. A few cents each, once. The weekly check stays |

### What is seen first, second, third

```
Whole company                                    One department
KPIs [This year v]   (Still collecting..) Updated [Update now]
[Whole company] [Sales] [Marketing] ...          same line and pills
+--------------------------------------------+   Marketing  Ryan
|              Jan ... Dec      Open now     |   +--------------------+ +-------------+
| Sales   $n   ▂▃▂█▄▃▂▅▄▄▅      5 open deals >|   | 1 Main number      | | 2 Open now  |
| Finance $n   ▃▃▅▄▃▅▃▂▅▄▆      2 bills late >|   |   its months       | |   oldest    |
| ...                                        |   +--------------------+ +-------------+
+--------------------------------------------+   | 3 Chart  | | 3 Chart  |
  tips, two at most                              | Tip, Learned          |
                                                 | 4 Good to know: the sentences |
```

- **Row on Whole company:** 80 px, one `card` surface with `line` between rows, no card for each. Number 26/660 with its
  title under it in `ink-3` 12. The picked period in `acc`, the others in `m`. One set of month names on top, so months line up
  across departments: the last 12 months, the last 4 quarters when the period is a quarter, the weeks of this month when it is a month, 8 weeks when it is a week, or 10 weeks while the office has nothing older. A month with nothing recorded is empty.
  "Open now" is what is past its date first, then what has been open longest. Nothing open: empty, never "0 open".
  No total: the first other card's sentence stands in the number's place.
  A row is for each kind of work, so one member doing sales and marketing gives two, both opening its department.
  Work that no department keeps (Michael's own, a removed member's) has no page: it stands in full under the rows.
- **Department page:** the main number takes 7 of 12, what is open 5. The other charts are 6 and 6, columns 128 px high.
  A chart left without a pair stands beside a list; only when there is none does it take the row. Short cards stand
  under each other beside a tall one, so none is stretched far past what it holds.
  Rows have the name and figure on one line and the bar under them: beside the bar, names broke over four lines.
- **Good to know:** a KPI that is only a sentence ("Drafts usually go out in 1 day") has no card of its own. They stand
  together in one card at the end, all visible, each still with its (i) and Hide.

### Bars that match the period, and a period that has just begun (owner, 2026-12-31)

The owner picked This quarter and saw 12 months. The bars now are what was picked: **Q1 to Q4**.

| Picked | One bar is | Strong color |
|---|---|---|
| This week | A week, the last 8 | This week |
| This month | **A week of this month** (was a month, the last 12) | All of them |
| This quarter | **A quarter, the last 4** (was a month, the last 12) | This quarter |
| This year | A month, as one year alone has nothing to be taller than | The months of this year |

- **D4, quarters.** The last 4, this one last, so in January the year before is still there. A quarter of an earlier year carries it: "Q4 2026". Quarters follow the financial year in the company profile; the hover text and "See the numbers" name the months: "Q4, Oct to Dec". Four bars, up to 72 px wide, each with its figure on top. "Last quarter 4" goes where the bars show it.
- **D6, weeks of the month** (owner, 2026-12-31: "it should divide it into weeks"). Monday to Sunday, cut at the ends of the month, as far as they have begun: Dec 1, 7, 14, 21, 28. Up to 6 bars, each with its figure, and "Last month 9" under the number. The hover text says "Dec 7 to Dec 13". With one week so far that has something, the weeks of the month before stand beside it, light. This week keeps its 8 weeks (the owner's choice: days would be mostly gaps).
- **Totals from a connected system** are read by the month, and for this month and the last one by the week too (B10, the owner's choice). A month's total is cut into weeks only when every week of it was read as well: the bars would say less than the number otherwise. Until then the KPI is its number and last month's. The month's total always wins over its weeks, so nothing counts twice.
- Whole company has the same bars on top.
- At least two quarters with something in them. With everything in one quarter, its months are drawn, and with too few of those, its weeks, as before.
- **The strong color always means the picked period,** on Whole company too. There it marked the best month, while the number beside it was the picked period's.
- **D5, nothing yet.** A KPI that had something in the bars before stays when a week, month, quarter or year has just begun: "Nothing yet" in `ink-3` 20/28 in the number's place, the earlier bars light, this one a gap. With only one earlier bar, words: "Nothing yet. Last quarter 4". When that bar is further back, its own name: "Q2 2026 4". Money in and Money out share a card only when both have something, so neither ever says 0. Before this, a KPI left the page on the first day of a period: on January 1 nearly every chart would have gone. A KPI with nothing in any of the bars still has no card. Never "0": nobody knows that it was none.
- Read aloud: "Published this quarter, nothing yet. Q3 2026: 4, Q4 2026: 22".

### The period before (owner, 2027-01-01)

**Built 2027-01-01, for 0.7.9.** The owner: at the start of a month, all four periods can show no data, so add last week, last month,
last quarter and last year.

**Why it's needed.** On January 1 a month, a quarter and a year begin together. Counted that day on a real office: of the 25
KPIs that count a period, 24 said "Nothing yet" for This month, This quarter and This year, and 10 of 27 for This week. The same
office had 37 KPIs with numbers for the quarter that had just ended. D5 kept those cards and their bars in sight, but the
number, the names, the reasons and the comparison of the finished period could not be opened anywhere.

**What the owner gets.** The period menu has eight choices, in two groups: This week, This month, This quarter, This year, then
Last week, Last month, Last quarter, Last year. Beside the menu, a last one says its days: "Oct 1 to Dec 31, 2026". The page
never changes the choice by itself: This quarter stays This quarter on its first day (owner, 2026-12-31).

| Picked | The number | Compared with | Bars | Strong color |
|---|---|---|---|---|
| Last week | Monday to Sunday | The week before | 8 weeks, up to last week | Last week |
| Last month | The whole month | The month before | All its weeks | All of them |
| Last quarter | The whole quarter | The quarter before | 4 quarters, up to that one: in January, Q1 to Q4 | That quarter |
| Last year | The whole year, by the financial year in the company profile | The year before | Its 12 months | All of them |

**What a finished period must not get wrong**

- **What waits now is not what waited then.** Open quotes, late bills, what is due, who is away, stock, how long since a talk and
  levels such as cash are about today. The app keeps no copy of how they stood at the end of a month, and doesn't guess. For a last
  period these cards stand after the period's own, under the heading **Now**. None is hidden. For This week to This year the page
  stays exactly as it is.
- **Customers now** counts today. In a last period, "new" and "left" beside it say which: "3 new last month".
- **Tips and what was learned** rest on today's facts, so they stand with Now too.
- **A total read before the period was over is not whole.** Members read connected systems once a week, so the last days of a
  month can be missing until the next update. Such a number says "Read on Dec 26". The note goes once it has been read after
  the period ended. In a quarter or year made of months, any month read before it was over counts, also one in the middle: "Not complete for Oct". Numbers counted from facts have no such note: "Last updated" in the header is theirs.
- **Nothing in a last period** says "Nothing recorded", never "Nothing yet" and never 0. The bars before it stay.
- **The comparison has its own words.** "Last quarter 22" under Last quarter would be wrong: "The quarter before 22".
- **Last year stays comparable all year.** The page reads 800 days back. In December, the year before last began about 1,095
  days ago, so the comparison would vanish during the year. A last period reads 1,130 days.

**Steps**

1. `src/shared/kpiPeriods.ts`: eight picks (`week` to `year`, `last-week` to `last-year`), and `readPick`, which gives the
   period and whether it is the last one. `kpiColumns` and the helpers stay as they are and get the day they draw up to.
2. `src/shared/kpiCount.ts`: each kind gets two days, `today` and the day its period is drawn up to: today, or the last day of the
   last period. What adds up a period uses the second, what stands now uses the first, and marks its card `now`. A `total`
   that uses a reading taken on or before that reading's own last day carries the day it was read. On the company page the row leads with a card of the
   period when there is one.
3. `src/main/kpis.ts`, the `kpis:page` handler in `src/main/index.ts`, `src/main/doorDesk.ts`, `src/preload/index.ts`: take the
   eight picks. An unknown one is This quarter, as today. A last period reads 1,130 days back, the others 800 as before. An employee gets the same choices for their own areas.
4. `src/renderer/src/components/kpis/`: the menu in two groups and the days beside it (`KpisView.tsx`), "Now" under the period's
   cards (`kpiTiles.ts`, `KpisView.tsx`), the words (`kpiWords.ts`, `KpiCards.tsx`, `KpiBoard.tsx`, `en.json`). "Pick a longer
   one above" becomes "Pick another one above". The choice is remembered, as today.
5. `docs/FEATURES.md`, `CHANGELOG.md`, row 25 of `docs/website-changes.md`.

Members do nothing new: no new question, no extra AI use, and the weekly update stays when it is.

**Tests**

- The four existing picks give the same page as before, word for word, for every made up office in the tests.
- January 1, a Monday, March 1 in a leap year, and a financial year from April: the days, bars and strong color of each last pick.
- A sale today, one on the last day of the period and one on the first: each in the right pick, never in two.
- A quote opened in November and still open: under Now in Last month, not in its numbers. One lost in December is in them.
- A month read on the 26th says so; read again on the 2nd, it doesn't. Read on its last day, it says so. October read on the 30th and never again: Last quarter says so. The same for a week read on a Friday.
- Nothing in the last period, with and without bars before it, and an office that began this month: "Nothing recorded in this period".
- Last year in January and in December, with two full years recorded: both compare with the year before.
- A customer who left last month, and one who came today.
- The midnight that ends a month while the page is open on Last month: it moves on.
- An employee asks for a last pick: only their own areas. A made up pick: This quarter.
- Pictures of each last pick, one department and the whole company, wide, narrow and dark, with a real office's numbers on January 1.

**Not included:** picking any two dates, periods further back (the bars show four quarters and twelve months), how open work stood
on a past day, and a switch to the last period by itself.

### Compare (owner, 2027-01-01)

**Built 2027-01-01, for 0.7.9.** The owner: a compare option that gives each chart a second version beside the period before it: this month
to last month, this week to last week, this year to last year, to see growth or decline.

**What is there today.** A KPI says "Last month 9" in small words, and only some do. On January 10 that sets ten days beside a whole
month, so nearly everything looks like a decline. Pulse has had a Compare switch since 2026-10-16: two bars, the same days on both
sides. KPIs gets the same switch with the same rule, not a second way to compare.

**What the owner gets.** A **Compare** switch beside the period, off at first and remembered on that computer. Beside it stands what is
compared: "Jan 1 to Jan 10 with Dec 1 to Dec 10". It works on every department, agent and the whole company, for all eight periods.

| Picked | Compared with | One pair of bars is |
|---|---|---|
| This week | Last week, Monday to the same weekday | A weekday |
| This month | Last month, the 1st to the same date | Days 1 to 7, 8 to 14, 15 to 21, 22 to 28, and the rest |
| This quarter | Last quarter, up to the same day of it | The first, second and third month |
| This year | Last year, up to the same date | A month |
| A last one | The whole one before it | The same |

- **Side by side, not stacked** (the owner's choice, 2027-01-01, from a picture of both). The picked period in the strong color, the one before in the light one to its left, one scale, a line that says
  which is which, and both figures in "See the numbers".
- **The month is cut into days 1 to 7 and so on,** not Monday weeks: December begins with a week of six days and January with one
  of three, so those weeks can't stand beside each other.
- **The difference in words:** "8 more, 28%", "3 fewer", "the same". A percent only when the one before counted at least 20 things and the
  change is less than three times. No green and no red: more complaints is not growth.
- **Too few for pairs** (fewer than two with something in them): two flat bars, one for each period, with their figures.
- **What is still to come is dotted** (owner, 2027-01-01). While the picked period goes on, its chart shows all of the one before, and a dotted
  bar for each part that hasn't come yet, also when there is nothing yet at all. A part that has begun is solid for what is there, with the
  rest dotted above it. A dotted bar is as high as the bar beside it only so that there is something to draw: it is no forecast and has no
  figure. On the last day nothing is dotted. Cards of names (top customers, won and lost, happy and unhappy) have no days, so no dotted bars.
- **The bars show all of it, the words the same days.** "Last month by Dec 10 29" and "8 more, 28%" still count the same days on both
  sides. On the whole company page those figures stand under the number, since its bars are whole too.

| KPI | With Compare |
|---|---|
| Totals, new customers | The pairs above. Money in and money out each have their own |
| What they were about, why, who most comes from | Each row has two bars. The rows are the biggest of either period, so a customer who stopped buying is there. One a system doesn't name says "Not among the biggest", never zero |
| Won and lost, happy and unhappy | Two bars each |
| Checks kept, on time, bought before | "12 of 14", then "9 of 12" for the one before |
| How long it takes | Both, in days |
| Whole company | Each row: its number, the difference, and two flat bars. What is open stays |
| Open work, late bills, dates ahead, cash and others about today | As they are, under **Now**. The app doesn't keep how they stood before |

**What a comparison must not get wrong**

- **Only the same days are compared.** A connected system's total is read by the month, and for two months by the week, so it can't be
  cut at the 10th. While a period is going on such a KPI compares only its finished months, and says how far: "Last quarter by Aug 31". When
  none has finished it shows one bar each, all of last month and this one so far with the rest dotted, without a difference. Last week, Last month and so on compare in full.
- **Not recorded is not zero.** A KPI whose records begin more than a week after the earlier period did is not compared: "Recorded since
  Mar 5". Members are asked for 12 months of history, so for most of them Last year has nothing before it. When that is so for
  every KPI on the page, one line at the top says so instead of one on each card. Such a KPI keeps its usual bars, unless the period
  goes on and the records begin within the one before: then what is recorded of it stands in the chart, and still no difference is said.
- **Nothing yet** stays "Nothing yet", with the figure of the same days before it and no difference.
- **Totals read before their days were over** keep their note, for both sides. Read on the last day counts as whole, with the note.
- **Two currencies** are never added: the drawn one is compared with itself, and the other is shown as it is.
- **Each viewer sees their own.** An employee compares only what they may see, and hidden KPIs stay hidden.

**Steps**

1. `src/shared/kpiPeriods.ts`: `compareSpans(pick, today, yearStarts)` gives the days of both sides and the pairs, capped at the end of a
   shorter month.
2. `src/shared/kpiCount.ts`: `compare` in `CountInput`. Each maker that adds up a period counts both sides with the code it has, and the card
   carries `was`, `pairs` or the reason there is none. Without it a page is what it is today. Cards about today are marked `now`, as
   for a last period.
3. `src/main/kpis.ts`, `src/main/index.ts`, `src/preload/index.ts`, `src/main/doorDesk.ts`, `src/renderer/src/staff/bridge.ts`: a true or false beside the
   period, and in the key under which an employee's page is kept. An earlier period is read as far back as it began.
4. `src/renderer/src/components/kpis/`: Pulse's `Toggle` in `KpisView.tsx`, a `Pairs` chart and two flat bars in `KpiCards.tsx`, the rows in `KpiBoard.tsx`,
   the words in `kpiWords.ts` and `en.json`.
5. `docs/FEATURES.md`, `CHANGELOG.md`, row 25 of `docs/website-changes.md`.

Members do nothing new: no new question and no extra AI use.

**Tests**

- Compare off: every page is the same as before, byte for byte, on the saved made up offices.
- The days of both sides on January 1, March 31 (February has 28), February 29, a Sunday, the last day of a quarter, and with a financial
  year from April. The pairs hold every day once and add up to the number on both sides.
- A sale on the 11th of last month is not compared on the 10th, and is on the 11th.
- A system's month while it goes on: no difference. Two finished months of a quarter: compared, and said how far.
- A month read on the 26th: not compared as whole. Read on its last day: compared, with the note.
- Records that begin halfway, never, or a week after the start. Every KPI without an earlier period: one line.
- Nothing in this period, nothing in the one before, the same in both, 1 against 0, 19 and 20, a jump from $100 to $64,800, two currencies.
- A customer who bought last month and not this month has a row.
- Still to come: on any day of three years all of both periods is drawn once, today is never marked, nothing is on the last day, and a
  February has no 29th to come.
- An employee gets no name, number or row from an area they can't see, on either side.
- The choice is remembered, and a page kept from before the switch is never shown as compared.
- Pictures of every kind of card and the whole company, light, dark and narrow, with a real office's numbers. Read aloud, each pair
  says both figures.

**Not included:** the same month or quarter a year earlier (useful for a seasonal business, and possible once an office has two years), any
two periods of your own choice, and alerts when something falls.

### Smaller fixes, settled in the review

1. The collecting notice is a pill in the header line, beside "Updated today" and Update now, so nothing moves down when it comes or goes. "Still collecting from Ryan", or "from 3 members". On a page with nothing yet it stays a sentence on the page.
2. The period select has no browser border: `line-2` ring, 32 px, own arrow.
3. The department is named once: key, name, and the one agent beside it. Today it is said three times.
4. A tie is not "most": two equal at the top are both named, without a strong color.
5. Rows that stand for many ("missing name", 40 of them) are sorted by how many, and the bar shows how many. The age stands as text.
6. Checks are counted as done or missed in the period, like safety checks, never "Not yet: stock check" for one that runs every day.
7. One date coming up is words, not a line with one dot (one bar is no chart).
8. A name cut to fit ends at a whole word with "…", never "(found t".
9. A title starts with a capital letter, also when it starts with a member's word.
10. Kinds the member named get wording that fits any name: "App rejected: usually 1 day".
11. The (i) stays at the end of a title that wraps.

### States

| Part | Loading | Empty | Error | Partly there |
|---|---|---|---|---|
| A period just begun | As the page | "Nothing yet" with the earlier bars (D5) | As the page | The number so far |
| Whole company | Header and pills at once. For another period, the page before stays until the new one is counted; first time, rows in `line` after 300 ms | "Nothing here yet" line as today | "Couldn't load", Try again, with the last page kept | Pill in the header; a department with nothing has no row |
| Department | The same | Names who it waits for | The same | Pill names the member |
| Update now | Button off, "Asking 3 members" beside it | "Nobody to ask" | Try again | Pill until they answered |

### How it goes for the owner

| Step | Does | Should feel | What carries it |
|---|---|---|---|
| 5 seconds | Opens KPIs | "I see the whole business" | One screen, a color for each department |
| 1 minute | Sees something open or late | "I know where to look" | Open now, oldest first |
| 5 minutes | Opens the department | "I know why" | Main number beside what is open, then the charts |
| Every week | Comes back | "It tells me something" | Tips and lessons, one or two, resting on facts |

### Narrow windows, keyboard, reading aloud

- Under 860 px a row stacks: name, number, columns, open now. The header's status goes on its own line. Cards take the full width.
- A row is one button with a 2 px `indigo` focus ring. Read aloud: "Sales, $48,200 sales this year, 5 open deals. Open Sales". Its columns are hidden from reading, because the department page has them as a table.
- Pills stay 40 px. Hide shows on hover, on focus, and always where there is no hover.
- Color is never the only sign: each department has its name, each bar its figure.

### Not in this round

- Reordering or pinning KPIs by hand: nobody asked, and it is setup (R3).
- Comparing departments with each other or with other businesses (R3, R6).
- Leaving out charts for small counts: the owner chose to keep them all (D2).

### Already there to build on

`countPage` and its cards, `family()` colors, `Columns`, `Bars`, `lookAgainNote`, `InfoTip`, `PixelButton`.

## Implementation Tasks

- [x] **T1 (P1, human: ~1 day / CC: ~20min)**: Whole company as rows. Files: `KpisView.tsx`, new `KpiBoard.tsx`, `kpiCount.ts`, `kpiWords.ts`, `global.css`. Verify: unit tests for number and open now; pictures with 1, 4 and 9 departments, light, dark, narrow
- [x] **T2 (P1, human: ~4h / CC: ~10min)**: Department page: main number beside what is open, charts half width, Good to know. Files: `kpiTiles.ts`, `KpisView.tsx`, `KpiCards.tsx`. Verify: `kpi-view` tests, no empty card in any picture
- [x] **T3 (P1, human: ~2h / CC: ~5min)**: Header line: pill, updated, Update now, period select, department named once. Files: `KpisView.tsx`, `global.css`, `en.json`
- [x] **T4 (P1, human: ~4h / CC: ~10min)**: Wrong or odd sentences (fixes 4 to 10). Files: `kpiCount.ts`, `kpiWords.ts`, `kpiFacts.ts`. Verify: one test each
- [x] **T5 (P2, human: ~2h / CC: ~5min)**: One lesson and one tip once history is in. Files: `kpiRules.ts`. Verify: two tries with real agents, one of them with nothing to say
- [x] **T6 (P2, human: ~2h / CC: ~5min)**: States and reading aloud. Files: `KpisView.tsx`
- [x] **T7 (P2, human: ~1h / CC: ~5min)**: `branding/DESIGN.md` 7.27d, `docs/FEATURES.md`, `CHANGELOG.md`
- [x] **T8 (P1, human: ~4h / CC: ~10min)**: Quarters as bars (D4), on department pages and Whole company, strong color for the picked period. Files: `kpiPeriods.ts`, `kpiCount.ts`, `KpiCards.tsx`, `KpiBoard.tsx`, `kpiWords.ts`, `en.json`. Verify: unit tests for a financial year, January, one quarter only, two quarters, a month read from a connected system; pictures light, dark, narrow
- [x] **T9 (P1, human: ~3h / CC: ~10min)**: "Nothing yet" when a period has just begun (D5). Files: `kpiCount.ts`, `KpiCards.tsx`, `KpiBoard.tsx`, `kpiWords.ts`, `en.json`. Verify: unit tests for the first day of a week, month, quarter and year, one earlier bar, money, nothing in any bar; the page on January 1
- [x] **T10 (P2, human: ~30min / CC: ~3min)**: `branding/DESIGN.md` 7.27d, `docs/FEATURES.md`, `CHANGELOG.md`
- [x] **T11 (P1, human: ~1 day / CC: ~20min)**: This month as its weeks (D6) and weekly totals from connected systems (B10). Files: `kpiPeriods.ts`, `kpiCount.ts`, `kpiRules.ts`, `kpis.ts`, `KpiCards.tsx`, `KpiBoard.tsx`. Verify: weeks add up to the number, a month read without its weeks, one week so far; pictures

## Design Review Completion Summary

| Check | Before | After |
|---|---|---|
| What is seen first | 4 | 9 |
| States | 5 | 8 |
| The owner's way through it | 5 | 8 |
| Generic look | 5: the same card pair over and over | 8: rows with shared months are this page's own |
| Fits the app's design rules | 7 | 9 |
| Narrow, keyboard, reading aloud | 6 | 8 |
| **Overall (the lowest)** | **4** | **8** |

3 decisions by the owner, 11 smaller fixes settled under the owner's standing rule (2026-10-27: decide small choices), 0 deferred, no TODOs.

**Second review, 2026-12-31, the period only:** what is seen first 6 to 9 (bars that were not what was picked), states 3 to 9 (the first day of a period was an empty page), design rules 7 to 9 (the strong color meant two things). The other checks were looked at again in pictures and stand. 2 decisions by the owner (D4, D5), 1 smaller fix settled (the strong color), 0 deferred.

## Approved Mockups

| Screen | Mockup | Notes |
|---|---|---|
| Whole company | `docs/designs/role-kpis-mockup-2.html` | Rows approved by the owner; made up numbers |
| Department | `docs/designs/role-kpis-mockup-2.html?page=marketing` | Charts half width, all kept |

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 0 | none | none |
| Outside Review | none | Independent 2nd opinion | 0 | skipped | The owner keeps outside models for adversarial code review |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 0 | none | none |
| Design Review | `/plan-design-review` | UI/UX gaps | 2 | clean | score: 3/10 → 8/10, 2 decisions; before: 4/10 → 8/10, 3 decisions |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | none | none |

**OUTSIDE COVERAGE:** skipped for design, by the owner's standing rule.
**VERDICT:** DESIGN CLEARED. eng review required.

NO UNRESOLVED DECISIONS

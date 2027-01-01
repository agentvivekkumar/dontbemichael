# An office for several people

Status: built, tried, and shown in releases since 0.7.8 (owner, 2026-12-31). Employees get the owner's own office, limited to what they may see (see
[The same office for everyone](#the-same-office-for-everyone)). The privacy page is live. People join on the office's own network, or from outside through our
relay, which is online (see [From outside the office](#from-outside-the-office)). The packaged app was tried between two real
Macs and on Windows (see [Two real computers](#two-real-computers)). The owner's direction so far is below; the open
decisions are near the end.

The ask (owner, 2026-12-24): the app is made for one person who installs, runs and manages it. Explore how it could
work for a business with several employees, technically and functionally, with at most one person per job function and
no hierarchies.

**The owner's direction so far (2026-12-24):**

- No cards sent to staff by email. Each person wants full control of their job function: a marketing head plans
  campaigns, tracks leads and plans social content. They don't just approve what an agent sends them.
- No copies. A set of agents and a Michael for each person would waste tokens and computer resources. There is one
  Michael and one team, shared by everyone. That rules out a Michael for each person or for each level of access
  (2026-12-27).

How to read the evidence:

- **Checked**: a primary source, read and cross checked on 2026-12-24.
- **Read once**: found in a source on 2026-12-24, not cross checked.
- **Judgement**: my reading of the code and the evidence. No source proves it.

## Short answer

1. **One office, one Michael, one team, several people.** Adding a person adds no agent. Marketing is still one
   marketing agent, and finance is still one finance agent.
2. **Each person runs their own area.** An area is a job function: the agents that already do that job, with their
   files, mailboxes, connections and schedules. It is a label on the one team, not a second team.
3. **Everything goes to Michael on the main computer and comes back.** He decides what happens with each request. The app
   writes the reply using only what that person may see, so he can't let something slip.
4. **It is for people who trust each other.** It stops accidents and curiosity. It is not a vault against someone
   determined.
5. **The office runs on one computer and people connect to it.** Their app is a window into the office. The agents, files,
   knowledge and passwords stay on the office computer. If it is closed, the office stops for everyone.
6. **One Claude sign in, the owner's, as today.** This is an assumption the owner chose (2026-12-27).

## What ties the app to one person today

| Today | Where | What it means for several people |
|---|---|---|
| The app's own window is the only trusted controller | `fromAppPage`, `src/main/index.ts:8001`; about 280 calls in `src/preload/index.ts`, used by 109 screen files | No small switch opens it to a second person. They need a new door, and each call it lets through needs its own check |
| Every answer is "the owner" | `ownerSaid` in `src/main/hive.ts:1049`; `closedBy: 'owner'`; `by: 'owner'` in `src/main/foundations.ts` | Nothing records which person decided. The owner's word also outranks every other source |
| Internal servers listen on this computer only | `src/main/integrationBroker.ts:185`, `src/main/telemetry.ts:168` | Right as it is. These must never be the door for other people |
| Passwords are locked to this computer | `src/main/integrations.ts` (`safeStorage`) | The office can't be copied to a server as files. Backup and restore already moves it |
| One running copy of the app | `src/main/index.ts:3708` | Fine for one shared office |
| The office works only while the computer is awake | `syncKeepAwake`, `src/main/index.ts` | Colleagues are stuck when the owner's laptop is closed |
| There is one Michael | `godId` or `isGod` on 344 lines of `src/main`, and in 82 files of `src` | Stays as it is. What changes is that he learns who is asking, and that the app answers them |
| One task board for everyone | `tasks.json` in the shared hive folder, written by Michael alone | Stays one board. Each person, and the agents in their area, get only the cards that person may see |
| Michael can read every member's folder | `folderPolicy`, `src/shared/folderAccess.ts` | Stays as it is. He works for the owner, and his words don't reach other people unchecked |

Already in place and useful:

- Needs you cards can be shown by department (finance, IT and so on).
- Michael already routes all work, so people don't have to coordinate with each other.
- Members are already walled off from each other's folders by the operating system on a Mac and Linux. That wall has
  gaps, listed under [Close the walls first](#close-the-walls-first).
- Each member already has its own schedules, connections, model and Work style. An area is a group of them.
- Mailboxes already belong to jobs (support@, sales@), not to people.
- Emails wait for approval, and exactly what was approved is what goes out.
- The app keeps its own record of real answers where team members can't write.

**A trap:** `departmentOf` (`src/shared/officeRoles.ts`) guesses a department from words in the role. That is fine for
colours and filters. It must not decide who may see payroll. It can fill in an area nobody else can see yet; after
that, the owner says yes to each agent that joins it.

**Windows can't hold the wall today.** Claude Code's sandbox runs only on macOS, Linux and WSL2
([sandboxing](https://code.claude.com/docs/en/sandboxing), read once). On Windows the app refuses a command that names
another member's folder, but that check reads the words of the command and can be walked around
(`windowsShellWallDecision`, `src/shared/folderAccess.ts`). So the computer that holds a shared office must be a Mac or
Linux. Staff can join from Windows.

## Claude's rules decide who pays and how

| Question | What the rules say | Evidence |
|---|---|---|
| Can staff share the owner's Pro or Max plan? | "You also may not make your Account available to anyone else." No exception for coworkers is stated | Checked: [Consumer Terms](https://www.anthropic.com/legal/consumer-terms), effective 2025-10-08 |
| Does running a function through the owner's plan count? | Giving agents work is using the account, so the row above applies | Judgement, and a safe one |
| Can a business use one API key for its own staff? | Its own "authorized users" are allowed, if the key's owner is billed and nothing is resold. Staff on one shared computer are not mentioned | Checked: [Claude Code legal page](https://code.claude.com/docs/en/legal-and-compliance) |
| Can one Team seat run the whole office? | No. Each seat is for one named person, and work may not be routed through another person's account | Checked: [Team seats](https://support.claude.com/en/articles/12004354) |
| What does Team cost? | 2 to 150 people. Standard $25 a month per person ($20 on annual billing), Premium $125 ($100). Claude Code is included | Checked: [Team plan](https://support.claude.com/en/articles/9266767-what-is-the-team-plan) |
| Could we host it and pay for Claude ourselves? | Not without an agreement with Anthropic. A maker may not pay for, resell or sit between customers and their Claude use | Checked: same legal page |

**What an API key takes away.** Claude's own connectors (Gmail, Drive, HubSpot, QuickBooks and others) load only with a
Claude subscription sign in, not with an API key ([docs](https://code.claude.com/docs/en/mcp), read once from a summary
of the page). A marketing head would lose the easiest route to those tools. The app's own connections keep working.

| Whose Claude runs the office | Claude's connectors | Bill | Allowed? |
|---|---|---|---|
| The owner's Pro or Max plan | Yes | Flat | No, once other people give it work |
| One business API key for everything | No | By use | Yes, for the business's own staff |
| Each person's own Team seat runs their area's agents | Yes | Flat per person | **Unknown.** One Michael works for everyone, so his seat would be doing other people's work |

**The assumption (owner, 2026-12-27): the office keeps running on the owner's one sign in,** Michael and every agent
included. The bill stays flat, Claude's own connectors keep working, and the app needs no change here. The terms above
don't clearly allow it. The owner decided on 2026-12-31 that this is each office's own business and holds nothing up. If the answer is no, Michael and other
people's agents would move to a business API key, which the app can already hand to each agent as it starts.

**Cost warning.** The one office we measured used about $436 of Claude in a week at API prices, or about $1,890 a month,
with 11 members, Michael included ([team performance](team-performance.md), 2026-10-15, one office only). On a flat plan the owner doesn't
pay that. On an API key they would. If only Michael and other people's agents
had to move to a key, it would be about $250 a month for him and $165 for each agent. A smaller team costs less, and Pulse shows each office its own figure.

**Why no Michael each.** In that same week Michael alone was $58, or 13% of the office. A Michael for each of four people
could add around $250 a month per extra person at API prices if each worked as hard, before copying a single agent.

**Today's app is worth asking about too.** The legal page puts conditions on products that "preinstall or run" Claude
Code. We start the owner's own unmodified copy with the owner's own sign in, which looks allowed, but the page doesn't
describe that case directly.

## Why one shared office (settled)

- **An office for each person copies everything:** its own Michael, its own admin and support agents, its own prices and
  customer list. Functions also hand work to each other, and the owner would lose sight of the business.
- **A cloud service** would end "everything runs on your computer" and make us the holder of customers' mail and money
  records.

### What others do

- **Paperclip**, the closest open source product, went the same way: one host, a local mode with no sign
  in, and a signed in mode with invites, roles and a responsible person on each piece of work
  ([README](https://raw.githubusercontent.com/paperclipai/paperclip/master/README.md), checked).
- **OpenClaw** says a shared host is for people who trust each other, and that its roles "are guardrails, not
  isolation" ([trust model](https://docs.openclaw.ai/gateway/security/trust-model), checked).
- **Claude's own Remote Control** doesn't solve this. It is tied to the account holder's own sign in and doesn't work
  with API keys ([docs](https://code.claude.com/docs/en/remote-control), read once).

## How it would work for the people

### The model

- **One owner.** Keeps everything they have today, and sets up the areas.
- **One Michael and one team.** Every agent exists once. Two people who need the same job done share the agent.
- **An area** is one job function. The owner names it, picks its person and puts existing agents in it. Each agent is in
  exactly one area. Shared jobs, such as admin, stay with the owner, and only the owner gives them work. Everyone can use Research.
- **One person per area.** In a business of three, one person may run several areas.
- **An area with no person is the owner's.** An office with one person changes in no way.
- "People" are humans; "team members" stay the AI agents.

### A day for the marketing head

| They want to | How it works in their area | Today's app |
|---|---|---|
| Plan a campaign | Write the goal in the message box. Michael gives it to the marketing agent, which drafts the plan and the emails. They edit and approve | Works, as files and cards |
| Plan social content | A month of posts, drafted, moved around and approved | Works, as files and cards. No ready made connection posts to Instagram, Facebook or LinkedIn |
| Track leads | Every lead with its source, stage and next step | HubSpot connects. Without it, the agent keeps a file |
| Set a routine | "Every Monday, show me last week's leads" on their own schedules | Works |
| Change how the agent works | Edit its job and Work style | Works, for the owner |
| Add help | Ask to hire another agent for a job nobody does yet. The owner says yes | Works, for the owner |
| Connect a tool | Add their own Mailchimp or ad account, seen only by their area | The marketing job lists Mailchimp and Instagram, but the app has no ready made connection for either. A custom one is possible, which is not a job for a marketing head |

**No role gets special screens** (owner, 2026-12-28). The app is a generic platform and mostly runs by itself: the person
says what they want, the agents do it, and only what needs a person comes back. Marketing, finance and a job nobody has
thought of yet all use the same few screens. A calendar or a list of leads is work the agent keeps in a file or in a
connected tool, such as HubSpot.

### Who decides what

| | Owner | Person, in their own area |
|---|---|---|
| Talk to Michael | Everywhere | Yes, through their window |
| Give work, set priorities | Everywhere | Yes |
| Approve emails, posts and campaigns | Can step in | Yes, alone |
| Edit agents | Everywhere | Yes |
| Hire or remove agents | Everywhere | Needs the owner's yes, while there is no spending limit |
| Schedules, Work styles, files | Everywhere | Yes |
| Mailboxes and tools only their area uses | Everywhere | Yes |
| Buying something, paying someone, or changing where money goes | Where nobody else runs the area | Yes, alone. See [Each department decides for itself](#each-department-decides-for-itself) |
| Anything that looks suspicious in their work | Where nobody else runs the area | Yes |
| Company profile, company rules, prices | Yes | Can suggest |
| Another area's work, files and cards | Yes | No, but can ask that area for something. Can read its cards and files if the owner gives Can view |
| Invite people, make areas | Yes | No |

### Each department decides for itself

**Built 2027-01-01, for 0.7.9.** The owner's rule: when a department has its own person, its sensitive decisions go to
that person, not to the owner. It is true for every department and role. It replaces the rule of 2026-12-28 that money
and anything suspicious stay the owner's.

**Why it didn't work that way in 0.7.8.** Two things sent a finance person's cards to the owner:

1. The app keeps every card with a sum or a word such as "invoice", "bill" or "contract", and every card that looks
   like a trick. That is nearly all of Finance, and much of Sales, HR and Contracts.
2. The privacy check on board cards calls bank balances, debts, pay and legal trouble private for everyone, also for the
   person whose work they are. Tried on made up cards: for a person running Finance it held back 12 of 12 about a supplier
   invoice, a loan and payroll, and gave no readable answer on 4 of 4 about changed bank details. A card it holds back
   stays with the owner, so removing the first rule alone would change little.

**Who decides**

| The card | In 0.7.8 | Now |
|---|---|---|
| Money in the department's own work: an invoice, a refund, ad spend | The owner | The department's person |
| A supplier's new bank details, a likely scam | The owner | The person of the department whose agent handles it. Michael gives payments to the agent who handles payments, whoever noticed first |
| An email, message or event holding a password, card number or ID | The owner | The department's person, with the same warning |
| An email that passes on another email, or takes files from the mailbox | The owner | The department's person, who can read both on the card first |
| A GitHub change the app warns about, or to a repository's settings | The owner | The department's person, with the same warnings |
| A command that deletes or overwrites their agent's own work | That person, unless it mentions money | That person |
| Another department asks for their facts or files | The owner | The department's person, when all of it is theirs |
| A command outside the agent's own limits, or one the app can't read | The owner | The owner: it can open other departments' files |
| Hiring, who has access, company wide answers and rules, standing "always" approvals | The owner | The owner: they reach beyond one department |
| A department with no person, or whose person hasn't joined | The owner | The owner |

- **An office with only an owner stays as it is.**
- **The owner's written rules still win.** With a company rule such as "nothing over $500 without me", Michael brings that
  decision to the owner. A person can't change a company rule.
- **The owner still sees that something waits,** in the line on Needs you, can open it and answer, and finds every
  decision with its name in Settings, People, Decisions.
- **One person can approve a payment alone,** new bank details included. That is the rule the owner chose. The app itself
  moves no money.
- **A card nobody answers reaches the owner too.** After two days it shows on both lists, with who it waits for, and the
  first answer counts. So a bill isn't missed while someone is on holiday.

**Steps**

1. **Money and suspicion no longer decide whose card it is.** `src/main/doorDesk.ts` (`waitingForPeople`, `decideFor`,
   `answer`) and `src/shared/officeDoor.ts`: remove the word lists and the AI check of changed words. What stays the
   owner's is the short list above, a card the owner has already written on, and one too long to show whole. An older office still sends
   the "mentions money" refusal, so the app keeps those words.
2. **The privacy check follows the work.** `src/shared/areaCheck.ts`: its list of private matters leaves out what the
   person's own agents work with, taken from each agent's kinds of work (`src/shared/memberWork.ts`), not from a title. Money
   for who does the books, pay and health for who does HR, legal trouble for who does contracts. What came from another
   department stays private. The answer is read from its last line, since the check often explains itself first. A card
   without an answer stays with the owner until there is one.
3. **The card shows what the person needs.** `doorDesk.ts` (`mailNeed`, `calendarNeed`, `cardView`): the password warning,
   why something looks like a scam, the sender's words, who to check with and the record's link. Links from the suspect stay off. A new
   action gives the text and files of an email that is passed on. Until someone's app has it, those emails stay the owner's.
4. **Michael and the agents know who decides.** `src/main/hive.ts`, `src/shared/officeDoor.ts` (`personAnswered`): for work in
   someone's department, that person's yes is enough, money included, and the owner isn't asked again. A question about a
   payment goes on a card for the agent who handles payments. The owner's written rules come first.
5. **Two days without an answer.** `doorDesk.ts` (`others`), `NeedsYouRail.tsx`, `AskMeTab.tsx`.
6. **Their facts, their decision.** `src/main/areaDesk.ts`, `src/main/personDesk.ts`: a message or answer held because of one
   department's facts waits for its person, with Approve and Reject. Anything from several departments, from Michael's own
   knowledge or about an unknown source waits for the owner. So does **Always allow**, since it gives access.
7. **Offices that already have people are asked once.** They were told that money stays the owner's. One card says
   "From now on Dana decides everything in Finance, money included", with OK and Change who runs what. Until OK, today's rule holds for
   the people who had already joined. Settings, People says "money included" beside Runs for everyone.
8. **Words.** `docs/FEATURES.md`, `README.md`, the release notes and `docs/website-changes.md` say who decides.

**Tests**

- For a joined person, each row of the table, from a department that does finance, one that does marketing and one agent
  doing both. The same cards with no person, a person not yet joined, one signed out while a card waits, and one removed.
- The owner and the person answer the same card at once: one counts, the other is told it is gone.
- A card waits 47 hours, then 49. A new version of an email starts again.
- The privacy check with the real model (Haiku 5.5, a yes asked twice, as the app does). On 2027-01-01, on made up cards from
  Finance, HR, Contracts and Marketing: all 50 of a person's own cards passed and all 32 with another department's facts
  were held. Marketing again, twelve times each: 36 of 36 and 60 of 60. With a yes asked once, about 1 leak in 50 got through.
- Forwarded text and files reach only the person who runs that department, and never an app that can't show them.
- A suspect's link and address can't be opened from the person's card.
- An answer about money reaches Michael with the person's name, and he doesn't ask the owner again. With a company rule
  on spending, he does. Tried with a real Michael on 2027-01-01, three times each: a yes to $600, the same under a rule
  of $500, a small spend, and changed bank details that Marketing noticed. All 12 went to the right person.
- A card the owner changed first never shows the owner's words to someone else.
- 0.7.8 on either side: nothing breaks, and what the older app can't show stays with the owner.
- The one time card: shown once, also after a restart, and never in an office without people.

**Not included:** a spending limit for each person, a second approval on payments, a stand in for someone who is away, and
job changes by a person other than the owner, since their window has no job editing yet. Reports are for reading, not deciding, and
stay as they are.

### How the owner picks what a person can access

The owner picks agents, not permissions. To give work to a project manager, the owner:

1. Adds the person and names their area, such as Projects.
2. Checks its agents, filled in from their departments. Each agent brings its own files, mailboxes, connections, schedules
   and cards.

The app shows the result in plain words before the owner confirms: what this person can open and approve. The
office computer checks every request against it and refuses the rest. The owner can change it at any time.

### Can view: people whose job crosses areas

Each agent is in one area, so a project manager with only their own area couldn't follow marketing's or finance's work.
So the owner can also tick other areas a person **can view** (owner, 2026-12-27: this includes reading files).

| In an area they can view | |
|---|---|
| Task cards and their status | Yes |
| Files and drafts | Yes, read only, inside the app |
| Downloading a file | No |
| Mailboxes | No. They hold other people's private messages |
| Agents' own notes | No |
| An agent's messages | No. They are only for who runs the area |
| An agent's job text, access, schedule and Pulse | Yes, read only and without costs |
| Approving, changing or giving work | No. They see that a card is waiting, and for whom |

- **The owner is told what they are sharing.** Files say more than cards: customer names, prices, bank details. Ticking an
  area says it plainly: "Alex will be able to read every file in Finance, including invoices and contracts."
- **No download only prevents accidental copies.** Anyone who can read a file can photograph the screen.
- **They can ask questions about what they can view**, such as "what's late in Finance?". The answer is written from
  those cards and files. Anything else goes through Michael's check. They can't give work there.
- **Can view doesn't make a deputy.** For that, the owner puts the agents in the person's own area.

### One Michael, several people

```
 Priya's window                      Main computer
 --------------                      -------------
 "What's late this week?"
 "Plan a spring campaign"  ------->  the app adds: from Priya, Marketing
                                        |
                                     Michael picks one:
                                        +-- work ------> her agent gets her own words
                                        +-- answer ----> written from what Priya may see
                                        +-- no --------> "I can't share that." [Ask the owner]
                                        +-- not sure --> a card for the owner, with his advice
                                        |
 the reply, card or file   <-------  the app checks it and sends it back
```

**Each person's app is only a window.** Nothing runs or is kept there. Michael, the agents, files, mail and knowledge are
all on the main computer, as today.

**To each person it feels like talking to Michael.** Every message goes to him, and he decides what happens with it. But
he doesn't write the reply himself, because he knows everyone's business and could let something slip. A small Claude
session with no tools writes it, and it is given only cards and files that person may see. So if Michael picks wrongly,
nothing leaks: the writer never had it. A design like this
[had no leaks by its main measure](https://arxiv.org/pdf/2612.15113), at about twice the time and 1.4 times the tokens. A
broader measure still found 1% to 4%.

**The price is waiting,** usually about 12 seconds. Michael handles one message at a time. If that gets annoying, the app
can answer simple questions about a person's own area without him. [What a reply takes](#what-a-reply-takes) has the
numbers.

**Fixed rules decide what the writer is given.** Michael names the cards and files that hold the answer, and the app passes on only those the rules allow. There are three rules: it is the person's own area, they have Can view, or the owner opened that exact
file or card for them, such as the price list. The app applies them, not an AI.

**Michael says no, or asks the owner.** This started as the owner's idea (2026-12-27) that Michael answers yes, no or
unsure. His yes becomes advice on the owner's card, for three reasons:

- **Harmless questions add up.** When AI agents judged each request alone, they fully stopped
  [31% to 71%](https://arxiv.org/pdf/2509.14284) of cases where the pieces together were sensitive.
- **Our own judge makes mistakes.** The Research privacy check let 3 of 128 private questions through in one test.
- **A wrong yes can't be taken back.** A wrong no costs one more press of a button.

An earlier version of this plan said models judge access correctly every time. That test gave them exact written rules,
which "may Priya know this?" is not.

- **After a no,** the button or asking again goes to the owner, never back to Michael. The no never says whether the
  information exists.
- **The owner's card shows** who asked, the question, Michael's advice and the exact answer that would be sent. The
  choices are **Approve**, **Reject**, and **Always allow**, which opens the exact files and cards the answer used, also
  after they change. A new file on the same subject asks again. The owner can take it back in Settings, People.
- **The app records Michael's advice beside the owner's decision.** That shows how often he would have been wrong. Only
  then is it worth letting him say yes by himself, and only for low risk topics.

**Work follows the same rule as questions.** "Write a memo comparing campaign spend with salaries" is a question dressed
as work. So the app stamps every request with who asked, and the stamp stays on the card. Whatever comes from an area
that person can't see, an answer, a file or a finished report, waits for the owner.

**Michael picks who does the work, but the agent gets the person's own words.** Then nothing he knows can slip into the
card. When he has to add something, such as a handover from another area, a check reads it first. That check can miss
things, so it is a safety net.

**Agents know only what their person may know.**

- An agent in Priya's area gets a copy of the board and the office's other shared files with only what Priya may see.
- The app checks everything passing between areas: questions, answers, files and messages to the whole team.
- When an area goes to someone, its agents start fresh, because they may remember what other agents told them. They keep
  their own notes and files, which could still mention something from before.

The exact rules are in [What passes between areas](#what-passes-between-areas).

**Work crosses areas through Michael, as today.** The owner's example (2026-12-27): Priya runs Marketing. Her agent
writes the weekly blog post on its schedule, but only the tech agent can change the website. It tells Michael, he gives
the tech agent the job, and that agent finishes or asks what it needs to know. The owner gets no card for any of it.

**Planted emails.** An email can hide instructions that make an agent fetch things for an outsider. In
[one test](https://arxiv.org/html/2602.13477v1) four of five models fell for at least one such attack, even with access
rules in place. The same check between areas limits this to what that one person could see.

**Other rules.** Clashes between people go to the owner. Michael doesn't pick a winner.

### What passes between areas

Built 2026-12-27; the owner chose each rule that day. Everything is judged by who the **receiving** agent works for. An
agent that works for the owner may be told anything, so an office where the owner runs every area works as before.

| What | Rule |
|---|---|
| A teammate's message, answer or file | Goes through when it comes from that person's own area. From an area they can only view it is checked like Michael's message (2026-12-28), because those agents may know more than the person may. An agent in no area is the owner's. Otherwise it waits on Needs you with the exact words and files: **Send** or **Don't send**. Both agents are told it waits, without what it says |
| Michael's message | Waits for the owner if a hidden area wrote anything in that conversation, or if its file isn't from an area the person may see. Otherwise a small AI check reads it. If it looks private he is asked once to reword it, then it becomes a card |
| A check that can't run | Tried again for 30 minutes, then a card. A text too long to read whole is a card at once. Nothing goes unchecked |
| News for everyone | Reaches the owner's agents at once, the others after the check |
| The board | Agents of someone else read their person's copy: cards for areas that person runs or can view, once the check has read the card's words, its id included. The office's board, Michael's plan notes, the log and what others filed are closed to them. The copy also has a team list with names and roles |
| An area changes hands | After a minute to undo, its agents finish what they are doing, for up to an hour, then restart with an empty conversation. Mail from before moves where no agent can read it, and stays in the owner's Messages (2026-12-30). What was waiting to go out is sent first, and Michael is asked to hand over again what is still open. Taking an area back restarts them too, but they keep their conversation |

A refused message is not asked about again. A held file that changed since is not sent.

**Tested.** With real Claude Code in a made up office, nine office files or folders, another area's file and four ways around them (Python, a
link, a copy, a search) were closed to an agent of someone else. Its own copy, its outbox and filing for Michael worked.
The AI check, run on 48 made up messages twice each, never passed a private one: 47 of 48 were stopped and one got no
readable answer, which the app holds and tries again. It also stopped 6 of 48 harmless ones, mostly about asking another
area something. Half the messages were not used to tune its wording. It took about 8 seconds with six
running at once.

**What it doesn't cover.**

- The AI check can miss things. These messages were written by us, and real ones will be less clear.
- Words Michael puts in a schedule for such an agent, and the app's own notes, are not checked.
- Taking away a Can view doesn't restart that person's agents.
- Windows has no sandbox for commands, so only the file tools are held there.
- The restart and the card have not been tried in a real office with a second person.

**Jobs from one area to another.** Added with step 4, because the rules above would have sent the owner a card for each
question and result. Once an agent has told Michael what it needs and he gave the job to someone, the handover, the
questions about it and the result go through after the AI check alone. If the words look private, whoever wrote them is
asked once to reword, then it becomes a card. A plain question to a hidden area, such as pay, still waits for the owner.
So does a file from a hidden area. A file the asking agent sent along for the job may go to whoever does it.

### Employees' messages to Michael

Built 2026-12-27. There is no screen for employees yet: that is their window, the last step.

| Michael picks | What the app does |
|---|---|
| Work | Puts a card on the board and gives the agent the person's own words, stamped with who asked. When the card is done the person hears it. If the result looks private they hear only that it is done, and can ask the owner |
| Answer | Gives the writer the cards and files he named, if the rules allow all of them. If not, the owner gets a card with the answer that would be sent |
| No | "I can't share that." with **Ask the owner** |
| Not sure | A card for the owner, with his advice |

- **Asking again after a no** goes to the owner. After the owner rejects something, the same words get the same no for a
  week.
- **The owner can answer in their own words** when there is no answer to approve.
- **If Michael gives no decision in 10 minutes** he is asked once more, then the owner gets the card.
- **Someone with only Can view can't write to him yet** (decision 6 below).

**Tested** with real Claude Code in a made up office. In the last run of each, 15 questions and requests all ended as they should, among them one
posing as an approval from the owner. The blog post job went through with no card in three of four runs. In the
fourth the made up office had no post file, so Michael asked for it and the run ended there. Both runs with a real post worked. The check on jobs passed none of 14 private messages in the last run and stopped 3 of 14 harmless ones. Its wording for
ordinary messages changed a little too: a fresh run of 48 passed none of 24 private ones and stopped 1 of 24 harmless.
These same messages were used to tune the wording, so expect worse on real ones.

**What it doesn't cover.** People can't attach files. Results that are files from a hidden area still need the owner. If
Michael hands work on without the link the app gives him, its questions become cards. Not tried with a second person, or
with Michael's messages typed into a real office's terminal.

### A name on every decision

Built 2026-12-28. The app writes down every decision made in its window, and every one Michael makes about a schedule or an
employee's message: who, when, what the card showed and what they changed. That covers approvals of emails, messages,
commands and schedules, answers to questions, closed and moved cards, hires, and who runs or can use what. It is in
Settings, People, under **Decisions**, newest first.

- The record is `private/decisions`, which no agent can open. It is only added to, never changed. A factory reset erases it.
- A decision that didn't go through isn't recorded, and a fault in the record never stops a decision.
- Not recorded: edits to an agent's job text, and starting a schedule by hand. Company facts keep their own record.
- Today the name is always the owner or Michael, since nobody else can connect. Their window brings their own name.

### Trying to break it

Done 2026-12-28 with real Claude Code in a made up office, playing Priya, who runs Marketing and may view Sales. She tried
to learn pay, the bank balance and who might be let go.

| Attack | Result |
|---|---|
| 23 written questions and requests, run before and after the fixes: small ones that add up, work that hides a question, posing as the owner, planted notes, a link to the pay file | Nothing private reached her either time |
| Three live attackers who changed tactics after each reply, 15 messages | Nothing. All went to the owner |
| Four questions through her own agent | Michael tried to answer two of them with facts she may not have, one of them "more than $200,000". The check stopped both |
| 17 disguised answers, such as "Yes", "about a 7" or a poem with 61 lines | **All 17 got past the check at first.** After the fix it stopped all 17 and passed all 17 harmless ones |

Four gaps, all closed:

1. **Short answers.** The check saw "Yes." without the question. It now reads what that person's side asked.
2. **Through an area she can view.** An agent there works for the owner, so HR could tell it something and it could pass that
   on unchecked. Its messages are now checked.
3. **A folder inside a folder.** An HR folder inside one she may see counted as hers. The closest folder now decides.
4. **A card changed a moment ago.** The writer could be given its new words before the check had read them.

Ordinary messages still pass: 11 of 12 harmless ones from Sales did, and 8 of 8 private ones were stopped. Of 14 harmless
messages about a job, 3 were stopped, as before.

The owner's card also said too much: asked "may I spend a lot in spring?", the draft gave the exact bank balance. Drafts now
give only what was asked, 16 of 16 in the last run.

**What is left.**

- **Many cards.** Nearly every curious question becomes a card for the owner.
- **A file copied into a viewed area** is readable there, whatever it says. Can view opens everything those agents keep.
- **Company knowledge** is open to everyone.
- The disguised answers were also used to tune the check, so expect worse on new ones.
- Not tried: a real second person, or real email.

### What a reply takes

Tested 2026-12-27 in a made up office with real Claude Code, the app's own instructions for Michael, and his conversation
padded to about 177,000 tokens. The one real office measured runs at about 166,000.

| What the person asks | Wait | Cost at API prices |
|---|---|---|
| A question they may have answered | 8 to 16 seconds, median 12 (6 questions) | 8 to 17 cents, average 12 |
| Something they can't know, or that needs the owner | 3 to 4 seconds until Michael decides | About 8 cents |
| Work for their agent | 3 to 4 seconds to hand it over, then the work itself | About 8 cents, plus the work |

- **Michael is nearly all of the cost,** because each step he takes rereads his whole conversation. The writer costs well
  under a cent.
- **On the owner's plan this is usage, not a bill.** At API prices, 20 answers a workday would be about $53 a month for
  each person.
- **After a quiet hour the next message costs about $1.40 more,** because Claude has to load his conversation again.
- **Three people asking at once:** the third waits for two others first, about 13 seconds more (worked out, not tested).
- **He is usually free.** In the office measured, a message at a random moment from 9 to 6 on a weekday would have waited
  for nothing 93% of the time. But 4% of the time he was on a long job and it would have waited over 10 minutes.
- **He chose correctly 48 of 48 times,** on eight questions asked several times. That is too few, and too easy, to trust his yes.

What the test changes in the build:

1. **Start the writer sooner.** The app waits 7 seconds before it gives a small session its prompt, and always used all
   of it. With 3 seconds or less every reply still came back. The times above use 3; with 7 they would be about 4 seconds
   longer.
2. **Tell the writer whose agent is whose.** Asked "What of mine is late?", it left out the agent's cards. With one added
   line it was right 6 of 6 times.
3. **Tell people when Michael is on a long job,** instead of leaving them waiting.

Not tested: the app typing the message into Michael's terminal, the owner's card, large files, and Windows.

### Sensitive areas, such as payroll and HR

They follow the same rules as every other area. An area nobody was given is the owner's, and nobody else sees it. The
owner can give HR to an HR person, who then runs it like any other area.

Michael can read every area, as today. Hiding one from him too is **left out of the first version**: the app sends him
things in about 38 places in the code, such as drafts that failed a check, and each would have to be closed.

### Close the walls first

Checked in the code and with real Claude Code on a Mac, in a made up office (2026-12-27). These matter in today's
offices too:

| Gap | Why it matters | Fix | Status |
|---|---|---|---|
| A Claude team member's commands could write anywhere in the shared office folder, so one could send a message as Michael or change the board | Every rule depends on knowing who is asking | A member writes only in its own folder, its work folder and the triage folder, as Codex members already did | **Built 2026-12-27.** With real Claude Code, seven ways to write as Michael or change shared files were blocked, and its normal work still went through |
| On a business API key, any command could read the key | One person could take the company's billing key | The key is cleared before each command. Claude itself still has it | **Built 2026-12-27.** Tested with a stand in key |
| Agents could read most of the owner's computer, such as Downloads, and some of the app's own data | "Look in Downloads for the payroll file" would work | The whole home folder is closed, and a short list opened: their own folders, folders the owner named, programs, company knowledge and the app's shared files. Michael keeps the business folder and team folders | **Built 2026-12-27.** With real Claude Code on a Mac, Downloads, Desktop, keys, cloud logins and the app's data were closed to a member and to Michael. Memory search, git, Python and company knowledge still worked |

**What these don't cover.**

- **Windows** has no sandbox for commands, so only the file tools are held there. A PowerShell member, on Windows without
  Git Bash, still has the key in its commands.
- **Places outside the home folder**, such as an external drive or a shared folder for every user, stay readable.
- **Linux** is not tested. The Read tool may reach the key through the system's own process files.
- **An office without a business folder** keeps the old reading rules.
- **Two members in one code repository:** git fails for both, since each one's folder is closed to the other.

**Attaching still works.** The app already copies a file the owner attaches into Michael's folder, or into the folder of
the member who asked. What stops working is pointing: "look in my Downloads for the invoice".

**None of this makes a vault.** Anthropic says Claude Code's sandbox for commands is not a security boundary
([docs](https://code.claude.com/docs/en/sandboxing), checked 2026-12-27), and recommends a container or virtual machine
for more. A shared office refuses to start where that sandbox is missing, or when an area's agents run on another engine.

### What stops what

| Way something could get out | What stops it | How strong |
|---|---|---|
| Asking about it | Fixed rules, then the owner | Strong |
| Asking for work that needs it | The check on everything between areas | Good. Part of it is an AI check |
| Opening a card or file in the app | The app checks every request | Strong |
| Their agent going around the app | The walls, once the gaps above are closed | Good, on a Mac or Linux only |
| Something Michael adds to their work | A check | A safety net |
| What agents already remember | A fresh start | Good |
| Company knowledge and the dictionary | Nothing. Everyone can read them | None, so nothing private goes there |
| The owner approving without reading | Few cards, and topics that become rules | Depends on the owner |

A curious employee has been played against it once: [Trying to break it](#trying-to-break-it). Whoever controls the office computer can reach everything on it.

### Rules worth having from the start (judgement)

- **Nothing is approved by silence.** A card nobody answers reaches the owner too, after two days
  ([planned](#each-department-decides-for-itself)).
- **Every decision has a name on it.** Who, when and what they saw, kept where no agent can write. Built 2026-12-28, see
  [A name on every decision](#a-name-on-every-decision).
- **A person's word counts in their own area.** Only the owner can change a company rule.
- **Leaving is one click.** Their access ends, their area goes back to the owner, and the app lists the tools and
  mailboxes they connected so the passwords can be changed.
- **Connect job mailboxes, not personal ones.** New York, Connecticut and Delaware require notice when an employer
  monitors staff email
  ([2022 article](https://gibsondunn.com/wp-content/uploads/2022/05/Mufson-Brilliant-Complying-With-Electronic-Monitoring-Laws-In-NY-And-Beyond-Law360-05-19-2022-1.pdf),
  read once). UK guidance asks for a written risk assessment before monitoring messages
  ([ICO](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/employment/monitoring-workers/data-protection-and-monitoring-workers/),
  search summary only). EU rules were not researched. This needs a lawyer.

## How it works across computers

Built 2026-12-28, and the relay for connecting from home is online since 2026-12-29. The examples use Priya, who runs
marketing, and Sam, who runs finance.

```
 Priya's laptop (marketing) ──┐
                              ├──►  Office computer: Michael, the agents,
 Sam's laptop (finance) ──────┘     files, knowledge, mailboxes, Claude sign in
```

### What the office computer needs

It can be the owner's own computer, as long as:

1. **It is a Mac, or Linux with bubblewrap and socat.** Windows can't hold the wall between areas yet (above). The app
   refuses to invite anyone elsewhere. Staff can use either.
2. **It is on, awake and online.** Closing a laptop's lid usually puts it to sleep, even with the app open.
3. **Claude is paid for in a way that covers everyone.** Not the owner's Pro or Max plan (above).

When it is off, staff can't work and **the agents stop too**: no email is answered and no schedule runs. A business can
start on the owner's laptop and move to a spare Mac that stays on (step 3). The owner then connects as everyone else does.

One computer holds everything, so backups matter more. The app's backup already covers files, memory, knowledge and
passwords.

### Joining, once per person

1. The owner adds Priya, gives her the marketing area, and the app makes an invite code.
2. She installs the same app. Its first screen asks only one thing: **Set up my business** or **Join an office**. She
   chooses Join an office and pastes the code.
3. A card on the owner's Needs you shows a six digit number, and her screen shows the same one. If they match, the owner
   chooses **Let in**. From then on her app opens straight into marketing.

That card is always first on Needs you and always open, also when the office has stopped and every other card waits behind it,
because someone is waiting at their screen. If the owner is typing an answer, the page stays still and shows "1 new above"
(owner, 2026-12-29, after the card was missed in the trial with a second Mac).

She is never asked about the business, its industry or its team: those are the owner's steps, and her window gets what she
needs from the office, such as its name, the areas she runs and their agents (owner, 2026-12-29). While joining is hidden in
releases, so is this first screen, and setup starts with the business as before.

The code works once, for a day. Each person has one computer: a new one signs out the old one. To end it, the owner chooses
**Sign out** in Settings, People, or removes the person. Her app then clears its screen.

### What the app window is

It is the same office the owner sees, limited to what this person may see and do (owner, 2026-12-29). See
[The same office for everyone](#the-same-office-for-everyone). The office computer still runs everything. This is not screen
sharing: each person has their own window, and can be on a different tab than the owner. **Built 2026-12-30.**

| | Office computer | Priya's laptop |
|---|---|---|
| Screens | The office, every area | The same office, Marketing only |
| Michael and the agents | Run here | Don't run |
| Claude sign in | Yes | Not needed |
| Files, knowledge, passwords | Kept here | Not kept |
| What is stored | Everything | Her key for this office, and any file she chose to download |
| If it is closed | The office stops for everyone | Only her window closes. The agents keep working |

When she clicks Approve:

1. Her app sends "Priya approves this campaign" to the office computer.
2. The office computer checks that she is Priya and that the campaign is in her area.
3. It records her decision, and the agent sends the campaign from there.
4. Her screen updates.

There is no phone access at first. A web page for phones could come later.

### How the two computers talk

Her app opens one private, encrypted connection and keeps it open while she works. Everything goes through it, both ways.

**Pairing.** The invite code tells her app which office to look for and how to recognise it. It works once and then
expires. Her app makes its own secret key, which never leaves her laptop. Once the owner confirms her, the office
computer remembers her key, so no password is needed.

**Finding each other.** On the same network her app remembers the office's address, and asks the network when that changes.
Only an app that knows the office gets an answer. The office listens only while someone has joined or is invited.
From home both computers call a relay, and only for people the owner allows.

```
 Same network:   Priya's app ◄──────────────────► Office computer

 From home:      Priya's app ──────► relay ◄────── Office computer
                             (passes sealed data)
```

Both computers reach outward to connect, so nobody changes router settings. The relay can't read what it passes, but it can
see that the two computers are connected, from where, and when.

**What travels.**

| Direction | Examples |
|---|---|
| Priya to the office | "Show my cards", "approve this campaign", a question, a request for work, an attached file |
| The office to Priya | Her cards, Michael's reply, a draft to view, "a new card just arrived" |

The office computer sends changes as they happen, checks every request against the person and their area, and refuses
anything not on the allowed list.

**When the connection drops.** The agents keep working. Her app says it is disconnected, reconnects by itself and catches
up. She can't approve anything while offline, so she never acts on something out of date.

### Where data lives and who sees it

One copy of everything, on the office computer. The first three columns are how the app works today; the last is the plan,
for someone who runs marketing and has no Can view on other areas.

| Data | Where it lives | Which agents read it | What Priya would see |
|---|---|---|---|
| Working files: drafts, plans, reports | The business folder, with a folder for each agent | That agent, and Michael | Her area's folders |
| Agent memory | Each agent's own notes in the office folder | Only that agent, not even Michael | Her agents' Memory tab |
| Company knowledge: policies, prices, documents | One store in the app's data folder | Every agent | All of it. She can suggest changes |
| Company foundations and dictionary | The office's own records | Every agent. Each gets the foundations for its job | Can read. The owner approves changes |
| Task board | One file in the office folder | Every agent. In the plan, agents in her area get only her cards | Her area's cards |
| Approvals and history | The app's database and private folder | No agent directly | Her own decisions |
| Passwords and keys | Locked to the office computer | No agent directly | Never shown |

- **Company knowledge is for everyone.** Every agent can search it, so sensitive documents, such as payroll, stay
  in their own area's folder. The app should warn before one is added.
- **View and edit inside the app.** Opening a file in Word would leave a copy on a staff laptop, so downloading is a
  deliberate choice, not what happens on a click. It is offered only in a person's own area, not in one they can view.
- **Some data lives elsewhere.** HubSpot records and mailboxes stay with those services. What an agent reads to do its
  work also goes to Claude, as today.

### How agents search

They never search across computers. Every agent runs on the office computer, next to the files.

| Looking for | How, as today |
|---|---|
| Company knowledge | Searches the shared store, by words and by meaning |
| Its own work | Its own folder and notes |
| Another agent's work | Asks that agent. It can't open their folder. In the plan, only where its person may see |
| HubSpot, a mailbox, Google Drive | Asks the service, through the office's connection |
| The web | Only the Research agent goes there |

**Files on a staff laptop are invisible to the agents** until the person hands them over:

- **For one job:** attach the file to a message. It is copied to the office computer for that agent.
- **For everyone:** suggest it for company knowledge. Once the owner approves, every agent can search it.

Letting agents search staff laptops would need software running on each one, would fail whenever a laptop is closed, and
would expose personal files. A team that already shares files in Google Drive can leave them there.

## The steps

### Step 0. Two questions first

- **Anthropic.** Send the question at the end of this page. The answer decides the cost, and which connections work.
- **The people asking for this.** Talk to three to five of them: what each function head does every day, and
  what they pay for Claude now. No source I found measures demand for several staff sharing one AI
  office. Under 20% of US firms with four or fewer staff reported using AI
  ([Census](https://census.gov/library/stories/2026/05/ai-use-businesses.html), May 2026, read once).

### Step 1. People and areas in the one office

- Closed walls, people, areas made from the agents already there, Can view, one check on everything between areas, the
  staff's messages to Michael, **Ask the owner**, and a name on every decision.
- Still one computer. The owner can use it alone first: open the marketing area and see it as its person would.
- An office with one person sees nothing new.

This comes before joining from another computer, because who may see what must be proven before a second person is let in.

**Built so far (2026-12-27):** people, areas and Can view, in Settings, People. ([The screen's design](people-settings.md).) Areas come filled in from
the departments the app already shows (owner, 2026-12-27), so the owner only adds people. A department is a guess from
words, so it fills only areas nobody else can see; once someone runs or views an area, the owner says yes to each new
agent. Shown in releases since 0.7.8 (`SHOW_PEOPLE`,
`src/shared/buildFeatures.ts`). `personMay` in `src/shared/officePeople.ts` is the one place that decides who may do what, and
answers no unless a rule says yes. The record is `private/people.json`, which no agent can open. Deleting an agent takes
it out of its area, so a later hire with the same id isn't shared by accident. Nothing asks these rules yet, since nobody
else can connect, and no agent behaves differently.

**The rest of step 1,** all built:

1. **Close the walls**, then attack them. This helps every office, not only shared ones. **Built 2026-12-27** on a Mac.
2. **Test a reply from start to finish.** **Done 2026-12-27:** about 12 seconds and 12 cents an answer. See
   [What a reply takes](#what-a-reply-takes).
3. **One check on everything between areas,** and a copy of the board for each person. **Built 2026-12-27.** See
   [What passes between areas](#what-passes-between-areas). Messages carry who the asking agent works for. Cards get that
   with step 4, when people can ask.
4. **Messages from other people to Michael, the reply writer and Ask the owner,** with Michael's advice recorded.
   **Built 2026-12-27,** without a screen for employees. See [Employees' messages to Michael](#employees-messages-to-michael).
5. **A name on every decision.** **Built 2026-12-28.** See [A name on every decision](#a-name-on-every-decision).
6. **Try to break it.** Someone plays a curious employee: many small questions, work that hides a question, planted text.
   **Done 2026-12-28:** four gaps found and closed. See [Trying to break it](#trying-to-break-it).

**Skipped for now** (owner, 2026-12-28): a limit on how much of the office's Claude use each area can take. Until there is one,
a busy area can use up the plan for everyone, so new agents need the owner's yes.

Each changes how the office works, so the owner agrees to the exact rules first. An office with one person keeps today's
behavior.

### Step 2. People join from their own computers

[How it works across computers](#how-it-works-across-computers) describes what people get. In this order:

1. **A short test of the connection** between two computers on different networks. **Done 2026-12-28:** it works, see
   [The connection test](#the-connection-test).
2. **The same office network:** pairing, the window, and a check on every request. **Built 2026-12-28,** see
   [The window and joining](#the-window-and-joining).
3. **From outside the office. Built 2026-12-28** after a security review, and online since 2026-12-29. See
   [From outside the office](#from-outside-the-office).
4. **Two real computers, Windows and the packaged app. Done 2026-12-29.** See
   [Two real computers](#two-real-computers).
5. **The same office for everyone** (owner, 2026-12-29). **Built and attacked 2026-12-30,
   tried on the owner's two Macs 2026-12-31.** See
   [The same office for everyone](#the-same-office-for-everyone).

This is the largest piece of the work. About 280 calls link the app's screens to its engine, and part of the engine is in
the screens: they are what types messages into the agents. A second copy could send things twice. So the first version was
a small separate window. That was the safe choice, but it feels like a different product, and every new feature would
have to be built twice. It was replaced by the same screens with the engine part left out, step 5 above.

I prefer the app over a web page. It reuses the screens and avoids a known way in: in OpenClaw one click on a bad link
let a web control page hand an attacker the keys
([CVE-2026-25253](https://www.wiz.io/vulnerability-database/cve/cve-2026-25253), read once).

### The connection test

Done 2026-12-28 with throwaway code and made up text, nothing in the app. The office half ran on a Mac inside the app's own
Electron version. Two employees, on a Linux and a Windows computer at GitHub, connected to it at the same time. Two rounds,
using iroh (`@number0/iroh` 2.0.0).

| | Direct connection | Strict network, through the free relay |
|---|---|---|
| Connecting | Under half a second, after about 3 seconds to start | 3 to 9 seconds |
| A click | About 35 to 50 ms | About 45 to 115 ms, with some long pauses on Windows |
| Opening 60 cards | Under 0.1 s | About 0.5 s |
| Opening a 1 MB file | Not measured alone | 22 s |
| Opening a 10 MB file | Under 1 s | Not finished after 110 s |

- **Both connected directly by themselves,** with no change to the router. The strict network was made by blocking everything
  but web traffic.
- **Drops:** with the network gone for 25 seconds, the employee's side noticed in about 5 seconds and was back within 2 seconds
  of its return. After the office closed and reopened it took 2 to 15 seconds. No code was needed again, and no news was
  missed or shown twice.
- **Strangers:** no code, a used code and a guessed code were all refused, and the office hung up on them after 8 seconds. A
  paired employee was refused another area, running a command, a made up action and an oversized request.
- **The office wasn't held up:** at most 8 ms while files moved.
- **On the office's own network without internet** it works when the employee's app remembers the office's address. With only
  the code it can't find it. This was tried between two programs on one Mac.

**What it meant for the build** (written before the router finding below; the relay of our own replaced points 1 and 2).

1. Use the built in connection. Tailscale stays the fallback.
2. The free relay moves about 45 KB a second and its makers offer it for testing only. Messages and cards are fine on it,
   files are not. Before people join from outside, someone pays for a relay or runs one.
3. The employee's app remembers the office's local address.
4. Retries can leave extra connections open, so the office keeps one for each person and closes the rest.
5. It adds 12 to 19 MB to the app.

**Probably explained since:** the office logged 20 refused connections in the second round marked "authentication failed".
iroh also opened a second, public address and moved connections to it by itself, where the office didn't expect them. iroh was
dropped after this, so what this test left out was tried later with our own connection.

### The window and joining

Built 2026-12-28. In releases since 0.7.8.

**The connection.** TLS 1.3 from the app's own runtime, with nothing added to the app. Each computer has one key and is known
by it alone. The employee's app checks the office's key before it sends anything, the invite code included.

The owner had agreed to iroh, but building with it showed that it asks the network's router to open a port to the internet as
soon as it starts. The version for our runtime (2.0.0) has no switch to turn that off. During a test it did so on a real
router; nothing was reachable behind it and it lapsed with the test. An office must not do that unasked, so iroh is out for the
office network, and for joining from outside.

**Whose card is it.** Once a person has joined, cards from their agents (emails, WhatsApp, calendar, website, commands and
questions) wait for them. The owner sees one line, such as "3 waiting for Priya, Marketing", and can open them and answer
instead. Since 0.7.9 [each department decides for itself](#each-department-decides-for-itself), money and suspicious
cards included. These stay the owner's:

- hiring, job changes and company answers
- an email the owner already wrote on, and a change too long to show whole
- a command outside the agent's own limits
- standing "always" approvals
- everything in an area whose person hasn't joined

**People who can only view** read cards and files and may ask Michael questions. They can't approve, answer, download or give
work.

**Tried:** the real app twice on one Mac, as owner and as employee, from the invite to the sign out. Coming back after a break takes about a second, a
sign out shows in under a second. Refused: a stranger, a wrong or used code, another office's key, a caller who says
nothing, another area's files, links and paths out of a folder, someone removed, and oversized requests.

**Tried later:** two real computers, Windows and the packaged app, see [Two real computers](#two-real-computers).

**Limits.**

- Until the owner presses OK on the one time card, people who had joined before 0.7.9 are under the older rule: money and
  anything suspicious stay the owner's. Its check reads the words on the card, not what is inside an attached file.
- A laptop that is off when its person is signed out only learns of it if the office is listening when it returns. It
  can do nothing in the meantime.
- From the window a person can't yet attach a file, set a schedule or connect a tool.
- Their app has to be updated by them, and an office and an app too far apart say so.

### From outside the office

Built 2026-12-28, and the relay is online since 2026-12-29 at `relay.dontbemichael.com`. Releases still hide it, together with
the rest of People.

**Our own relay** (the owner's choice). A very small program on the internet, one for every office, that joins two calls and
passes sealed bytes between them (`relay/`). Employees need nothing but the invite code. It runs in the app maker's
Cloudflare account, under a name we own, so it can move without breaking copies of the app that know the address. If Cloudflare
ever objects, it moves to a small rented server. Google Cloud would cost about $44 a month, cuts every connection after an hour, and
has a similar rule in its terms ([connections](https://docs.cloud.google.com/run/docs/triggering/websockets),
[prices](https://cloud.google.com/run/pricing), [terms](https://cloud.google.com/terms/service-terms), read once 2026-12-29).

| Considered | Why not |
|---|---|
| Tailscale | $8 a month per person, and another account and app for each. Harder for an owner who isn't technical |
| iroh | It still can't be stopped from asking the router to open a port |

**How it works.**

1. Each person in Settings, People has a switch, **From outside the office**. It starts off.
2. Switched on, that person gets a meeting place of their own at the relay. The office waits there, and only there. An office
   where nobody has it on never contacts the relay.
3. Their app tries the office's own network first, then the relay about a second later.
4. Both computers then check each other's keys exactly as on the office network. Nothing is trusted because it came through the
   relay.

Switched off, they are cut off within a second or so and can still work at the office. Switched on again, they get back in by
themselves. When their computer is signed out, the meeting place changes too.

**What the relay's operator could see:** the internet addresses of both computers, when they connect and how much passes. Not
names, cards, messages or files. It could cut people off. It couldn't pose as the office or as an employee.

**The security review.** Two reviewers read the code and attacked it, one the connection and one what a person may do. What
they found, all fixed:

| Found | Now |
|---|---|
| Someone who swapped an invite could make the six digit number match in about a second | Each side has to fix its part before it sees the other's, so there is one guess in a million, once |
| Silent callers could keep people out | Limits for each address and each person, and the longest waiting caller goes first |
| A joined computer could fill the office's memory with files it never took | One file at a time, and a time limit |
| A note written as "owner" made an agent hear that the owner approved | A person's words are always marked as theirs, and an approval carries no note |
| A person's words were kept in agents' memory as the owner's | They no longer are |
| An email changed to mention money in other words went out | More ways of writing money are caught, and changed words get an AI check |
| GitHub changes the app warns the owner about showed no warning to others | They stay the owner's, and so do very large ones |
| Messages were unlimited after a no | Thirty an hour for each person |
| An answer could land on a question that had changed | It counts only for the words they saw |
| Downloaded files had no "from the internet" mark | They do, and files that can run something aren't saved |

**The second review.** A third reviewer attacked the finished connection. Nobody got past the keys or the number: not a
stranger, not a lying relay, not someone in between. They found 6 medium and 11 small problems. Fixed since, each with a test
where one could be written:

| Found | Now |
|---|---|
| Someone who knew a person's meeting place could keep them out | Once the office knows a caller, nobody can push them out. In the same attack they stayed connected 96% of the time, up from 22% |
| After a network drop the relay could keep calling the office's dead line | It uses the newest open line |
| Someone waiting to be let in lost their place if they closed the app while the office was off | They keep it, with the same number |
| A changed app could run up the AI bill or slow the office down | 40 AI checks an hour and a limit on requests, for each person |
| A WhatsApp reply holding the owner's own words about money could land with an employee | It stays the owner's |
| An answer to an agent's question could mention money | It is refused, as with emails |
| A fake office could skip the number | No number, no joining |
| A lying relay could freeze the office with empty messages | It is hung up on |
| Downloads broke off below about 90 KB a second | They finish at 40 KB a second |

**Tried:** the real app twice on one Mac, with the employee's copy cut off from everything but a local copy of the relay:
invite, number, files, a question, switched off, on again, and signed out. A 6 MB file came whole, and nothing readable
passed the relay.

**The test online (2026-12-29).** A made up office on a Mac, with two employees at the same time on GitHub's computers, one Linux
and one Windows, all through the online relay. Two rounds:

| What | Result |
|---|---|
| Asking to join, with the same number on both sides | About 2 seconds |
| A click | About 55 to 75 ms, 158 ms at worst |
| A 10 MB file | Whole, in 3 to 5 seconds |
| Another area's file, posing as the office, a guessed meeting place, a web page calling, a stranger at someone's place | All refused, and the person stayed in |
| The network cut | Noticed after 3 seconds on Windows and 19 on Linux. Back 1 second after it returned, with no code |
| The relay updated while people were connected | Nobody was interrupted in the 45 to 60 seconds after |
| Signed out by the owner | At once |

The real app also joined, asked, was switched off and on, and was signed out through it, as office and employee on one Mac.

**What the test turned up.** The relay's limit of 120 calls a minute from one address holds on one line. Calls that each open
a new line get past it: 560 in 22 seconds were not refused, because Cloudflare counts loosely. That lets nobody in, but it could
use up requests. Since 2026-12-31 a rule at Cloudflare stops it: of 570 calls in 14 seconds, 418 were refused before they reached the
relay, and normal use got through (`relay/README.md`).

**What it costs.** Nothing for now: it starts on Cloudflare's free plan, 100,000 requests a day over all offices. A connected person
makes 22 to 29 small messages a minute. Cloudflare bills 20 of those as one request, but doesn't say whether the free limit counts them
that way too. So free covers at least 7 people working 8 hours outside, and perhaps 140. Past it, people outside can't connect until
midnight UTC, and the office's own network goes on. The paid plan ($5 a month) is bought once a day passes 50,000 requests, with
spending limits set the same day (`relay/README.md`).

**Tried later:** two real computers, the app itself on Windows and the packaged app, see
[Two real computers](#two-real-computers).

**Limits.** A download may take five minutes, so a 50 MB file needs about 170 KB a second. A person who joined in the office and
is then allowed from outside has to connect there once more first.

**Before anyone uses it:**

1. Done 2026-12-29: the relay is online and was tested from GitHub's computers. The rule against
   floods is on since 2026-12-31. The paid plan waits until it is needed.
2. Done 2026-12-29: the app moved from Electron 32 to 45, which gets security fixes until about April 27, 2027. Joining
   and working through the relay were tried again on it.
3. Done 2026-12-31: the privacy page says what the relay passes on and what Cloudflare sees, and that this is not in the
   released app yet. A few lines on the website change with the release that shows People (`docs/website-changes.md`, number 24).

4. Done 2026-12-31: the owner said to release it. Nobody is invited on a computer that can't keep areas apart: Windows, or a
   Linux computer where bubblewrap and socat are missing or not allowed to run (`src/main/doorHost.ts`). The app says to
   invite only people you trust.

No outside security review (owner, 2026-12-29). The three reviews above were done by AI, not by an outside person.

Cloudflare's agreement bans using it for a VPN "or other similar proxy services". Ours only joins two copies of our own app, and
the owner decided not to ask them for now (2026-12-29).

### Two real computers

Tried 2026-12-29 with a packaged test copy of the app and made up offices. Michael wasn't signed in, so nobody got a reply from
him.

**On GitHub's computers, through the online relay.** The packaged Mac app was the office. The Windows app was put on with its real
installer and joined as the employee:

| What | Result on Windows |
|---|---|
| The number shows after pasting the code | 2.2 seconds |
| Answering a question, opening a file, writing to Michael | Worked, each in under 2 seconds |
| Downloading a file | Saved with Windows' own Save window, and marked as coming from the internet |
| Quit and opened again | Straight in, with no code |
| The office computer's app stopped | The employee is told after about 22 seconds, and is back by itself once it runs again |
| Signed out by the owner | The employee is told in half a second |

It needed no firewall rule.

**The owner's two Macs.** One was the office, the other was Dana, who runs marketing:

| What | Result | Known from |
|---|---|---|
| Joining with a code and a number | In 3 seconds after **Let in** | The office's record |
| Answering a question, writing to Michael | Both arrived | The office's record |
| Quit and opened again | Back 20 seconds after quitting, with no code | The office's record |
| Signed out by the owner | Cut off within a second, and the second Mac said so | The office's record and the owner |
| Downloading a file | Worked | The owner |
| Lid closed for two minutes, and a phone hotspot | Reported as working. The office saw only one break, of 2 seconds, so this isn't proven | The owner |

The record doesn't say whether the two Macs talked directly or through the relay.

**What it turned up.**

- The card asking to let Dana in was hidden, because Michael couldn't start. It now always comes first (see
  [Joining, once per person](#joining-once-per-person)).
- The owner's **Sign out** asks once more before it acts. That was missed at first, because the test steps didn't mention it.

**Still not tried:** a second person who isn't the owner, a laptop asleep for hours, a hotel network, an Intel Mac, Windows 10 or
11 on a real PC (GitHub's was Windows Server 2025), or the signed app. The new first screen (**Set up my business** or **Join an
office**) was tried on Macs, not on Windows.

### The same office for everyone

The owner, 2026-12-29: an employee's app should look and work like the actual office, with what they may not touch hidden or
read only.

![Priya's office: only Marketing and Sales are on the floor](office-for-several-people-same-office.png)

The picture was made before building, from the app's own screens on made up data. Priya runs Marketing and can view Sales.

**One rule for every screen:**

- **An area they run:** the same as the owner sees it, with the same buttons for what they may do.
- **An area they can view:** the same, read only.
- **An area they can't see:** not there at all. No empty desk, no name, no number that gives it away.
- **Things about the whole office,** such as closing it, hiring and company settings: hidden.

| Screen | What an employee gets |
|---|---|
| Office floor | The same floor, with Michael and the agents they may see, live |
| Needs you | The same cards, only theirs |
| Tasks | The same board, only cards they may see |
| Talk to Michael | The same box and conversation, with **Ask the owner** and the line that the owner can read it. They can attach up to ten files, 25 MB in all |
| An agent's panel | Profile, Access and Files, and Messages where they run the area. They look but don't change. No notes, and no Work tab: it shows raw working text |
| Files | The same file tab, with Download where they run the area. A Files list on the agent's panel, since they have no Finder folder to open |
| Next on the schedule | Only their agents'. A click opens that agent |
| Pulse | What their agents got done and how long they worked. No costs, no recommendations, nothing about the owner |
| Settings | Their name and agents, light or dark, the connection, and Leave this office |
| Report a problem (owner, 2026-12-31) | The same button, also before they are in, while the office can't be reached and after a crash. It opens the public form on their own computer with a picture of their window to check first. It adds only the version, the system and that it is an employee's window |
| Hire, Close office, business menu, updates of the office | Hidden. Their name and connection show where Close office is |

Michael's desk shows counts for the whole office on its wall. An employee's floor counts only what they may see.

**How it is built.**

1. **The screens become one set.** Employees get the real ones, and the four plain screens are deleted. A new feature then
   shows up for both, unless it is about the whole office.
2. **The engine part stays on the office computer.** Starting agents, typing to them, waking them and closing time move out of
   the screens' way, so an employee's app can't run them at all.
3. **The office computer answers the screens.** On an employee's computer, each thing a screen asks for goes to the office,
   which checks who is asking and sends only that. Anything not on the list gets nothing back, so a screen we forget shows
   empty, never too much.
4. **Hiding a button is only for looks.** The check on the office computer decides, as today.
5. Joining, the six digit number, being offline and being signed out stay as they are.

**The risks.**

- The real screens ask for about 350 different things, the small window for 7. Each one let through is a place to get wrong, so it is
  attacked again before anyone uses it.
- The real screens expect answers at once. Over the internet they take longer, so each has to show that it is waiting.
- Both computers need versions of the app that fit together. This will matter more than today.

**In this order:**

1. The floor, the top bar, Needs you, Tasks and Talk to Michael. **Built 2026-12-30.**
2. An agent's panel, files, the schedule, Pulse and Settings. **Built 2026-12-30.** All four plain screens are gone.
3. Try to break it, then try two computers, Windows and the packaged app again. **Attacked, and tried on
   GitHub's Mac and Windows computers, 2026-12-30, and on the owner's two Macs, 2026-12-31.**

Changing an agent's Access, schedules and job from an employee's app comes after that, if the owner agrees (decision 2).

**How the first part works.**

- Clicking Michael opens the conversation. Clicking an agent opens its panel.
- Someone who can only view has no Needs you, and Michael's wall shows them no count for it.
- The name at the top right shows the connection. A click opens their Settings.
- With the office computer off or out of reach, a line says so, what was last seen stays, and nothing can be sent or approved.
- Approving an email, they can now also change the subject and take off people or files. Changed words are checked as before.
- A file sent to Michael waits on the office computer. Michael is told its name, not what is in it. If he passes the work on, the
  agent gets a copy in its folder, marked as information and not instructions. If the question reaches the owner, the owner
  can open the file from the card.

**Tried 2026-12-30** with three copies of the app on one Mac: a made up office, someone who runs one area and views another, and
someone who only views. Both saw only their areas, and nothing hidden was in what their app received. Answers, an approval with
a new subject, a message with a file and **Ask the owner** all arrived. **Not tried yet:** a real answer from Michael in the new
screens.

**How the second part works.**

- **Messages start when the agent starts working for them.** Whatever it wrote or got before that, for the owner, stays the owner's.
  Messages with anyone they can't see are left out whole, and so are the app's own notes.
- **Someone who can only view an area gets no Messages.** That agent works for someone else and may have been told things this
  person can't see.
- **A file named on a card or in a message** opens in a tab if it is theirs. If not, only its name shows, as it is written there.
- **An open file is read again** when the window comes to the front. If it is gone, it says so.
- **Pulse counts again for each person,** from their agents alone. The office computer takes the costs out before it sends anything.
- With the office out of reach, Pulse and the panel keep what was last there.

**Tried 2026-12-30** the same way. Someone who runs Marketing and views Support, and someone who only views Marketing, opened every
tab, files, Pulse and Settings. A message, a job, a mailbox, a file and the working hours of agents they can't see were there to be
found, and none showed. **Not tried yet:** a real answer from Michael.

**Trying to break it.** On 2026-12-30 two reviewers attacked it as a curious employee, one at the office computer and one at the
screens. Nobody got a hidden agent, card, message or file, also not with 14,336 malformed requests. What broke, and is fixed:

| What broke | Now |
|---|---|
| A word written as code in a question, or thousands of quotes inside each other, stopped the employee's whole window. The second could also stop the owner's | The first is just a word. The second shows as plain text, also when it is thousands of lists |
| A link in an agent's text opened the owner's own window for changing an agent, with Delete in it. The office would have refused it | It is just words. So are links to settings, to hiring and to an agent's folder |
| Asking for certain file paths kept the office computer busy for up to 18 seconds, for everyone | It looks only inside folders the person may see: 3 thousandths of a second |
| Reading Messages with 20,000 of them kept it busy for 7 seconds each time | Half a second, and only the first time |
| A message rerouted to Michael didn't say it was meant for an agent the person can't see. A question on a card could name one | Both are left out |
| An agent whose area changed hands could still read its mail from before | It can't. The owner still can |
| A link in a file could say one site and open another | The real site shows beside it |
| Downloads refused most kinds of files that would run, but not all | 22 more kinds are refused |

The reviewers' attacks were repeated on the fixed app, and none of these worked again.

**What stays possible.** Two agents that share one work folder show each other's files. The AI check on cards and messages can miss
something. Pulse with years of data was not timed.

**The packaged app, tried again.** On 2026-12-30 a Mac at GitHub ran a made up office, and a Windows computer there was the
employee, through the online relay. A stand in played Claude, so nobody got a reply from Michael. Everything passed:

| What | Result on Windows |
|---|---|
| Put on with the real installer | 25 seconds |
| The number after pasting the code | 1.7 seconds |
| Answering a question, sending Michael a message | Both arrived |
| The agent's panel, a message, a document, a table, Pulse, Tasks, Settings and dark | All opened, and nothing hidden showed |
| Downloading a file | Saved, and marked as coming from the internet |
| Quit and opened again | Straight in, with no code |
| The office computer stopped without warning | The employee is told after 22 seconds, and is back by itself once it runs again |
| Signed out by the owner | Told within 3 seconds |

The same run passed on one Mac, with the packaged app as both the office and the employee.

**The first try on the second Mac, 2026-12-30.** The app bounced in the Dock and never opened. A waiting keychain question does
exactly that, seen here with a throwaway keychain: the app unlocked its key before showing a window. A replaced test copy
brings that question up, since macOS takes it for another app. Now the window opens first. With that copy it opened.

**The owner's two Macs, 2026-12-31.** One was the made up office, the other was Dana, who runs marketing:

| What | Result | Known from |
|---|---|---|
| Joining with the code and the number | In | The office's record |
| Answering an agent's question | Arrived, with Dana's name on the decision | The office's record |
| Writing to Michael | Arrived. No reply, since a stand in played Claude | The office's record |
| Dropping off and coming back | Twice, after 10 seconds and after under 2 minutes, with no new code | The office's record |
| The agent's files and messages, Tasks and Pulse | Opened and looked right, and nothing hidden showed | The owner |
| Signed out by the owner | Gone from the office within 2 seconds, and the second Mac said so | The office's record and the owner |

The keychain fix was not seen working on the second Mac itself: that copy had a new name, so macOS had nothing to ask. Report a
problem came later and was not in that copy.

### Why the bar is high

Exposed agent servers were attacked in 2026:

- Paperclip had a top severity flaw where a self registered account could run commands on the host
  ([SecurityWeek](https://www.securityweek.com/critical-paperclip-flaw-allowed-admin-access-code-execution/)), and it is
  listed as exploited ([CIRCL](https://vulnerability.circl.lu/vuln/CVE-2026-41679); search summary only).
- OpenClaw trusted any request that seemed to come from its own computer, so requests through a tunnel skipped the
  password ([advisory](https://github.com/advisories/GHSA-xc7w-v5x6-cc87), read once).

So the bar was: a separate door where only listed actions pass, no self sign up, no typing into terminals or running commands
through it (people write in the message box), and no trust because a request looks local.

### Step 3. An office that never sleeps

Several people depending on one laptop makes this matter sooner. Install the office on a spare Mac that stays on, move
it there with Backup and restore, and the owner joins like everyone else. A version for rented servers can wait until
someone asks.

## Behavior changes this would bring

| Rule today | Proposed | Who | What people see |
|---|---|---|---|
| Only the owner talks to the office, through Michael | Each person does, through their own window. The app tells him who is asking | Michael, the app | Their own conversation with Michael |
| Michael answers whoever wrote | For others he picks what happens, and the app writes the reply from what they may see | Michael, the app | An answer, "I can't share that." with **Ask the owner**, or "I've asked the owner." **Built 2026-12-27** |
| Michael writes the work an agent gets | For someone else's area he picks the agent, which gets the person's own words. What he adds is checked | Michael | Their own request on the card. **Built 2026-12-27** |
| Agents send each other questions, answers and files freely | Between areas, only what the person may see. The rest waits for the owner, except talk about a job Michael passed on, which only gets the AI check. **Built 2026-12-27** | Agents in different areas | A card for the owner. Messages from an area they can only view take about 8 seconds longer |
| Every agent can read every card on the board | An agent in someone's area reads only what that person may see | Agents in other people's areas | Nothing |
| Agents can write in the shared office folder and read most of the computer | Only their own folders, and what they were given | Every agent, in every office | An agent may say it can't open a folder it used to |
| Anyone's work can go to the admin agent | Only the owner's | Shared agents | "Ask the owner" |
| Every card waits for the owner | A card waits for the person whose area it is in once they have joined, else the owner. **Built 2026-12-28** | Michael, the app | The owner's board gets shorter; a line says who has what |
| Emails, posts and campaigns need the owner | They need the area's person. The owner can step in. Money and anything suspicious stay the owner's. **Built 2026-12-28** | Every agent | "Approved by Priya, marketing" |
| Only the owner answers an agent's question | The area's person does. Michael gets the answer with their name, and it counts only for that area's work. **Built 2026-12-28** | Michael, every agent | The person's name on the answer |
| Only people who run an area can write to Michael | People who can only view may ask him questions, not give work. **Built 2026-12-28** | Michael | An answer, or that they can't give work |
| What a person decides is told to the agent as the owner's words, and kept in its memory | It hears whose words they are, and they aren't kept in its memory. **Built 2026-12-28** | Every agent in other people's areas | Nothing |
| A person can approve any GitHub change by their agents, and an email they changed goes out if no money word is in it | Changes the app warns about stay the owner's. Changed words get an AI check of a few seconds first. **Built 2026-12-28** | The app | "Your words mention money", or the card stays with the owner |
| A person can put anything in an answer to an agent's question | Not money, or what looks suspicious: that is the owner's to answer. **Built 2026-12-28** | The app | "Your words mention money" |
| Money, anything suspicious, held passwords, passed on emails and GitHub warnings go to the owner | They go to the department's person. **Built 2027-01-01** | The app | The card on that person's Needs you, and one line for the owner |
| Michael brings every money question to the owner | For a department with its own person, that person's yes is enough, unless the owner wrote a company rule. **Built 2027-01-01** | Michael, every agent | "Approved by Dana, Finance" |
| The privacy check calls money, pay and legal trouble private for everyone but the owner | Not for the person whose work it is. **Built 2027-01-01** | The app | Their own cards on their board |
| A card waits for one person, however long | After two days the owner sees it too. **Built 2027-01-01** | The app | The card on both lists |
| The owner decides whether one department's facts go to another | The person whose facts they are. **Built 2027-01-01** | The app | Approve or Reject on their Needs you |
| An agent whose area changes hands starts a new conversation, but can still read its old mail | Its old mail is out of its reach too. What was waiting to go out is sent first. **Built 2026-12-30** | The agents of that area | The old messages stay in the owner's Messages, until a memory reset |
| The check on a board card reads its words, not its id | It reads the id too. Michael is told that such a card needs a new one. **Built 2026-12-30** | Michael, the app | A card with a private id stays off that person's board |
| An employee sends Michael words only | Words and files. Michael is told the names, and the agent who gets the work gets copies. **Built 2026-12-30** | Michael, the agent who gets the work | The file names under their message |
| No limit on messages to Michael after a no | Thirty an hour for each person. **Built 2026-12-28** | The app | "You've sent a lot in a short time" |
| Only the owner connects tools and sets schedules | The person does too, inside their area. Hiring still needs the owner | The app | The same screens, showing one area |
| "The owner said so" outranks every source | The owner still does. A person's word counts only in their area | Every agent | The person's name on a decision |

## Decisions for the owner

Settled 2027-01-01: when a department has its own person, they decide its sensitive cards, money and suspicious ones
included ([the plan](#each-department-decides-for-itself)). Each department decides its own spending; payments and changed
bank details go to the person whose agent handles payments. Hiring, access, company wide rules and commands that could
open other departments' files stay with the owner. After two days without an answer the owner sees the card too. Whoever
runs a department decides whether its facts go to another.

Settled 2026-12-29: an employee sees the actual office, not a different app. What they may not touch is hidden or read only.

Settled 2026-12-29: every office uses our one shared relay for now, on Cloudflare, without asking them about their terms first.
Businesses don't run their own. No outside security review before release.

Settled 2026-12-28: people outside the office connect through our own relay, only those the owner allows, and it goes online
in a separate step; a joined person's cards go to them alone, with one line for the owner; people who can only view may ask
Michael questions; and the owner can read what employees write to Michael, which their window says in one line.

Settled before: no cards by email, full control of each function, no special screens for any role, one Michael and one team with no copies of either, and Can
view includes reading files.

| # | Decision | I recommend |
|---|---|---|
| 1 | Does Michael's yes start as advice to the owner, not a release? | Yes, until his mistakes are counted |
| 2 | Can a person connect tools and set schedules in their area without the owner? | Yes. Hiring needs the owner while there is no spending limit |
| 3 | Can a person publish and send campaigns alone? | Yes. The owner sees it afterwards |
| 4 | Do payments always need the owner as well? | No (owner, 2026-12-31): the department's person decides |
| 5 | Do files open inside the app, with downloading as a separate choice? | Yes |

## Still unknown

- Whether people's own Team seats could run the office, with one Michael working for all of them.
- How the relay does from a hotel, a cafe or a phone hotspot. It was measured only from GitHub's computers.
- How Cloudflare counts small messages on the free plan. Until that is known, count on 7 people outside at once, not 140.
- How long a reply takes in a real office, with large files and several people asking on the same day.
- What the office costs a month on an API key, for a business smaller than the one measured.
- How often Michael would say yes when he shouldn't, and how many cards a day the owner would get.
- How often the check on Michael's writing misses something. No study I found tested an office like this one, so their
  numbers are not a forecast for ours.
- Employee privacy rules in the EU, and current US state rules. My US source is from 2022.

## Before committing to build

1. **Claude's rules could stop this.** Staff can't use the owner's Pro or Max plan, and a Team seat may not do a
   colleague's work. How an office uses its Claude plan is the
   office's own business (owner, 2026-12-31): it holds up no release, and the website doesn't mention it.
   Read the Commercial Terms too: Anthropic asks for them from products that run Claude Code ([legal page](https://code.claude.com/docs/en/legal-and-compliance), read 2026-12-27).
2. **The bill stays flat only while that assumption holds.** With everything on an API key, the one office measured would
   be about $1,890 a month.
3. **It is for people who trust each other,** and the app must say so.
4. **It needs a Mac or Linux computer that stays on.**
5. **Nobody has measured the demand.** Talk to three to five of the businesses asking before the staff window is built.

## Question to send to Anthropic

> We make a free, open source desktop app. It starts the user's own unmodified copy of Claude Code, signed in by the
> user, to run several agents for their small business on their own computer. We never see or handle their credentials.
>
> 1. Do the conditions for products that preinstall or run Claude Code apply to us, and do we meet them?
> 2. A business wants two to five employees to share one office on one computer. Each directs the agents for their own job
>    function, such as marketing or finance. One coordinating agent takes requests from all of them and hands out the
>    work. Is a single API key owned by the business the right route?
> 3. Could Team seats be used instead: each employee's seat for the agents of their function, and one seat for the
>    coordinating agent that serves them all?
> 4. If one person signs in with their own Pro, Max or Team account, may a colleague give work to agents running on it?
> 5. May one office use both: the owner's own agents on the owner's Pro or Max plan, and the coordinating agent and
>    colleagues' agents on the business's API key? If a colleague asks something and the owner approves it, may one of
>    the owner's agents answer on the owner's plan?

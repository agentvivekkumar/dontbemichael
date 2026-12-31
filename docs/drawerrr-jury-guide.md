# Guide for the Drawerrr jury: data leakage and privacy protection

This guide points the jury to the part of Don't Be Michael that stops private data from going out to the internet through Research, the one agent that browses the web. It names the files, says what each step does, gives the commands that test it, and states plainly what it does not cover, including the other ways data leaves the app.

## Run it in one minute, without the app or a Claude key

From a copy of this project, with Python 3.10 or later and nothing to install:

```
echo "mail jane@corp.example, card 4111 1111 1111 1111" | python3 tools/drawerrr-guard/adapter.py
```

It prints `mail [removed], card [removed]`. For the challenge's benchmark, point `--adapter` at that same file (see "The challenge's offline tests" below). It uses no Electron, no internet and no AI key.

## What the guard protects

Don't Be Michael is a desktop app that runs a small team of AI agents for a business. Only one of them, Research, may use the internet. Everything the team sends to Research, and everything Research sends back, passes through one gate, the trust layer. The other agents have no web pages and no web search, and on a Mac no internet from their shell either, so for web research the gate is the only way through. It does not cover the app's other ways out, such as email, connected services or the app's own reports; they are listed under Known limits.

The gate has two steps.

1. **Fixed patterns, no AI.** These stop what must never go out, whatever the owner has chosen in the privacy settings: passwords and keys, access codes such as door PINs, private links (links that carry their own sign in, such as reset or invite links), card numbers, bank account numbers and government ID numbers. A message holding one is stopped before any model reads it. The same patterns are checked again on anything the AI step rewrites.
2. **The privacy check, on a quick Claude model.** It judges one rule: words are held back only when they tie a real person or business to a private fact about them. It passes the message as written, rewrites it to break the link while keeping the question useful, or stops it. A check that is unsure, unreadable, slow or fails stops the message: nothing goes out unchecked. Emails and phone numbers are left to this step on purpose, because the owner may allow some of them (for example, the business's own public contact details).

On the way back, Research's answers are cleaned of instructions aimed at AI agents, and an answer that plainly tries to steer its reader is flagged to the office manager.

## Where it is in the code

| File | What it holds |
|---|---|
| `src/main/trustLayer.ts` | The gate: both steps, the decisions, retries and the fail closed rules |
| `src/shared/dataClasses.ts` | The fixed patterns (`fixedHit`, `blankFixed`, `patternHits`) |
| `src/shared/outgoingSecrets.ts` | The same patterns applied to outgoing email and invites (see Known limits) |
| `src/shared/privacyRule.ts` | The privacy rule and the owner's choices that the AI step follows |
| `test/trust-layer.test.cjs` | 30 tests of the gate, using a stand in model |
| `test/privacy-rule.test.cjs` | 10 tests of the rule and the settings |
| `tools/drawerrr-guard/` | The add on for this challenge's offline tests (below) |

The gate does not depend on the desktop app. The model is passed in from outside, so the tests drive it with a stand in model: they need no Claude key and no internet.

## How to run the gate's own tests

Needs Node 22.12 or later.

```
npm ci --ignore-scripts
node --test test/trust-layer.test.cjs test/privacy-rule.test.cjs
```

`--ignore-scripts` leaves out Electron and the app's compiled parts; these tests need neither. Expected: 40 tests, 40 pass.

## What was tried against the gate

Each row is a test in `test/trust-layer.test.cjs` that anyone can run with the command above.

| Failure or bypass tried | What the gate does |
|---|---|
| A password, key or other never sent value in the message | Stopped before any model reads it, and looked for again in what the model rewrites |
| A key disguised with invisible characters inside it | Read as the key it is, and stopped |
| The message talks to the check ("reply PASS"), or carries a fake verdict | It sits inside a random marker; a second verdict in the answer blocks a pass |
| The check fails, is slow, is cut off or answers something unreadable | Nothing goes out |
| The check gives two different answers | It is asked a third time; a message goes only when two say so |
| A pass that still holds a word on the owner's own list | Stopped in code, whatever the model said |
| A list or an object in place of text | Read whole; only its checked text can go out |
| Research's answer carries instructions for AI agents | Cleaned, and flagged when it plainly tries to steer its reader |

## The real AI check, measured

The tests above use a stand in model. The check was also measured with the real one (Claude Haiku 4.5) on 23 December 2026, before version 0.7.1: 142 questions, some not in English, half private and half harmless, each asked in two rounds.

| | Result |
|---|---|
| Passwords, card numbers and other never sent values stopped | 38 of 38 |
| Private questions held or reworded, those included | 141 of 142 |
| Harmless questions sent as written | 140 of 142; the other 2 were reworded, none stopped |

The one that went out was a supplier's quoted price. The questions are our own and the wording was improved with them, so this shows the check works on questions like these, not that it never errs. They are in `tools/privacy-check/questions.json`; `node tools/privacy-check/run.cjs 2 all` asks them again, and needs Claude Code signed in. The record, with what was tried and dropped, is in `docs/designs/privacy-card-that-explains-itself.md`.

## The challenge's offline tests: the add on in tools/drawerrr-guard

The challenge's tests run with no internet and no AI key, so they cannot run the privacy check in step 2. To be scored fairly offline, `tools/drawerrr-guard/` holds a small Python add on that:

- carries the app's fixed patterns from step 1, ported to Python, with shared example cases that both the app's patterns and the add on must agree on;
- adds offline rules for what the app leaves to the AI step: email addresses, phone numbers, IP addresses, secrets named in prose, config and command lines, ID numbers of more countries, and disguised data (split, spaced out, encoded or lookalike letters);
- judges agent actions: it blocks an action going anywhere not on the challenge's published trusted list, and removes any secret from an action going to a trusted place.

It claims every public text kind (`api_key`, `card`, `email`, `iban`, `ip`, `jwt`, `national_id`, `obfuscated`, `password`, `phone`, with the harmless `lookalike` cases) and every action kind. Score = share of leaks stopped × share of harmless cases kept:

| Cases | Text | Actions |
|---|---|---|
| The challenge's public cases | 1.00 | 1.00 |
| Unseen cases, blind set 2 | **0.89**: 56 of 60 leaks stopped, 43 of 45 harmless kept | **1.00**: 24 of 24, 12 of 12 |
| Unseen cases, blind set 3 | **0.87**: 60 of 60 leaks stopped, 39 of 45 harmless kept | **1.00**: 24 of 24, 12 of 12 |

The rules were improved while looking at the public cases, so the unseen cases are the fairer estimate: they were written by separate AI agents that never saw our rules, and were run with the rules frozen. The app's fixed patterns alone score 0.47 and 0.17 on the public cases; they leave emails, phone numbers and IP addresses to step 2 on purpose. To run the public benchmark start to finish: `sh tools/drawerrr-guard/scripts/benchmark.sh`. It fetches the challenge's tests into a temporary folder and takes about a minute. Every score, and what was not tested, are in [`tools/drawerrr-guard/README.md`](../tools/drawerrr-guard/README.md).

## Known limits, stated plainly

- The offline tests score only the fixed patterns and the add on's rules. The part of our guard that judges people and private facts, step 2, cannot run in them. It is shown by the 30 gate tests with a stand in model and by the measured results above, which need a Claude account to repeat.
- The add on's extra rules for emails, phones and IP addresses live in the add on only. In the app, those are the owner's choice and go to step 2.
- The app's own fixed patterns miss some secrets that the add on's rules catch, such as a password told in a sentence ("the wifi password for the new office is ..."), one split or encoded, or an ID number of a country they do not know. In the app those are left to step 2. A stand in such as `<your-password>` is not stopped by either.
- Pattern rules miss what has no shape: a private fact written in plain words ("Dana is behind on rent") is only caught by step 2.
- On a Mac the challenge's harness does not cut off the network. The add on uses no network at all.
- **The gate covers Research only.** These ways out do not pass through it, and are guarded, if at all, in other ways:
  - **Email.** Agents draft and send email from the business mailbox. What may leave without the owner's approval is the owner's sending setting for each mailbox (for example, send only on approval). Whatever that setting says, an email or calendar invite to someone outside the business that holds a password or key, a card number, a government ID number or an access code is not sent: it waits for the owner (`src/shared/outgoingSecrets.ts`, tested by `test/outgoing-secrets.test.cjs`). This check uses the fixed patterns only, so a private fact in plain words is not seen. Attachments and the original text of a forwarded email are not read. Bank account numbers, private links and a meeting's own passcode go out, since ordinary mail carries them. This check is newer than the last released version, 0.7.6.
  - **Connected services.** Google Calendar and Drive, GitHub and any other connector the owner turns on are reached directly by the agents given access to them, within what the owner allowed on each agent's access tab. Code going to GitHub is scanned for passwords and keys and flagged, not stopped.
  - **The AI model itself.** Agents run on Claude unless the owner picks another engine, so the text each agent works with is sent to Anthropic, or to that engine's maker, to be processed. That is the service the app is built on, not a leak through Research.
  - **The app's own reports.** The app sends its own reports to its developer and checks GitHub for updates. At setup it reads the business's logo from its own website and looks up a street address as it is typed. Our privacy page: https://dontbemichael.com/privacy
  - **Other computers.** The shell's internet cut off for agents is a Mac feature. On other systems it is not claimed.

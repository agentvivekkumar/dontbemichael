# Website changes to make

What dontbemichael.com needs because of changes in the app. This is only the list: the wording and the edits are done
in a separate website session. Add a row whenever an app change makes something on the site untrue or incomplete, and
mark it done with the date once it is live. Line numbers are from website commit dc7350f (2026-12-23); search for the text.

## To do

| # | Because of | Page | What has to change | When |
|---|---|---|---|---|
| 1 | Standard industry names ([plan](designs/standard-industry-names.md)) | `public/privacy.html:168` | Says the app sends "the industry you typed when no kind fitted". It will send an industry for every business that has one: picked from a list, or known from its kind of business. The owner's own words are still sent when typed. The "Last updated" date changes too | Live before the app release that has it |
| 2 | Same | `public/index.html:347` and `:781` (the same FAQ answer twice, they must match), `public/llms.txt:12`, `public/security.html:207` | The list of what is sent names neither the industry nor the website address. The website address has been missing since it was added to the count | With 1 |
| 3 | Same | `public/how-it-works.html:812` | Short version: "business name, place and kind of business". Decide whether it names the industry | With 1 |
| 4 | Same | `test/site.test.js:1948`, `:1953`, `:1982` | These tests check the exact words of 1 to 3 | With 1 |
| 5 | Same | `public/assets/office-demo.html`, `public/assets/studio-lab.html` | Copies of the app's screens. Setup will ask for an industry; check whether the demo shows that step, and make them again if so | After the app release |
| 6 | Same | `public/index.html:613` (the kind of business picker) and `:928`, `public/llms.txt:31` | They describe setup without the industry question or the offered team. Decide whether to mention either | With or after the app release |
| 7 | Owner's name and public email in the weekly count ([plan](designs/which-businesses-run-the-office.md)) | `public/privacy.html:168` and near it | The list of what is sent must add the owner's name and public email, what they are for (contact about the app: help, how it is going, important news; no newsletters or offers), that they are never sold or shown on the site, that setup requires the public email, that an office set up earlier is asked first, and how to have them removed. The app's card leaves these details to this page. The "Last updated" date changes too | Live before the app release that has it |
| 8 | Same | `public/index.html:347` and `:781`, `public/llms.txt:12`, `public/security.html:207` | These list what is sent; add the two | With 7 |
| 9 | Same | `public/how-it-works.html:812` | Short version. It names a person now, so it should say so | With 7 |
| 10 | Same | `test/site.test.js:1948`, `:1953`, `:1982` | These tests check the exact words | With 7 |
| 18 | New team member, Contracts & Compliance ([plan](designs/contracts-compliance-agent.md)) | Any page that lists the team or the jobs, `public/llms.txt` | Add the job. Never call it a lawyer, legal counsel or legal advice, and never promise a business is compliant: say it reads, tracks and drafts, and a lawyer decides | With or after the app release |
| 19 | Same | `public/assets/office-demo.html`, `public/assets/studio-lab.html` | Copies of the app's screens; the setup step now offers this job. Make them again if they show that step | After the app release |
| 24 | The app release that shows People, so people can join an office ([plan](designs/office-for-several-people.md)) | `public/privacy.html`, `public/security.html`, `public/llms.txt`, and the FAQ "Can several people in my business use it?" (twice in `public/index.html`, they must match) | Take out "not in the released app yet" on the first three. The FAQ and `llms.txt` get the [new answer](#words-for-24). In the Google part of the privacy page, "We, the makers, never receive it or any of your Google data" must allow for the relay, which can pass such data on encrypted | With that release, not before |
| 21 | Electron 45 needs a newer macOS | Any page that says which Macs it runs on, `public/llms.txt`, the download page | Say it needs macOS 13 or later | With the app release that has it |
| 22 | The app is not offered in places under full US sanctions (`src/shared/servedPlaces.ts`) | The FAQ, the download page, the terms, `public/llms.txt` | Say where the app is not offered, in the words of the note in the app | With the app release that has it |
| 25 | KPIs, a new tab that shows how the business is doing by department, with a filter for one agent ([plan](designs/role-kpis.md)) | `public/index.html` and `public/how-it-works.html` where they describe Pulse and the tabs, `public/llms.txt`, `test/site.test.js` and `test/browser.test.js` (they list the tabs) | Say what it shows and that no CRM or targets are needed. Make the drawn app window's tabs match | With the app release that has it |
| 26 | Same | `public/assets/office-demo.html`, `public/assets/studio-lab.html` | Copies of the app's screens; make them again with the new tab | After the app release |
| 27 | One tick covers the website too, in the EU, the UK, Norway, Iceland and Liechtenstein ([plan](designs/eu-share-checkbox.md#one-tick-for-everything-owner-2026-12-31)) | `public/privacy.html`, the part on the share box (row 15) | Say that a tick from 0.7.9 on lets us use the details and show the business by name, place, website and logo, and a testimonial its owner gives us, on this site, with no second question. We never sell them, never show the email, and take a business off when its owner asks. An owner who ticked earlier is still asked by email first. Take out the sentence that says every such business is shown only after a yes by email. The "Last updated" date changes too | The page changed on 2026-12-31, before the app: 0.7.7 and 0.7.8 still show the old box, which says we ask first. Say so there, or wait for 0.7.9 (owner to decide) |

### Words for 24

**The FAQ, and the line in `public/llms.txt`:**

> Yes. You can let people in your business open your office from their own computer, and you choose what each of them can see and
> run. Or each person can run their own office.

**The privacy page, the line about Google data:**

> We, the makers, can't read it or any of your Google data. If someone works from outside the office, what they open can pass
> through our relay, encrypted between the two computers.

## Done

| # | Because of | Page | What had to change | Done |
|---|---|---|---|---|
| 11 | Who talks to whom is hidden (owner, 2026-12-23) | `public/how-it-works.html:555` and `:561`, `public/assets/site.css:749` | The drawn app window has a Who talks to whom tab, and its description reads it out. Take both out | 2026-12-27, site v3.40.0.0. Get featured drew the tab too, and lost it |
| 12 | Same | `public/assets/office-demo.html`, `public/assets/studio-lab.html` | Copies of the app's screens with the tab; make them again | 2026-12-27, site v3.40.0.0, built from 0.7.5 |
| 13 | Same | `test/site.test.js:567`, `test/browser.test.js:954`, `:984` | These tests list the tabs by name | 2026-12-27, site v3.40.0.0 |
| 14 | The business dictionary has its own screen ([plan](designs/dictionary-screen.md)) | `public/assets/office-demo.html`, `public/assets/studio-lab.html`, and any page that says it is edited in Settings | Check whether they show or describe the list in Settings; if so, show the new tab, with To approve, What happens when, House rules and the Handbook (0.7.4) | 2026-12-27, site v3.40.0.0. Neither copy opens the dictionary and no page said Settings; How it works and llms.txt now describe the new screen |
| 15 | Share box in the EU, the UK, Norway, Iceland and Liechtenstein ([plan](designs/eu-share-checkbox.md)) | `public/privacy.html:168` and near it | Say who is asked (a new office in those countries), what a tick covers (the business details, the owner's name and public email, to understand our user base and for feedback), that nothing of it is sent without a tick, how to stop (the same box in Settings, or email us, who also delete what we hold), that it is kept with PostHog in the US, and that we show such a business on the site only after its owner says yes by email. Also the anonymous count: one more office in Europe, the week, the month its count began and whether it is the first, with no lasting id. Error reports are separate. The "Last updated" date changes too. A privacy lawyer should read it | 2026-12-27, site v3.40.0.0. Still open: the privacy lawyer has not read it |
| 16 | Same | `public/index.html:347` and `:781`, `public/llms.txt:12`, `public/security.html:207`, `public/how-it-works.html:812` | These say every office is counted with its name. Add that offices in those countries are asked first | 2026-12-27, site v3.40.0.0. The two short lines, on How it works and home's trust card, stay as they were (owner, 2026-12-27) |
| 17 | Same | `test/site.test.js:1948`, `:1953`, `:1982` | These tests check the exact words | 2026-12-27, site v3.40.0.0 |
| 20 | People working from outside the office ([plan](designs/office-for-several-people.md#from-outside-the-office)) | `public/privacy.html`, `public/security.html`, `public/llms.txt` | Say what the relay passes on, what Cloudflare sees and for how long, and that no Don't Be Michael server holds the office's data | 2026-12-31, site v3.42.2.0. Each page says it is not in the released app yet, see 24 |
| 23 | How an office uses its Claude plan is its own business (owner, 2026-12-31) | `public/index.html`, `public/llms.txt`, `test/site.test.js` | Take out everything about sharing a Claude login, Team seats and company keys | 2026-12-31, site v3.42.2.0 |

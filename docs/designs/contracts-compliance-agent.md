# Contracts & Compliance: a legal paperwork member for every office

Status: built 2026-12-28, not released. The owner chose the title and "publish with a notice" (2026-12-27), then said to build
it with the recommended defaults in section 10. The lawyer's review was dropped (owner, 2026-12-31). The cards in
`resources/packs/*.json` are generated from sections 5 and 6, and `test/contracts-agent.test.cjs` keeps the two the same.
This is product research, not legal advice.

## 1. The role in short

It looks after three things nobody on the team owns today:

1. **Agreements.** Reads them before signing, compares them with the owner's own terms, keeps the register of what was signed.
2. **Public documents.** Keeps the terms of service, privacy, cookie, refund and shipping policies, and the notices on the
   website, apps and shop, true to what the business really does.
3. **Permits and dates.** Keeps the business's own licenses, permits, insurance and filings, and warns before each is due.

It also spots legal trouble in ordinary mail and prepares the file for a real lawyer. It does not give legal advice.

Three rules shape it:

- **It asks, then tracks. It never assumes a rule applies.** Most rules depend on the state, the size, the customers and the
  trade, and several changed in 2026 alone.
- **The app ships questions, not law.** Rules written into the app would go stale in every office at once. The card
  says what to look into; Research finds the current rule on an official page; the agent keeps the link and the date checked.
- **It never says "you are compliant".** It says what is on file, what is missing and what a lawyer should settle.

## 2. What small businesses need

| Finding | Source | Strength |
|---|---|---|
| 32% of firms under 50 staff had a legal issue in a year: trading 21%, regulation 9%, employees 8%, tax 7%. It was 24% with one person, 48% with 2 to 9 staff, 67% with 10 to 49 | [Legal Services Board, 2021](https://legalservicesboard.org.uk/wp-content/uploads/2022/05/20220406-Small-business-legal-needs-FINAL.pdf), 10,228 firms | Good, but England and Wales only |
| Only 12% of those with an issue called it legal | Same | Good, same limit |
| 69% worry about money risks when signing contracts; 75% are personally involved in creating contracts; 39% handle more than 10 new ones a year; 43% had a customer not pay in the past year | [Rocket Lawyer, 2025](https://www.rocketlawyer.com/binaries/content/assets/us/rocket-lawyer_smb-legal-concerns-a-2025-survey-of-the-small-business-landscape.pdf), 1,224 and 1,022 US businesses | Fair: a seller's survey, unweighted, and only of people who already sign legal documents |
| 49% of those who go without a lawyer say they can't afford one | Same | Fair |
| 60% avoided hiring a lawyer because of cost and complexity | [LegalShield, 2025](https://www.legalshield.com/newsroom/legal-pitfalls-dent-small-business-owners-bottom-line), 299 US businesses | Weak: a seller's press release |

What it means for the job:

- Contracts with customers and suppliers are the core.
- Noticing that something is legal is as valuable as reviewing it, because owners mostly don't.
- Need grows with staff, so it should be offered at setup, not picked for everyone.

## 3. What limits the role

**Title and claims**

- FTC and DoNotPay (final order, 2025): $193,000 and a ban on advertising that the service performs like a real lawyer
  without evidence. The FTC said it was never tested against one. [FTC](https://www.ftc.gov/news-events/news/press-releases/2025/02/ftc-finalizes-order-donotpay-prohibits-deceptive-ai-lawyer-claims-imposes-monetary-relief-requires)
- Colorado HB26-1263 (signed; this duty starts 2027-01-01): no term in the interface may state that output is provided
  by, endorsed by or equivalent to a licensed legal professional. It **leaves out** software made and marketed for
  business operations, and tools used only inside a business, so it probably does not reach this app. It shows where the
  law is going. [Act](https://leg.colorado.gov/bills/hb26-1263)
- New York S7263-A would do the same with penalties up to $15,000 a day. Not found to have passed.
  [Bill](https://nysenate.gov/legislation/bills/2025/S7263)
- "Legal Assistant" and "Paralegal" are not safe substitutes. California treats the two as one regulated title that
  requires working under an attorney. [Section 6452](https://law.justia.com/codes/california/code-bpc/division-3/chapter-5-6/section-6452)
  (read in search extracts, not the official page).
- "Compliance" claims no license, but it can sound like a guarantee. So the card says it never calls the business compliant.
- No source ruled on the exact words "Legal Counsel". Avoiding them is a judgment: people take them to mean a lawyer.

**Advice**

- US rules differ by state. Some, such as Georgia's, cover the advice itself, so neither a safe title nor a disclaimer
  is enough alone. The usual line: general information is open to anyone; applying law to someone's facts is not.
  [NCSC, 2025](https://www.ncsc.org/sites/default/files/media/document/AI_UPL_WhitePaper.pdf)
- An insurer is suing OpenAI over ChatGPT helping its opponent draft court filings. No ruling found.
  [OpenAI's brief](https://storage.courtlistener.com/recap/gov.uscourts.ilnd.496515/gov.uscourts.ilnd.496515.15.0.pdf)
- England and Wales is looser: most advice is open to anyone, apart from six reserved activities such as conducting
  litigation. [Legal Services Board](https://legalservicesboard.org.uk/enquiries/frequently-asked-questions/reserved-legal-activities)
- Germany's top civil court allowed a contract generator in 2021 because it did not act in a user's specific case.
  [Report](https://www.lto.de/recht/juristen/b/bgh-urteil-izr11320-vertragsgenerator-smartlaw-keine-unzulaessige-rechtsdienstleistung-rak-hamburg-rdg-legal-tech).
  The rest of the EU was not researched.

**Anthropic's Usage Policy** ([text](https://www.anthropic.com/legal/aup), read directly)

- Asks for review by a qualified person, licensed where the law requires it, and for telling the person AI was used.
- Does not apply to general information, summarizing and internal drafting that is not the final advice, applying a
  fixed rule, or business operations that don't advise a specific individual.
- Two open points for the lawyer. A sole proprietor is an individual and the business at once. And drafting public documents,
  such as a privacy policy, is not plainly inside or outside: they are not signed or filed, but they are legal documents. The
  profile marks every one a draft and says when no lawyer has checked it.

**Privilege**

- In United States v. Heppner (February 2026) a federal court held that a defendant's own chats with consumer Claude were
  not protected: Claude is not a lawyer, the chats were not confidential, and no lawyer had directed them. Two other
  federal courts protected AI material as work product for people without a lawyer. There is no settled rule.
  [Debevoise](https://clsbluesky.law.columbia.edu/2026/03/13/debevoise-discusses-judge-rakoffs-written-opinion-on-ai-generated-documents/),
  [Mintz](https://www.mintz.com/insights-center/viewpoints/54731/2026-04-29-three-courts-no-consensus-evolving-privilege-landscape)
- So once a dispute starts, assume the other side may read the agent's notes: facts, dates and documents only.

**Accuracy**

| Task | AI | Lawyers | Source |
|---|---|---|---|
| Questions about a document | 89.6% and 94.8% (top two) | 70.1% | [Vals, Feb 2025](https://www.vals.ai/industry-reports/vlair-2-27-25) |
| Summaries | 58.9% to 77.2% | 50.3% | Same |
| Redlining (editing terms) | 65.0% at best | 79.7% | Same |
| Legal research, US | 74% to 78% overall | 69% | [Vals, Oct 2025](https://www.vals.ai/industry-reports/vlair-10-14-25) |
| Reliable first drafts | 57% average, 73.3% best | 56.7% average, 70% best | [LegalBenchmarks, Sept 2025](https://www.lawnext.com/2025/09/ai-tools-match-or-exceed-human-lawyers-in-contract-drafting-benchmark-study.html) |

These are small tests, mostly of specialist legal products, not of this app. Made up citations are a live problem:
[2,479 court cases](https://www.damiencharlotin.com/hallucinations/) listed by 2026-12-23, 1,395 of them from people without
a lawyer.

## 4. How others do it

- **Anthropic's own legal plugin** calls itself a productivity plugin for in-house legal teams. It compares contracts with a
  written playbook and marks each clause green (meets our position), yellow (negotiable) or red (outside it, escalate),
  and says it "does not provide legal advice". [README](https://github.com/anthropics/knowledge-work-plugins/tree/main/legal)
- **Rocket Copilot** says it is for legal information and self help, that nothing said to it is privileged, and links to a
  lawyer. [Terms](https://www.rocketlawyer.com/rocket-copilot-terms)
- **LegalZoom's Claude connector** scans a document, says when to involve an attorney, and books one.
  [Listing](https://claude.com/connectors/legalzoom)

All three pair document work with a handoff to a lawyer. None of the three calls the AI a lawyer.

## 5. The profile

Same shape as every pack card. The text is shared; each kind of business changes the trade line and what the first task asks.

| Field | Text |
|---|---|
| Role | Contracts & Compliance |
| Folder | Contracts |
| Summary | Reads agreements before you sign, keeps your terms, privacy policy and permits current, and gets things ready for your lawyer. Not a lawyer. |
| Model | Best |
| Tools and connections | None. Mail arrives through Executive Admin and Michael |
| Picked at setup | No, offered |

**Does**

- Explain an agreement in plain words before you sign it, and show what differs from your terms
- Keep a register of what you signed, with its duties and dates
- Draft and check your public documents, such as terms of service, privacy, cookie and refund policies
- Check website, app and marketing text for promises and claims you can't back up
- Track the business's licenses, permits, insurance and filings, and warn before each is due
- Spot letters that need a lawyer, and prepare the file

**Won't do**

- Give legal advice or say the business is compliant
- Sign, send or publish anything
- Write court papers or answer a legal threat
- State a rule without an official source and the date it was checked

**Routing** (what Michael reads)

> Reads agreements and keeps the contract register, the terms, privacy, cookie and refund policies on the website and apps, and the business's licenses, permits and insurance dates. Send here for "what does this contract say", "is our privacy policy still right", "when does the permit expire" or any legal threat. Not for vendor costs and renewals; that goes to Supply Chain. Not for staff licenses; that goes to HR Manager.

**Work style**

> The owner set this work style for your role at {Business}, {City}.
>
> ### The job
> The owner knows what every agreement, public document and permit commits {Business} to, and nothing lapses or goes untrue unnoticed. You read, track and draft; legal judgment, including whether the business is compliant, belongs to a lawyer.
>
> ### How to work
> Keep three lists in your folder, one file each: the contract register, the public documents list and the permit list.
> Agreements: compare each with the owner's accepted terms in Company foundations. Mark each point matches, differs or ask a lawyer, quote the clause and where it is, and say what it means day to day. When a file shows tracked changes, report each one, because a term already settled may have changed. Fill in an agreement only from a template the owner's lawyer approved; anything new is a draft for the lawyer.
> Public documents: list every one the website, apps and shop use, with its version, date and next check. Before drafting or checking one, ask the teammates who run those tools what {Business} really collects, charges and promises, because a policy that does not match practice is a false statement to customers. Start from the lawyer's text or a regulator's template, and mark it draft.
> Permits and dates: list the business's licenses, permits, insurance and filings with issuer, expiry and proof. Record one as required only when the owner, a lawyer or the issuer says so; otherwise write "may apply" and the question that settles it. Leave tax dates, staff licenses and vendor renewals to a teammate whose job covers them.
> {TradeLine}
> State a rule only from an official source Research found, with its link and the date checked, because rules change and differ by place. When nobody on the team does research, say the rule was not checked.
> Say what you could not read or what was missing, because a gap looks like a clean review.
> Tell Michael the same day about a lawsuit, demand letter, government letter or firing dispute, with its deadline and any record that would be deleted soon. Gather the papers for the lawyer, but never draft a reply or a court paper, even a short holding reply or when asked, because the wrong words can decide the case. Write only facts about it, because the other side may get to read your notes.
> End each review or draft with: "Prepared by AI, not a lawyer. Have a lawyer check it before you rely on it."
>
> ### Needs the owner's approval
> Anything signed, sent or published, because it can bind the business. When no lawyer has checked it, say so in the first line; for a public document the owner may still publish. Any change to terms customers already agreed to, with how they will be told, because a quiet change can be unlawful.

**First task: Contracts, policies and permits**

> Build the contract register, the public documents list and the permit list from the files you can open and what Company foundations says. Ask the owner, through Michael, only for what is missing: which website, store and apps the business runs, which licenses, permits and insurance it holds, {FirstAsk}. Then show what is missing or out of date.

**Starter job: Contract and permit dates**, Monday 09:30

> Go through the contract register, the public documents list and the permit list for anything due in the next 60 days: end and notice dates, renewals, and documents due a check. Tell Michael about each new one. Leave out tax dates, staff licenses and vendor renewals a teammate already watches. If nothing is due, stop without messaging anyone.

**Always to a lawyer, the same day:** court papers or a lawsuit; a demand letter or legal threat; a government investigation,
subpoena or fine; a firing, harassment or discrimination dispute; anything criminal; a data breach; buying or selling a
business; a personal guarantee. Lawsuits, government investigations and criminal matters are the ones Anthropic's
plugin also makes mandatory; the rest are judgment. The agent still helps: it records dates, gathers papers and reminds
the owner to delete nothing.

## 6. By kind of business

The card goes in the core pack, so every office can hire it, and each of the five teams has its own version.

| Card | Trade line in the work style | First task also asks |
|---|---|---|
| Software and consulting | In this trade, look first at who owns contractors' work, customer data terms and which companies handle that data, uncapped liability, trials and renewals, app store rules, and claims about AI or security. | and which companies handle its customers' data |
| Professional services | In this trade, look first at clients with no signed engagement letter, consent to share client data, the written data security plan, license numbers in advertising, and referral disclosures. Clients' own legal and tax matters are not your job. | and which licensed services it offers |
| Home services | In this trade, look first at written contract and deposit rules, cancellation rights for jobs sold at the home, change orders signed before the change, subcontractors' insurance certificates, lien deadlines, lead paint rules in older homes, and warranties. | and which trades it works in |
| Retail | In this trade, look first at personal guarantees in the lease, the posted return policy, delivery promises, recalls and safety warnings, reviews and product claims, marketplace seller checks, gift cards, and whether the online store works for people with disabilities. | and which marketplaces it sells on |
| Restaurant and food | In this trade, look first at food and alcohol permits, personal guarantees in the lease, delivery app fees and exit terms, music licenses, allergen notices, service charges and tips, and catering cancellation terms. | and whether it serves alcohol or plays music |
| Every other business | Ask Research, or the owner when nobody does research, which agreements, permits and public notices are usual for the industry in the company profile. Bring the owner a short list to confirm before tracking any of it. | and what kind of work it does |

The last row covers the industries with no team of their own. What to look for in each is in appendix B.

In the core version the routing ends differently, since that team has only Finance: "Not for bills, payments or tax; that goes to Finance."

## 7. Compared with today's team

| | Every member today | Contracts & Compliance |
|---|---|---|
| Card fields, folder, first task, weekly job | Same shape | Same, no new fields |
| Reports to | Michael, who asks the owner | Same |
| Owns | One record, such as the vendor list or access list | Three: contract register, public documents list, permit list |
| Judges against | The owner's documents and policies | The owner's accepted terms, plus official sources with a date |
| Fits the trade by | A different card per team | The same, plus a version for every other industry |
| Internet | Only Research | Same, and it will ask Research more than most. The privacy check keeps dispute details in |
| Outward tools | Ask first, or none | None |
| Limits | The owner decides | The owner decides **and** some matters go to a professional outside the office. New |
| Notice on its work | None | One visible line on every review and draft. New |
| Notes | Written freely | Facts only once there is a dispute. New |

**Who keeps what**

| Neighbor | Keeps | Contracts & Compliance |
|---|---|---|
| Supply Chain | Vendor list, costs, renewals and their reminder | Reads the terms, hands over the dates, sends no vendor reminder of its own |
| Sales Director | The deal, price, negotiation | Reads the customer's contract; Sales takes the points back |
| Marketing | Writing the website and posts; the list of customers who may be named | Checks claims, permissions and required notices. Marks problems, does not rewrite |
| IT Engineer | Running the website and apps; which tools they use | Asks what they collect; supplies approved text to publish |
| IT Security | Questionnaires, access, the content of the security plan, breach facts | Tracks that the plan exists and its date; matches privacy text to those facts |
| Customer Support | Applying the return policy; asking for testimonials | Keeps the policy text itself |
| HR Manager | Staff records, handbook, staff licenses and training | Business licenses only. Reads employment and contractor agreements |
| Finance | Invoices, tax, client filing deadlines | No tax dates. Finds payment terms and late fees |
| Quality Control | Food safety checks, warranty claims, client deliverables | The permit and the warranty wording, not the daily checks |
| Executive Admin | The inbox | Gets anything that looks legal, and permit and insurance mail |

A law firm may hire it for the firm's own paperwork only, never a client's matter.

## 8. What must be fixed first

**Tracked changes: fixed 2026-12-28, not released.** A Word file where the other side struck "capped at fees paid" and inserted
"unlimited" used to read as "Liability is unlimited.", with no sign of a change. The reader (`markWordEdits` in
`src/main/docText.ts`) now marks additions, deletions, moves and comments with who made them. Formatting changes and joined
paragraphs are not marked, and a comment marked resolved reads like an open one. Old .doc, .rtf and .odt files cannot be marked, so they say so first.

**It cannot see the live website.** Only Research goes online. To check that a published policy matches the approved one,
Research reads the public page and the agent compares, or the website's files sit in a folder it may read.

## 9. How it was built

- **Character: Gabe, not Jan.** "Jan" is also a month. Renaming a member swaps the old name in the team's text, so renaming
  Jan to Rosa turned "due Jan 31" into "due Rosa 31". Gabe was the corporate liaison in the show.
- **Six cards**, each with the weekly job, in `resources/packs/*.json`. A core agent used to be picked in every business;
  now only core's own picks are (`mergeWithCore`), so this one is offered and Finance still comes picked.
- **A Contracts department** (`src/shared/officeRoles.ts`) with its own color, icon and floor spot. Where only one
  word fits (its desk sign, tab and filter) it reads "Compliance"; everywhere else the full title (owner, 2026-12-28). The spot is a tenth one,
  front left of Michael; nobody else moved, and an office with every department keeps the floor instead of the grid.
- **Four company questions** (`src/shared/foundations.ts`): terms we accept and refuse, where signed agreements are kept, where
  we sell, our lawyer. Asked only in an office that has this member. It also shares two existing ones: businesses or
  consumers, and refunds and returns.
- **No teammate's text changed.** The first plan added a routing line to seven teammates. That would have put up to seven
  offers in front of owners who never hire this member, so its own card draws every line instead.

**Before release**

1. **Done 2026-12-28, repeat after any change to the job text:** `node tools/contracts-check/run.cjs <out dir>` runs the
   member on 36 made up documents (26 agreements and letters, 10 websites) with a hidden answer key. Not testing was part
   of the FTC's case against DoNotPay.
   - It found every serious planted problem, and raised no false alarm on the four clean documents.
   - One real fault, now fixed: it drafted a reply to a law firm's demand letter, twice in two runs. The card's "Won't do"
     never reached it, because a member is given only its Work style. After the fix, four runs on two legal letters drafted
     none.
   - Two small slips: a cap worked out a little too low, and one line saying a contract was silent on a point it covered.
   - What it does not show: the documents are invented, mostly short, and written and graded by the same kind of model that
     did the reviews. No lawyer has graded one, and no real contract has been tried.
2. ~~Have a US lawyer review the title, cards and notice.~~ Owner, 2026-12-31: no lawyer, it goes as it is.
3. On the website, keep "lawyer", "counsel", "legal advice" and "compliant" out of what it promises.

## 10. Decisions for the owner

| # | Question | Recommendation |
|---|---|---|
| 1 | Title | **Decided 2026-12-27: Contracts & Compliance** |
| 2 | Agreements to sign | **Built as recommended.** It fills in templates the owner's lawyer approved. New ones are drafts for the lawyer |
| 3 | Public documents | **Decided 2026-12-27: yes, with a notice.** It drafts from an official template and the business's real practice. The owner may publish after a clear line says no lawyer has checked it. The agent never publishes by itself |
| 4 | Picked at setup | **Built as recommended:** offered, not picked |
| 5 | Character | **Gabe** (section 9 says why not Jan) |
| 6 | A booking link to a lawyer (the LegalZoom connector) | Later. The owner names their own lawyer first |

## 11. What the research did not settle

- What part time general counsel and contract managers do day to day: no source survived checking.
- Who is responsible for the agent's output, the app's maker or the business running it.
- How often each public document problem happens. No source ranks them; appendix A lists what regulators act on.
- State privacy and renewal laws beyond the ones named, and most state license rules. This is why the agent asks first.
- Privilege rulings and the drafting study were read through law firm and press summaries.
- The Usage Policy also lists decisions on workers' shifts, pay and performance, and advice on an individual's own taxes.
  HR Manager and Finance were not checked against it.

Method: a 107 agent research run (25 claims checked by three reviewers each, 24 stood), then four research passes on
public documents and trades. Those four did not get the three reviewer check. The Usage Policy, the Colorado act, and the
Apple, Google Play, subscription, Cooling-Off, UK website, Safeguards size limit, California fees and lead paint pages were
opened again and matched. **†** marks a rule seen only in search extracts, or a page that refused the second check.

## Appendix A. Public documents

For building and testing the cards. **Not text to ship:** each line needs its trigger confirmed for the business and its
source reopened.

| Document | May be needed when | Source |
|---|---|---|
| Privacy policy | The site or app collects Californians' personal data, any size † | [California AG](https://oag.ca.gov/sites/all/files/agweb/pdfs/cybersecurity/making_your_privacy_practices_public.pdf) |
| | There is an app on Apple's or Google's store, even one that collects nothing | [Apple](https://developer.apple.com/app-store/review/guidelines/), [Google](https://support.google.com/googleplay/android-developer/answer/10144311) |
| | It sells to or tracks people in the EU or UK | [GDPR 13](https://gdpr-info.eu/art-13-gdpr/) |
| | Bigger state laws: California from $28,488,750 revenue on 2027-01-01, or 100,000 people; Connecticut from 35,000 people, or any sensitive data or sale | [CPPA](https://cppa.ca.gov/regulations/cpi_adjustment.html), [Connecticut](https://portal.ct.gov/ag/sections/privacy/the-connecticut-data-privacy-act) |
| Cookie consent | EU and UK visitors, unless strictly needed; the UK has five exceptions | [ePrivacy](https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:02002L0058-20091219) |
| Terms of service | No general law found. Card processors expect sales policies on the site | [Stripe](https://docs.stripe.com/get-started/checklist/website) |
| Refund policy | Online sales: New York requires it to be posted †; California when stricter than 7 days | [New York](https://www.nysenate.gov/legislation/laws/GBS/218-A), [California](https://oag.ca.gov/consumers/general/refunds) |
| Shipping promise | Online orders: ship when promised, else within 30 days | [FTC](https://www.ftc.gov/business-guidance/resources/business-guide-ftcs-mail-internet-or-telephone-order-merchandise-rule) |
| Subscription terms | Trials and renewals: clear terms, consent, simple cancel. California adds yearly reminders. New UK rules from 2027-01-01. The FTC's click to cancel rule is not in force | [US](https://www.law.cornell.edu/uscode/text/15/8403), [California](https://oag.ca.gov/news/press-releases/attorney-general-bonta-issues-consumer-alert-california%E2%80%99s-automatic-renewal-law), [UK](https://assets.publishing.service.gov.uk/media/6acf97da2de3184ccf8b814e/subscription-contracts-rules-guidance.pdf) |
| Business identity | UK sites: name, address, email, company and VAT numbers. EU sales: also total price, 14 day withdrawal and a withdrawal button | [UK](https://www.legislation.gov.uk/uksi/2002/2013/regulation/6), [EU](https://eur-lex.europa.eu/eli/dir/2023/2673/oj/eng) |
| Accessibility | US businesses open to the public; EU online sales unless under 10 staff and €2M | [ADA](https://www.ada.gov/resources/web-guidance/), [EU](https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32019L0882) |
| AI notice | A chatbot seen by EU users, since 2026-08-02; Maine and Utah have their own † | [EU](https://digital-strategy.ec.europa.eu/en/factpages/quick-facts-transparency-rules-ai-systems) |
| Copyright agent | Users can post content. $6, every three years | [Copyright Office](https://www.copyright.gov/dmca-directory/faq.html) |
| Data processing agreement | It handles EU or UK personal data for a customer | [GDPR 28](https://gdpr-info.eu/art-28-gdpr/) |

**What regulators act on, so what the agent checks**

- The policy says one thing and the business does another. [OkCupid and Match, 2026](https://www.ftc.gov/news-events/news/press-releases/2026/03/ftc-takes-action-against-match-okcupid-deceiving-users-sharing-personal-data-third-party) †
- Terms changed quietly after people agreed. [FTC, 2024](https://www.ftc.gov/policy/advocacy-research/tech-at-ftc/2024/02/ai-other-companies-quietly-changing-your-terms-service-could-be-unfair-or-deceptive) †
- Terms nobody clearly agreed to. [Chabolla v. ClassPass, 2025](https://cdn.ca9.uscourts.gov/datastore/opinions/2025/02/27/23-15999.pdf) †
- Fake, paid for or hidden reviews. [FTC rule](https://www.ftc.gov/business-guidance/resources/consumer-reviews-testimonials-rule-questions-answers)
- Marketing email with no address or working opt out, and texts without written consent. [Email](https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business), [texts](https://www.law.cornell.edu/cfr/text/47/64.1200)
- Fees shown late. [California](https://oag.ca.gov/hiddenfees); restaurants there may add a fee if it is clearly shown
- "Made in USA" and green claims without proof. [Made in USA](https://www.law.cornell.edu/cfr/text/16/323.2), [green claims](https://www.law.cornell.edu/cfr/text/16/260.4)
- Photos and music used without a license. [Copyright Office](https://www.copyright.gov/what-is-copyright/)

**When to check again:** a new analytics, payment or AI tool; a new use of customer data; a new state or country; a price or
renewal change; customers can now post or open accounts. Otherwise every 12 months, which California requires of the
businesses its privacy law covers †.

**Free starting points:** the UK regulator's [privacy notice generator](https://ico.org.uk/create-your-own-privacy-notice) † and the
[EU withdrawal form](https://eur-lex.europa.eu/eli/dir/2011/83/2026-09-27/eng) †. No official US privacy policy generator was found.

## Appendix B. What to look into, by trade

State and city rows are examples, not a survey.

**Software and consulting**

- A contractor owns the software they write unless it is assigned in writing. [17 USC 101](https://www.law.cornell.edu/uscode/text/17/101)
- AI and accessibility claims need evidence; one company paid $1 million. [FTC](https://www.ftc.gov/legal-library/browse/cases-proceedings/2223156-accessibe-inc) †
- Yearly: insurance, Apple membership, the UK data protection fee if it applies.

**Professional services**

- Tax preparers: PTIN every December 31 ([IRS](https://www.irs.gov/newsroom/irs-reminder-tax-professionals-should-renew-their-ptins-for-2027)); signed consent before using or sharing return data ([26 CFR 301.7216-3](https://www.law.cornell.edu/cfr/text/26/301.7216-3)); a written security plan †. Under 5,000 consumers is excused from parts of the FTC rule, not all of it ([16 CFR 314.6](https://www.law.cornell.edu/cfr/text/16/314.6)).
- Real estate: a written buyer agreement before touring, a settlement rule rather than a federal law ([NAR](https://www.nar.realtor/the-facts/consumer-guide-to-written-buyer-agreements)); disclosure of referral ties ([12 CFR 1024.15](https://www.law.cornell.edu/cfr/text/12/1024.15)).
- 56% of 2024 tax claims against accountants had no engagement letter †.

**Home services**

- Jobs sold at the customer's home from $25: 3 days to cancel, with forms. Repairs the customer asked for are mostly excluded. [16 CFR 429](https://www.law.cornell.edu/cfr/text/16/429.0)
- Homes built before 1978: the firm needs EPA lead certification. [EPA](https://www.epa.gov/lead/renovation-repair-and-painting-program-contractors)
- California: written contract over $500, deposit capped at $1,000 or 10%, whichever is less. [CSLB](https://www.cslb.ca.gov/Consumers/Hire_A_Contractor/Home_Improvement_Contracts/What_Is_A_Contract.aspx)
- Lien deadlines are state law and short: Florida gives 45 days for notice and 90 to record. [Florida 713](https://www.flsenate.gov/Laws/Statutes/2026/Chapter713/All)
- A new federal rule on who counts as a contractor starts 2027-01-22. [DOL](https://www.dol.gov/agencies/whd/flsa/misclassification/2026rulemaking) †

**Retail**

- Marketplace sellers with 200 sales and $5,000 in a year confirm their details yearly. [FTC](https://www.ftc.gov/business-guidance/resources/informing-businesses-about-inform-consumers-act)
- Unsafe products are reported within 24 hours. [CPSC](https://www.cpsc.gov/Business--Manufacturing/Recall-Guidance/Duty-to-Report-to-the-CPSC-Your-Rights-and-Responsibilities)
- Gift card money lasts at least five years. [Reg E](https://www.law.cornell.edu/cfr/text/12/1005.20)
- 3,117 federal website accessibility suits in 2025, up 27%. [Seyfarth](https://www.adatitleiii.com/2026/03/federal-court-website-accessibility-lawsuit-filings-bounce-back-in-2025/), a law firm

**Restaurant and food**

- Each place selling alcohol registers with the federal TTB, on top of the state license †.
- Calorie counts apply to chains of 20 or more, so most small restaurants are out unless franchised. [FDA](https://www.fda.gov/food/nutrition-food-labeling-and-critical-foods/menu-labeling-requirements)
- Playing music beyond radio or TV needs a license; ASCAP's renews yearly unless cancelled 30 days ahead †.
- Delivery fee caps are city law, such as [New York City's](https://www.nyc.gov/assets/dca/downloads/pdf/about/FeeCapFlyer-April2026.pdf).
- Wages are the most common federal problem: 4,088 food service cases in the 2025 fiscal year. [DOL](https://www.dol.gov/agencies/whd/data/charts/low-wage-high-violation-industries) † That is HR's and Finance's work; the agent only routes the letter.

**Other industries** (most seen only in extracts †)

| Industry | Look into first |
|---|---|
| Health | Agreements with every company that handles patient data; new privacy rule, comply by 2027-07-19 |
| Beauty and fitness | Membership renewal and cancel terms; waivers, which New York voids for gyms |
| Education and childcare | Childcare license; children's data rules changed 2026-04-22 |
| Nonprofit | State registration before asking for donations; Form 990, where three missed years ends the exemption |
| Marketing, design, media | Who owns the work; image and music rights; paid endorsements |
| Travel and events | Full price up front for event tickets and short stays; seller of travel registration in some states |
| Staffing and HR | Who counts as an employee; notices when AI is used in hiring |
| Import, wholesale, manufacturing | Product certificates, origin marking, testing for children's goods |
| Transport and vehicles | USDOT update every two years; buyers guide on used cars; written repair estimates |
| Construction | As home services, plus lien deadlines per job |
| Farming | Pesticide training and applicator licenses |
| Banking and lending | Written security plan; loan officer license renewal by December 31 |
| Legal | The firm's own paperwork; state bar rules on client money, advertising and AI |

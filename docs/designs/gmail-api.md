# Gmail through the Gmail API (`gmail.modify`)

Status: owner chose the move on 2026-12-21. Step 0, the probe, was answered on 2026-12-23
(below). Steps 1 to 5 were built the same day, behind `GMAIL_SIGNIN`, which stays off in releases.
Step 6, the live check, passed on 2026-12-23. Left: Google's steps. Replaces decision GS-3 of
[gmail-signin.md](gmail-signin.md) (IMAP and SMTP with `https://mail.google.com/`). Everything else
decided there stands: one Google project, the mailbox linked to the Google account (GS-5), several
Gmail accounts per business each given to its own members (GS-R1), the `GMAIL_SIGNIN` flag (GS-6),
and the approved screens.

## Why

Google sent the submission back on 2026-12-21. Its FAQ allows `https://mail.google.com/` only for an
app that must permanently delete mail, and tells IMAP and SMTP apps without that need to move to the
Gmail API. We never permanently delete mail. See `docs/google-verification.md`.

`gmail.modify` alone is listed as enough on every method we need: messages list, get, modify,
batchModify, send; attachments get; labels list, create; drafts create, get, send, delete; threads
get; getProfile. It is still a restricted scope, so the yearly CASA assessment stays.

## Scope

- **Changes:** only mailboxes signed in with Google.
- **Stays:** app password Gmail, iCloud, Yahoo, Zoho and Other keep IMAP and SMTP, untouched. Every
  member tool, access rule, approval, screening step and screen keeps its behavior.
- **Not in scope:** push notifications, new Gmail features, moving app password Gmail to the API.

## Design

`MailService` already talks to mail through two small interfaces, `ImapLike` and `SmtpLike`
(`src/main/mail.ts`), and picks the login by `MailSecret`: a string is an app password, an object is
a Google token. So the move is a second implementation behind the same two interfaces.

```text
member tools, approvals, email tab
              |
         MailService            (rules, send once, handled mail: unchanged)
              |
     createImap / createSmtp
        |                |
  app password       Google token
  ImapFlow,          GmailApiClient   (new, src/main/gmailApi.ts)
  nodemailer         fetch to gmail.googleapis.com, no new dependency
```

How each call maps:

| MailService asks | Gmail API |
|---|---|
| connect | `getProfile`; the address must be the mailbox's |
| list folders | `labels.list`, shown as INBOX, `[Gmail]/...` with their special use, and the owner's labels |
| search | `messages.list` with label ids and a built `q` |
| fetch headers, envelope, flags | `messages.get` format metadata |
| read whole message | `messages.get` format raw |
| structure, one part | `messages.get` format full, `attachments.get` |
| mark read | remove `UNREAD` |
| label | add the label, created when missing |
| archive | remove `INBOX` |
| junk | add `SPAM`, remove `INBOX` |
| draft | `drafts.create` |
| send | `drafts.create`, then `drafts.send` (point 3) |
| `References` search | the parent's thread, kept to messages that name it |
| our own Message-ID | `X-Dbm-Send`, a random value in our own header (point 3) |

### Things that need care

1. **Message ids.** IMAP ids are small numbers; Gmail ids are 64 bit hex, too big for a JavaScript
   number, and some are all digits. API ids get a `g` in front (`g18c5f3...`, `archive:g18c5f3...`).
   Every place that turns an id into a number or sorts by it changes: `parseMessageId`, `uidOf`,
   `searchIds`, `organize`, `byMessageId`, `lastFromThem`, `findOriginal`, the archive route's
   `Number(v)`, `MailHandledStore`, and the member tool's words ("a plain number") in
   `resources/md-mail-mcp.cjs`. Plain numbers stay valid for the other providers. A numeric
   id from before a switch is refused with "search again", never guessed.
2. **Order.** `messages.list` gives the newest date first, across pages (probed; Google does not write
   it down). A list gives ids only, so the client keeps Google's order.
3. **Send once.** Gmail replaces our Message-ID on every kind of send, and in drafts, and keeps no
   trace of it. So looking in Sent for our own id, as today, can't work. What does work:
   - Every send makes a draft first. The draft's id, its thread and a random `X-Dbm-Send` value go in
     the send journal before `drafts.send` is called.
   - A draft can be sent only once: a second `drafts.send`, even at the same moment, is refused with
     404 and one email goes out. So a lost answer is retried with the same draft, never a new one.
   - On a 404, the draft's thread is read for a SENT message with our `X-Dbm-Send`. Found: it was
     sent. Not found (someone deleted the draft): "may have gone out", as today.
   - An app stopped mid send looks in the thread the same way. It does not send by itself.
   - A lost answer to `drafts.create` leaves at most a spare draft, never a second email. The next
     try looks for it by `X-Dbm-Send` among the drafts and uses it.
   - After a send the real Message-ID is read back and recorded, so replies and the email tab find it.
   - A draft that is still there after a failed send is taken back before the member hears "Not sent",
     so the same email in other words can't become a second one. Only a delete that Gmail confirms,
     with nothing in Sent, counts as not sent. If the draft can be neither found in Sent nor taken
     back, the member hears that it may have gone out.
   - Customers' mail programs can see the header, so its value says nothing: random letters only.
4. **Search text is not commands.** Quotes do NOT stop Gmail's operators: `"subject:x"`, `"a OR b"`
   and `"{a b}"` all ran as commands in the probe. So a member's words are put in small letters,
   everything but letters and digits becomes a space, and the rest goes in quotes. Probed: `in:spam`,
   `don't miss`, `CAFÉ` and `no. 12-B` find their text, and the operators above do nothing. A from
   search takes an email address, checked as one, or cleaned words. Results labelled SPAM, TRASH or
   DRAFT are dropped after the fetch too, whatever the query said.
5. **Threads.** A draft or send that answers an email carries `threadId`, `In-Reply-To`,
   `References` and a matching subject. Probed: with `threadId` it joins, by headers alone it does not.
6. **Limits.** 6,000 units a minute per account; a header read is 20, a full read 60, a send 100. A
   20 message search is about 400. The client reads at most 5 at a time and waits and retries on 429
   and the 403 rate reasons, never on a send that may have gone out. Reads also keep a pace, one per
   account: a burst of 1,500 units, then 70 a second (live check 2026-12-23: a member paging through
   a big inbox was refused). A full page of 50 then takes about 15 seconds when it follows others.
7. **Big inboxes.** `messages.list` gives 500 ids a page. A search stops at 10,000 ids and says "at
   least"; a stopped list never prunes the handled mail record.
8. **Handled mail on a switch.** A mailbox with Keep mail in the inbox has its answered mail recorded
   by IMAP id. Switched to the API with nothing done, that mail would come back as new work. Before
   the app password is deleted, the switch reads each recorded message's `X-GM-MSGID` over IMAP
   (Google documents it as the same id in decimal) and rewrites the rows. When the old password no
   longer works, inbox mail that is read and no newer than the last handled row is recorded instead.
   If the record cannot be written, the switch is refused and the old login stays. The old rows stay
   beside the new ones until the first search, so a switch that is not saved loses nothing. Going back to an
   app password carries the record back the same way.
9. **Errors.** 401: forget the token, one fresh try, then the account needs you. 403 `domainPolicy`:
   "Your Google Workspace admin has turned off Gmail for apps." 403 API not enabled: a build problem,
   not the owner's; logged, and never "sign in again". 429, 5xx and no network: passing.

## Behavior changes

| Who | Today (sign in build, never released) | After |
|---|---|---|
| Owner, consent screen | "Read, compose, send and permanently delete all your email" | "Read, compose, and send emails" |
| Owner, Workspace | IMAP must be allowed by the admin | IMAP does not matter |
| Members | A message id stops working once the mail is archived | The id keeps working after archive |
| Owner, Gmail's Drafts | A send goes straight out | A send shows in Drafts for a moment first |
| Members, huge inbox | Exact total | "At least" past 10,000 |
| Everyone else | | No change |

The sign in tip loses "delete": "Google asks to read, write and send mail. Members only do what you
allow on their Access tab."

## Steps

0. **Probe. Done 2026-12-23** with `tools/gmail-probe/run.cjs`, a developer script that is not in the
   app, on a real Gmail account with `gmail.modify` only. Results:

   | Question | Answer |
   |---|---|
   | Is our Message-ID kept? | No: `messages.send`, upload and draft all replace it. Our own header is kept |
   | Can one draft go out twice? | No: the second try is refused (404), one copy in Sent |
   | Is the sent email found after a lost answer? | Yes, in the draft's thread by our header, for replies too |
   | Order across pages | Newest date first |
   | Text that is not UTF-8 | `full` gives UTF-8 (windows-1252 and Shift_JIS), while the header still names the old charset: do not decode again |
   | Attachments | Byte for byte the same, by raw and by `attachments.get`, in drafts and in Sent |
   | Label and words together | Both apply |
   | New mail in search | Under 1 second for sent mail, 2 to 4 seconds for mail put in the mailbox |
   | Mark read, archive, junk | Work; the message id stays the same |

   Not probed: the Message-ID as the customer receives it (needs a second account), and attachments
   over 300 KB. A message over 3 MB is made a draft by upload, a call the probe did not make. Nor was
   deleting a draft while Gmail is still sending it. All are checked in step 6.
1. **Ids.** Widen the id type and fix the places in point 1. No Gmail code yet; all current mail tests
   pass unchanged.
2. **Read side.** `GmailApiClient`: connect, folders, search, fetch, parts, limits, errors.
3. **Change side.** Mark read, label, archive, junk, drafts.
4. **Send side:** draft then send (point 3), with the interrupted send cases.
5. **Sign in.** `GMAIL_SCOPE` becomes `gmail.modify`; the test after sign in uses the API client; the
   handled mail rewrite on a switch; the tip's words. IMAP words stay for app passwords only.
6. **Prove it.** Full test suite and typecheck, then the test account in the dev office: read,
   attachment, a 20 MB attachment, draft, approved send, a customer's reply from another account
   joining its thread, reply in thread, label and archive, junk, switch from an app
   password, two Gmail accounts given to two members, remove.
7. **Google.** Below.

The flag stays off through all of it, so a half finished move can ship in a normal release unseen.

### Live check results (2026-12-23, a real Gmail account in the dev office)

| Check | Result |
|---|---|
| Search and read | Works, on an inbox of 937 emails |
| Paging fast through a big inbox | Refused by Gmail a few times. Fixed: reads keep a pace per account. Seen live after the fix: 10 pages of 50 in about two minutes, no refusals, longest wait 52 seconds |
| Save an attachment | Works: a 127 KB picture, and an 18 MB PDF identical to the original (same SHA-256) |
| Draft | Saved. It stays in Drafts after the reply goes out, because the app never deletes mail |
| Archive with a label, then open by the same id | Works, one email and hundreds in batches |
| Mark as junk | Works, and the email no longer shows in a search |
| `in:spam` typed in a search | Treated as plain words |
| Approved send, as a reply | Sent once |
| Approved send with the 18 MB PDF (upload path) | Sent once, same size in Sent |
| A customer's reply | Arrived, and the member found and read it |
| Two Gmail accounts, two members | Each member lists and searches only their own |
| Keep mail in the inbox | Filed mail is labelled, stays in the inbox and leaves the member's search |
| Switch from an app password to Google | Works. Two emails handled before the switch stayed handled (7 found, 9 with handled mail) |
| Remove the mailbox, then its Google account | The member's mailbox list is empty; the other member's mailbox is untouched |

## Tests

One fake Gmail server (`fetch` injected), used by every case below:

- The existing mail service behaviors run against both clients: search, read, attachment, archive,
  keep in inbox, junk, draft, reply threading, last email, original email tab.
- Ids: an all digit hex id is not read as an inbox number; old numeric ids are refused after a switch.
- `in:spam`, `subject:x`, `OR`, braces, minus and quotes in search text run as words; SPAM, TRASH and DRAFT results dropped.
- Send: answer lost before and after Google took it, the draft deleted by the owner in between, app stopped mid send, repeat within 10 minutes;
  never two emails, never "sent" when it was not.
- 401, `domainPolicy`, API off, 429, 5xx: right words, right row marked, no retry of a send.
- Switch with handled mail: rows rewritten; broken old password; store that cannot write.
- Search past 10,000 ids says "at least" and prunes nothing.
- GS-R1: two accounts, two members, no token or result crosses over.

## Before the flag goes on (from the 0.7.2 ship review, 2026-12-23)

- **Switching a very big inbox whose app password stopped working.** `readBy` stops at the newest 10,000 read
  messages and `carryHandled` does not look at `capped`, so older handled mail would come back as new. Refuse
  the switch, as GA-5 does for the other cases, or read on.
- **The sent email's real Message-ID can't be read back.** The send is reported and recorded under our own id,
  which Gmail replaced, so a later reply may not thread. Read it again before falling back.

## Google steps (owner's account, each asked before it is done)

1. Turn on the Gmail API in `dontbemichael1`. Done: on since 2026-12-23 or before.
2. Done 2026-12-23. Together with the new video link, in one save (owner, 2026-12-23; steps in
   `docs/google-verification.md`): in Data access remove `https://mail.google.com/`, add
   `https://www.googleapis.com/auth/gmail.modify`, keep Email productivity.
3. New wording:

   > The business owner connects a mailbox, such as sales@ or support@, so that one AI assistant the
   > owner picks can read new mail and attachments, label it, archive it, move spam out of the inbox,
   > and draft or send replies. The owner chooses for each assistant whether replies go out at once,
   > only after the owner approves each one, or stay as drafts. Narrower scopes are not enough:
   > gmail.readonly cannot label, archive, draft or send; gmail.compose and gmail.send cannot read or
   > file mail; gmail.labels cannot change the labels on a message. The app never permanently deletes
   > the owner's mail. Mail stays on the owner's computer and is sent only to the AI model service the
   > owner uses (Claude by Anthropic). It is never sold, used for ads or used to train AI models.
   > There is no Don't Be Michael server. The owner can remove access in the app or in their Google
   > account.

4. Before recording, remove Don't Be Michael from the test account's connected apps in Google. The
   app asks Google to keep earlier permissions, so an old full access grant would otherwise show up
   and the scopes would not match.
5. Record the video from the shot list in `docs/google-verification.md` and save its link: done
   2026-12-23 (https://youtu.be/BlXiV8yEKwo). Reply to Google's email: sent
   2026-12-23, text there.

## Risks

- **Google may still refuse or ask again.** `gmail.modify` is the scope Google's own pages point to,
  so the odds are better, not certain.
- **Another review wait.** Google quotes six weeks for restricted scopes, not guaranteed.
- **Two mail engines to keep.** Contained by the shared interface and by running the same tests on
  both.
- **Gmail API charges** start April 1, 2027 above a daily free allowance (quota page). The project is
  shared by every owner, so usage counts together. Check usage before then.

## Decisions taken

| # | Decision | Why |
|---|---|---|
| GA-1 | Gmail API with `gmail.modify` for signed in mailboxes | Owner, 2026-12-21 |
| GA-2 | Second client behind `ImapLike` and `SmtpLike`, not a new mail service | Rules and approvals stay in one place |
| GA-3 | `fetch`, no Google library | Calendar and Drive already work this way |
| GA-4 | Draft, then send, for every email; a retry reuses the same draft | Probed: Gmail replaces our Message-ID, and refuses to send one draft twice |
| GA-5 | Refuse the switch when handled mail cannot be carried over | Answered mail must not come back as new |

NO OPEN DECISIONS

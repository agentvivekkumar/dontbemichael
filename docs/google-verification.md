# Google verification: scope reasons and demo video

What to paste into Google's verification form for the Don't Be Michael desktop app (Google Cloud
project `dontbemichael1`, Desktop app client "Don't Be Michael desktop app"), and the shot list for
the demo video Google asks for. The branding check passed on 2026-12-10, after the website fixes in
`TODOS.md`, so this part can be submitted now.

## The scopes the app asks for

From `src/shared/google.ts`:

| Scope | Google's tier | Needs a reason in the form |
|---|---|---|
| `openid` | Non sensitive | No |
| `email` (`.../auth/userinfo.email`) | Non sensitive | No |
| `https://www.googleapis.com/auth/drive.file` | Non sensitive | No |
| `https://www.googleapis.com/auth/calendar` | Sensitive | Yes |

Only Calendar triggers the review. The other three are listed below in case the reviewer asks.

## Scope reason: `https://www.googleapis.com/auth/calendar`

Paste into "How will the scopes be used?" for this scope:

> Don't Be Michael is a free, open source desktop app (Mac and Windows) that runs a small business's
> team of AI assistants on the owner's own computer. The business owner signs in with Google and then
> chooses, for each assistant, whether it may not use the calendar, only read it, or also change it.
>
> With this scope the app:
> 1. Lists the owner's calendars so the owner and the assistant can pick which one to work in.
> 2. Reads events and free/busy times so an assistant can answer "what is on my calendar this week"
>    and find a free slot for a meeting.
> 3. Creates, moves and deletes events, and adds a Google Meet link, when the owner has given that
>    assistant permission to change the calendar, for example to book a call the owner asked for.
> 4. Records the owner's answer (yes, no or maybe) to an invitation the owner received.
> 5. Shows the owner the day's events on the app's own Today card, from the owner's own calendar and
>    the calendars the owner can add events to, read on the owner's computer about every 15 minutes
>    and never stored, so the owner sees what is coming next and can join a call.
>
> Guests outside the owner's business are only invited or emailed when the owner's own settings allow
> that assistant to send email; otherwise the app asks the owner first. An assistant reads or changes
> calendar data only on the owner's request. Calendar data stays on the owner's computer and is sent
> only to the AI model service the owner uses to run the team (Claude by Anthropic) as part of a task
> the owner asked for; what the Today card shows is never sent anywhere. It is never sold, never used for advertising and never used to train AI models. The sign in is
> stored encrypted on the owner's computer; there is no Don't Be Michael server. The owner can remove
> access at any time in the app (Settings, Connections, Google, Remove) or in their Google account.

Paste into "Why are narrower scopes not enough?" if the form asks:

> The assistants work across all of the owner's calendars, not only events the app created: they list
> the owner's calendars, read free/busy across them, answer invitations other people sent, and move
> or cancel existing events at the owner's request. `calendar.events` alone cannot list calendars or
> read free/busy, and `calendar.readonly` cannot create or change events. A read only member of the
> team only ever reads; the app enforces the owner's per member choice before any call reaches Google.

**Risk to know before submitting:** Google prefers the narrowest scopes and may reply asking why the
app does not use `calendar.events` plus `calendar.calendarlist.readonly` plus `calendar.freebusy`
instead of full `calendar`. That set would likely cover every tool the app has today
(`calendar_list_calendars`, `calendar_list_events`, `calendar_get_event`, `calendar_free_busy`,
`calendar_create_event`, `calendar_update_event`, `calendar_delete_event`, `calendar_respond`). If the
reviewer pushes back, narrowing is an app change (new release, and owners sign in again), not a form
edit.

## What was submitted (2026-12-12)

Google's justification box takes at most 1000 characters, so this shorter version (970) went in,
with the demo video https://youtu.be/f_HMUhliE58 and No on all four questionnaire answers:

> Don't Be Michael is a free, open source desktop app (Mac and Windows) that runs a small business's
> team of AI assistants on the owner's own computer. The owner chooses, per assistant, no calendar,
> read only, or can change. With this scope the app lists the owner's calendars, reads events and
> free/busy times to answer questions and find meeting slots, creates, moves and deletes events (with
> a Meet link) when the owner allows it, and records the owner's yes, no or maybe on invitations they
> received. Narrower scopes are not enough: calendar.events cannot list calendars or read free/busy,
> and calendar.readonly cannot create or change events. Calendar data is used only for the owner's
> request, stays on the owner's computer, and is sent only to the AI model service the owner uses
> (Claude by Anthropic). It is never sold, used for ads or used to train AI models. There is no Don't
> Be Michael server. The owner can remove access in the app or in their Google account.

## The other scopes, if the reviewer asks

- **`openid` and `email`:** "To show the owner which Google account is connected, and to tell several
  connected accounts apart. Nothing else is read from the profile."
- **`drive.file`:** "To create files for the owner's business (for example a meeting summary in Google
  Docs) and to read or update only files the app created or that the owner opened with the app. The
  app cannot see the rest of the owner's Drive."

## Gmail: `https://mail.google.com/` (restricted, submitted 2026-12-17, sent back 2026-12-21)

Decided 2026-12-16 (`docs/designs/gmail-signin.md`, GS-2 and GS-3): a Gmail mailbox can be signed in
with Google instead of an app password, in this same project. The code ships with the build flag
`GMAIL_SIGNIN` off, so no official build asks for this scope until Google approves it. Restricted
means a separate review and, when Google's Trust and Safety team asks, a CASA security assessment
that is renewed each year.

Why the full scope and not `gmail.modify` and `gmail.send`: the app reads and sends mail over IMAP and
SMTP, the same way it does for every other provider, and Gmail accepts a Google sign in there only
with `https://mail.google.com/`. If the reviewer asks for the narrower Gmail API scopes instead, that
is a rewrite of Gmail reading and sending (GS-3 records this).

Pasted into Gmail's "How will the scopes be used?" on 2026-12-17 (850 of 1000 characters; owner
approved; saved, not submitted). "What features will you use?" is set to Email productivity only
(the choices are Email backup/takeout, Email client, Email productivity, Email reporting and
monitoring; owners do not read their mailbox in the app, so not Email client). The demo video
https://youtu.be/VijuqBS8j3U is in the form's YouTube link on 2026-12-17. Submitted for verification on 2026-12-17 (owner
approved): No on all four questionnaire answers, both acknowledgments ticked (verification
requirements met; restricted scopes need a CASA assessment, recertified yearly), Additional info
left empty. Data access status: under review. The pasted wording:

> The business owner connects a mailbox, such as sales@ or support@, so that one AI assistant the
> owner picks can read new mail in it, sort it, and draft or send replies. The owner chooses for each
> mailbox whether replies go out at once, only after the owner approves each one, or stay as drafts.
> Mail is read and sent over IMAP and SMTP with the owner's Google sign in, and Gmail accepts a sign
> in there only with this scope; gmail.modify and gmail.send do not work over IMAP and SMTP. Nothing
> is deleted. Mail stays on the owner's computer and is sent only to the AI model service the owner
> uses (Claude by Anthropic) to do the job the owner gave. It is never sold, used for ads or used to
> train AI models. There is no Don't Be Michael server. The owner can remove access in the app
> (Settings, Connections, Google, Remove) or in their Google account.

Removing only the mailbox does not cancel access at Google: the account stays for Calendar and Drive.
Removing the Google account revokes it (`removeGoogleAccount`, unless another business uses it).

### Google's reply, 2026-12-21

Not approved yet. Google says the video does not show why `https://mail.google.com/` is needed or why
a narrower permission would not do, and asks for a new video, then a reply to the same email.

What Google's own pages say about this scope:
- The verification FAQ (support.google.com/cloud/answer/13463817) and the Gmail scopes page: ask for
  it only when the app must permanently delete mail, skipping Trash. Everything else has a narrower
  scope. An IMAP and SMTP app that fails this has to move to the Gmail API.
- The XOAUTH2 page: IMAP and SMTP accept only this scope, and an app that does not make full use of it
  should move to the Gmail API.

The app never permanently deletes mail, and our submitted wording says so ("Nothing is deleted"). So
a better video is not expected to be enough while the scope stays. `gmail.modify` alone covers what
the app does (list, read, attachments, labels, archive, junk, mark read, drafts, send), going by the
scopes listed on each Gmail API method page. It is also restricted, so CASA still applies.

Decided 2026-12-21 (owner): move Gmail sign in to the Gmail API with `gmail.modify`, then change the
scope, the wording and the video together. Plan and new wording: `docs/designs/gmail-api.md`.

### Gmail demo video, second version

The scopes in the app and on the consent screen must be the same in the video, and the Cloud console
must match them when Google looks. The console is saved with the new video link, in one go (owner,
2026-12-23): a save updates the live review request at once, and Google warns it may review Calendar
again.

To save it: Data access as hello@dontbemichael.com, Add or remove scopes, untick
`https://mail.google.com/`, paste `https://www.googleapis.com/auth/gmail.modify`, Update; paste the
Gmail wording from `docs/designs/gmail-api.md`; put the approved Calendar wording ("What was
submitted" above) back in its box, which Google shows empty and requires before Save turns on; the
new video link; Save, then Confirm.

**Saved 2026-12-23** with the new video https://youtu.be/BlXiV8yEKwo (Unlisted, 2:47): Gmail is now
`gmail.modify` only, both wordings are in, features stay Email productivity. Checked after a reload.
Verification centre: under review, homepage and branding passed the same day, privacy policy in
review; Google quotes 4 to 6 weeks, with a first email in 3 to 5 days. Publishing status: In
production. The steps above are kept in case the form has to change again.

Use a test business and a test Gmail account: no real business, client or browser tab names. English
consent screen, captions or voice over. After every step in the app, show the same change in Gmail
in the browser.

1. The app and what it does, in one line.
2. Settings, Connections, Mailboxes, Add a mailbox, Gmail, Sign in with Google.
3. The unverified app screen, then the consent screen with every permission expanded and readable
   (Show all services), and the client ID readable in the address bar. Allow.
4. The mailbox connected, then given to one member on the Access tab.
5. **Read:** a new email in Gmail, then the member saying what it asks, including an attachment.
6. **Draft:** Sending set to Draft only; the member drafts a reply; the draft in Gmail's Drafts.
7. **Send:** Sending set to Send on approval; the reply approved in Needs you; the sent email in
   Gmail's Sent, in the same conversation.
8. **Label and archive:** the member files the email under a label; in Gmail it has the label, is
   read and has left the inbox.
9. **Junk:** the member moves a spam email to junk; it is in Gmail's Spam.
10. **Removing access:** Settings, Connections, Google, Remove; the app gone from the Google
    account's list of connected apps.

### Reply to Google's email of 2026-12-21 (sent 2026-12-23)

Sent from hello@dontbemichael.com as a reply in Google's own thread, with the owner's OK.

> Hello,
>
> Thank you for the review. We have updated both our scope configuration and our demo video.
>
> **Narrower scope.** We no longer request https://mail.google.com/. The app has moved from IMAP and
> SMTP to the Gmail API, and we now request https://www.googleapis.com/auth/gmail.modify as our only
> Gmail scope. The app never permanently deletes mail, so it does not need full access. The scope in
> the app, on the consent screen and in the Cloud Console is the same.
>
> **New demo video:** https://youtu.be/BlXiV8yEKwo (no sound; waiting time is cut)
>
> - 0:13 Consent screen, with the OAuth client ID in the address bar (close up at 0:18) and the full
>   access details open at 0:22
> - 0:52 Read: the assistant reads an email and its PDF attachment
> - 1:21 Draft: the reply it drafted, shown in Gmail
> - 1:40 Send: the owner approves a reply in the app; the sent reply is shown in Gmail at 1:50
> - 2:04 Label, archive and spam: the app files one email under a label and moves another to spam. In
>   Gmail, both have left the inbox at 2:10, the label is shown at 2:12 and the spam email at 2:16
> - 2:28 Remove access: the owner removes the account in the app, and it is gone from the Google
>   account's linked apps at 2:39
>
> **Why narrower scopes are not enough.** One assistant reads mail, labels and archives it, moves
> spam, and drafts and sends replies. gmail.readonly cannot label, archive, draft or send.
> gmail.compose and gmail.send cannot read or file mail. gmail.labels cannot change the labels on a
> message.
>
> **Live app.** Our released app does not request this scope. The video was recorded with a
> development build, and the publishing status is still In production.
>
> Please let us know if you need anything else.
>
> Best regards,
> Vivek Kumar
> Don't Be Michael

## Demo video shot list

Google's rules for the video: it shows the real sign in with the consent screen in English, the
browser address bar shows the OAuth client ID during consent, and it shows how the app uses the data
from each sensitive scope. Upload it to YouTube as **Unlisted** and paste the link into the form.
Aim for 2 to 3 minutes. Captions or a voice over in English help the reviewer.

**Before recording:**
- Install the released app (0.5.7 or later) in a test business, not your real one.
- Use a test Google account that is not signed in to the app yet, with two or three sample events
  this week and one invitation from another account waiting for an answer.
- Hire or pick one member and leave Google off for now.
- Make the browser window large enough that the address bar is readable.

**Shots:**

1. **The app and what it is (10 s).** The office window with the app name visible. Caption: "Don't
   Be Michael, a desktop app that runs a small business's AI team."
2. **Start sign in (10 s).** Settings, Connections, Don't Be Michael connections, Google, Sign in
   with Google.
3. **Google's consent screen (25 s).** The browser opens Google's sign in. Choose the test account.
   Pause on the consent screen so the reviewer can read:
   - the app name "Don't Be Michael"
   - the address bar, scrolled or zoomed so `client_id=380047830492-...apps.googleusercontent.com`
     is readable
   - each requested permission (calendar, files the app uses, email)
   Click Allow. Show the "you can go back to the app" page.
4. **Connected (10 s).** Back in the app, the Google line shows the test account as connected.
5. **The owner chooses access (20 s).** Open the member's Access tab, Google card. Set Calendar to
   Read only. Caption: "The owner decides, per assistant, what it may do."
6. **Reading the calendar (30 s).** Restart the member, then ask Michael or the member "what is on my
   calendar this week?" Show the answer listing the sample events. Caption: "Read: list calendars and
   events, check free time."
7. **Changing the calendar (40 s).** Set Calendar to Can change. Ask "book a 30 minute call with
   [inside test address] on Friday at 11 with a Google Meet link." Show the reply, then open Google
   Calendar in the browser and show the new event with its Meet link. Caption: "Change: create an
   event and add a Meet link, only with the owner's permission."
8. **Answering an invitation (20 s).** Ask the member to accept the waiting invitation, then show it
   as accepted in Google Calendar.
9. **Removing access (15 s).** Settings, Connections, Google, Remove. Caption: "The owner can remove
   access at any time; the app also revokes it at Google."

**Do not show:** your real business, real client names, real calendars, or any other secret.

## After submitting

Google replies by email to hello@dontbemichael.com, usually within days to a few weeks, sometimes
with follow up questions. Until it passes, owners keep seeing the unverified app screen and at most
100 Google accounts can sign in.

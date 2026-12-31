# Secrets in outgoing email and invites

Status: approved by the owner 2026-12-31 ("Build it", access codes held).

## The gap

The fixed patterns (`src/shared/dataClasses.ts`) kept passwords, keys, card and ID numbers from the
Research agent, but nothing read outgoing mail. A member on Can send could email one out alone.

## The rule

Before an email, reply or invite reaches anyone outside the business, the app reads the subject and
the text the member wrote. If it holds one of these, it is not sent. It goes on Needs you.

| In the text | What happens |
|---|---|
| Password or key, card number, government ID number, access code | Held |
| A meeting's own passcode or dial in PIN | Goes: every Zoom and Teams invite carries one |
| Bank account number | Goes: an invoice carries the business's own |
| Private link (invite, reset, signing) | Goes: ordinary mail. A web address with a name and password in it, or a Slack posting address, is a password or key and is held |

- **Can send:** held. This is the one card Can send puts on Needs you (an exception to the owner's
  2026-10-09 rule). It is not handed back at launch or when Sending changes to Can send.
- **Standing approval:** never covers one. No model is asked.
- **Send on approval:** the card says what it holds. The owner's yes sends it.
- **Draft only:** as before. The owner sends drafts.
- **Inside the business:** not held (its own mailboxes, Google accounts and domains).
- Only the owner decides such a card, never another person in the office.

**Invites.** A new event is made and its outside guests wait. A change waits whole. A new outside
guest sees the whole event, so all of its text is read; one already on it sees only what changed. If
the event holds something else by the time the owner approves, nobody is invited and the card says so.

**Quoted text.** A value in quoted lines or a "Re:" subject goes only when it stands in the email
being answered and everyone outside on the reply was on that email. If that email can't be read, the
reply is held.

**Where the value is.** On the card, and in the app's approvals file until 7 days after the decision.
Messages, memory notes, the office log, the decision record, promises sent to Michael and the folded
card show `[removed]`. The owner's own note with Ask for changes reaches the member as written, since
it may be the correction.

## Where

- `src/shared/outgoingSecrets.ts`: what is held, what goes, and taking values out of text.
- `src/main/mail.ts` `heldIn`, `src/main/google.ts` `heldForGuests` and `makeHeldCalendarChange`.
- `src/main/mailApprovals.ts` `told`, `src/main/decisionCards.ts`, `src/main/doorDesk.ts`.
- `test/outgoing-secrets.test.cjs`.

## Known limits

- Attachments and the original text of a forwarded email are not read to hold a send. When a card with files is made, the
  files are read for who decides it: one that holds any of these, or a document that can't be read, stays the owner's
  card. Photos are not read, nor is a PDF past its first 500 pages, or 50 for a scan. So an agent on Can send can send
  such a file at once, and another person can approve one in a photo or far into a long PDF (accepted by the owner for
  0.7.8, 2026-12-31).
- Patterns read shapes. "Your door code for the flat is 4471" and a password written in plain words
  or split up pass.
- A bare "Password: ..." right under a meeting link reads as that meeting's passcode.
- Some harmless text is held, such as "Password: separately by phone".

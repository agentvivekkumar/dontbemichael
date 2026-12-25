# The business dictionary: its own screen, and its words where you work

Owner, 2026-12-23: "business ontology could be overwhelming on this screen as things grow", then "does
not have to be in that dialog area as it looks not very usable as the size will grow". Three working
versions were built; the owner picked **V1 plus V3** on 2026-12-23: the full screen, with known words
marked where the owner reads.

Status: built 2026-12-24, released in 0.7.3. Words typed in an entry's form stay until Save or Cancel (ship review, 2026-12-24). Replaces the list in Settings (office-ontology.md, section 4).

```
Settings, Memory & Knowledge ── Open ─┐
a marked word ── Open in dictionary ──┼─► Dictionary tab (stays open until closed, never saved)
Look up a word ── Open dictionary ────┘
a marked word, or a found entry ─► its meaning beside it: rules, Edit, Don't mark this word
```

## 1. The screen (DictionaryView)

- **A tab**, like the case study's: one at a time, first after the hairline, its name never cut. It
  stays mounted while open, so words being typed survive a look at another tab.
- **Left:** Terms, Rules and Relationships with counts; New this month (30 days) and In no rule; who
  said it.
- **Middle:** search over every kind at once (names, other words and meanings; a term's own name
  first), A to Z or Newest first, and Add. Tick boxes: two terms can be merged ("Which name stays?"),
  and any number retired after a confirm.
- **Names** carry their department, "Oscar Finance", wherever the screen says who said it
  (owner, 2026-12-25).
- **Right:** the entry in full: meaning, other words, who said it and their words, its past, the rules
  that use it, its relationships, or for a rule the words in it. Edit, Merge into, Retire.
- Arrow keys move through the list; Esc closes the entry.
- **To approve** (owner, 2026-12-25; first called Waiting, which on the Tasks board means held on someone
  else), first on the left with the red count of Needs you while anything needs approval. One entry at a
  time (owner picked this from five drawings): "1 of 17 to approve", the entry with its card's own
  Approve, Edit, Merge into and Reject, then what comes next and Skip for now. Terms, then rules, then
  relationships, A to Z, so two that say nearly the same follow each other. A decision
  shows for 0.8 seconds where the buttons were (Approved in green, Rejected in gray) with a ring round
  the card, then the next slides in and a line over it keeps saying what was done (owner, 2026-12-25: a
  blink hid it). A skip goes straight on; skipped ones come round again at the end. One that arrives
  meanwhile never replaces the one being read, and a double click decides only one. How far the owner got is kept only
  while it is on screen. The "17 to approve" pill, here and in Settings, opens it.
  The cards still come to Needs you. An entry decided in one place leaves the other, and a card with
  nothing left closes itself and tells Michael what was chosen, also one he raises after the last
  decision. The app keeps what was chosen while it is open; a card raised after a restart for entries
  decided before it still has the Tell button.
- **Settings** keeps one line: the count, the "to approve" pill and Open.

## 2. Words where you work

- **Marked:** a card's question, a list card's question, each of several questions, a task's
  description and result, and Michael's replies. Each word once in a text, longest name first, by its
  name or its other words, plurals included. A name in capitals (IT) matches only in capitals.
- **Never marked:** a choice (a click picks it), a link, code, a file, a document in a tab, and
  anything on a suspect card, which opens nothing but its sources (suspected-scam-cards.md).
- **Emails:** a received email is drawn in a sealed frame and a draft is a field, so neither can hold
  a mark. Both list the words they use on one line instead. An email that is locked lists none.
- **Look up a word** is a book button in the top bar, beside the theme and Settings, on every view
  once there is an entry. It opens a small panel: a search ("What do we mean by…"), the four newest
  words until something is typed, Open dictionary and the count. Enter opens the first match, arrow
  keys move, Esc closes, and the meaning takes the panel's place. While a meaning is being edited the
  button waits, so nothing typed is lost.
  It first sat over Needs you; the owner found that a poor place and picked the top bar on 2026-12-24
  from four working versions (a fixed Dictionary tab, a button in the Needs you title, and matches
  shown while typing to Michael were the others).
- **Don't mark this word** stops the mark everywhere, with Undo, and the entry has Mark this word
  again. It is kept with the business (`unmarked` in `private/ontology.json`), so each business has its
  own.

## 3. What does not change

The team. What it reads (the approved copy and the context beside the foundations) is the same with or
without a mark, and no instruction changed. The owner still approves every entry.

## 4. Code

| Piece | Where |
|---|---|
| Finding words, rules on a term, search | `src/shared/ontologyWords.ts` |
| The marks in a text | `src/renderer/src/markdown/remarkWords.ts`, `WordMark.tsx`, `shell/dictionaryWords.ts` |
| The screen, and what it shares with the rest | `components/DictionaryView.tsx`, `dictionaryParts.tsx` |
| The meaning beside a word | `components/WordPop.tsx` |
| The lookup, and an email's words | `components/DictionaryLookup.tsx` |
| Not marking a word | `Ontology.ownerMark`, `ontology:mark` |

Tests: `ontology-words`, `dictionary-screen.electron`, and cases in `ontology` and `floor-view`.

## 5. Not in scope

- A handbook view (V2): it needs a chapter for every entry, which is new work for the team.
- A map of everything: people lose track of the links somewhere between 50 and 100 items.
- Marks inside a received email or a draft.

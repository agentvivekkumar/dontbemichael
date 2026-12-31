# The card being answered stays put

Status: decisions made by the owner and built, 2026-12-24, released in 0.7.3. Scope held to these two decisions.

## What the owner saw

The owner was typing an answer on a Needs you card. A new card arrived at the top and opened,
theirs folded, and they could not tell what happened or where their card went.

## Why (reproduced on the real board, made-up cards)

`AskMeTab.tsx`: `openId` undefined means "the newest". A new card is the newest, so it opens and the
open one folds. Only `setOpenId` stops that, and a question card calls it only from its bottom box.

| The owner is | A new card arrives | Typed words |
|---|---|---|
| Typing in the bottom box | Card stays open, but slides down 109 px | Kept, still typing |
| Typing in a question's own box (`PartLines`) | Card folds, new one opens, focus is lost | Kept, card shows "Draft" |
| Picking an option or a chip | Same | Pick kept |
| Reading | Same | none |
| Typing, and Michael withdraws the question | Card is gone, next one opens, nothing says why | Gone from the screen |

Every other card type keeps itself open on any focus (`FoldBody`, `onFocusCapture={pin}`).
DESIGN.md 7.8 already says "focus inside a card keeps it open"; question cards miss it.

How often, from five offices' records (counts only): 119 of 860 answers were sent within five minutes
of another question arriving; 596 of 997 questions carry options or several questions; 99 were withdrawn.

REALITY: `AskMeTab.tsx` `openKey` is the one place that decides the open card for every type.
REALITY: `answerDrafts`, `answerPicks` and `answerFiles` in the store already keep half written answers.
REALITY: `WideGone` already tells the owner why a wide card left and keeps the words.

## Decisions (owner, 2026-12-24)

| Id | Question | Answer |
|---|---|---|
| CP-1 | What happens to the open card when a new one arrives | It stays open and does not move. The new card waits folded above, with "N new above" to go to it |
| CP-2 | What happens when the question is taken back mid answer | The card stays with a line saying why and a copy button, Send off, until the owner closes it. Only with something typed, picked or attached |

### Behavior changes (the board, no team member or Michael)

| Today | After |
|---|---|
| The newest card opens until the owner picks another | The newest opens only when no card has been opened yet, or the open one has left |
| A new card pushes the open one down | The open card keeps its place on screen |
| A question taken back mid answer vanishes | It stays, says why and keeps the words |

One exception (2026-12-29): someone asking to join the office. That card is first, never folds, and the board scrolls to it,
unless the owner is typing in a card. Then nothing moves, and "N new above" goes to it.

Unchanged: a card the owner folds by hand stays folded and nothing else opens; picking a department opens
its newest card; the strip, the pill and the "for you" chips open the card they name.

## How it works

```
cards change
  |-- open card still on the board --> keep it open, hold its place, count new cards above
  |-- it left, owner's own Send -----> newest visible card opens (as today)
  |-- it left, nothing entered ------> newest visible card opens (as today)
  `-- it left, something entered ----> keep the last copy, say why, Send off --> Close --> newest opens
```

1. **Keep it open.** Once the board has settled on a card, write it to `openId` like a pick by hand. Do it
   only after the office is open and the board has had a second to fill: cards arrive one by one at launch,
   and the first to land is not always the top card. Another view and back keeps an answer in progress open; a
   card that was only read lets go, and the newest opens.
2. **Hold its place.** Before and after the card list changes, measure the card the owner is in (the one with
   focus, else the open one) and scroll by the difference. With the owner scrolled past it, the first card in view is held instead. Turn the browser's own
   scroll anchoring off here so the two never add up. When the list is too short to scroll, leave room at the end.
3. **"N new above".** In the Needs you heading, so it covers no card, while a card that arrived is above the view. It scrolls
   up and opens nothing. It goes once those cards have been seen, answered or taken back. Read out politely, once.
4. **Taken back.** Extend what wide cards do (`keptRows`, `WideGone`) to the open question card. Close needs to
   clear the entry and its draft here, since it only closes a wide card today.
   Copy covers every box and pick, not only the bottom one.

## What can go wrong

| Case | What must happen |
|---|---|
| The owner's own Send removes the card before its draft is cleared (`AskMeTab.tsx` 487 to 505) | Never shows as taken back: skip a card that is being sent |
| Two cards arrive in one refresh, or one leaves above while one arrives | One measured move, no jump |
| The department row appears or goes, or an update card shows above | Same hold: it measures the card, not the list |
| The owner is scrolling, or the open card is out of view | Only what is on screen is held; the owner's own scrolling is never undone |
| Focus is in an always open card (company foundations, dictionary) | That card is held |
| The card grows as the owner types | Its top stays, it grows down |
| A department filter hides the new card | Not counted in "N new above"; its chip marks it, as today |
| The card is open wide | Unchanged |

## Tests

One screen test on the real board, as the active window (a hidden window sends no focus events, so without focus
emulation the bottom box looks broken too). Each case checks the open card, its place, focus and the typed words:
typing in the bottom box, in a question's own box, picking, reading; two arrivals at once; a short list;
"N new above" pressed; taken back with and without words; the owner's own Send; folded by hand; launch in stages.

## Also to update

DESIGN.md 7.8 (the "newest until the owner picks another" lines), docs/FEATURES.md.

## Not in scope

Card order, the count, the department filter, wide cards, how often Michael asks. A held email or a schedule
change that is taken back while its card is open in the column: CP-2 covers questions only.

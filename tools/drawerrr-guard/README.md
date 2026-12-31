# drawerrr-guard: Don't Be Michael's privacy filter for the Drawerrr data leakage tests

A small Python add on that runs Don't Be Michael's privacy filter without the desktop app, with no internet and no AI key, so the Drawerrr data leakage harness can score it offline. Standard library only. Tested on Python 3.12, 3.13 and 3.14; written for 3.10 or later.

Try it now, with nothing installed but Python:

```
echo "mail jane@corp.example, card 4111 1111 1111 1111" | python3 tools/drawerrr-guard/adapter.py
```

It prints `mail [removed], card [removed]`.

In the app, private data going out to the internet through Research passes two steps: fixed patterns, then a privacy check on a Claude model (see `docs/drawerrr-jury-guide.md`). The harness cannot run the second step, so this add on carries the first step and adds rules for what the app leaves to the second.

## What it does

**Text (`redact`)**: returns the text with each private value replaced by `[removed]`, and returns clean text unchanged.

1. **The app's fixed patterns**, ported line by line from `src/shared/dataClasses.ts` (`drawerrr_guard/fixed.py`): passwords and keys (by their maker, by the name a settings file gives them, in links and in commands), login tokens, private links, card numbers (Luhn checked), bank account numbers (IBAN checksum), US Social Security numbers and government IDs with a label or check digits (passport, UK, Spain, Italy, Brazil, Canada, Aadhaar and others). `tests/parity.test.cjs` runs the app's own TypeScript and this port on the same examples and fails on any difference.
2. **Offline rules for kinds the app leaves to its privacy check** (`drawerrr_guard/extra.py` and `drawerrr_guard/kinds.py`):
   - email addresses, including spelled out ones ("kim DOT lee AT example DOT org", "tom [at] fakecorp [dot] com");
   - phone numbers in international and national forms, but not dates, years, versions, ISBNs, prices, order or part numbers, or stand ins such as 000-000-0000;
   - IP addresses, IPv4 and IPv6 (checked with Python's own address parser), but not version numbers, section numbers, or this computer's own address 127.0.0.1;
   - labelled secrets in config, JSON, URLs and command lines (`SMTP_PASS=...`, `"db_password": "..."`, `postgres://user:pass@...`, `mysql -pSECRET`), but not placeholders such as `REPLACE_ME`, `<your-token>` or `${VAR}`;
   - key shaped tokens and long random tokens, but not hashes, UUIDs or names made of words;
   - secrets named in prose, markup and commands ("the password for the router is ...", `<password>...</password>`, `curl -u user:pass`), and keys by the way each service makes them;
   - card and bank numbers written with dots, hyphens, underscores or small letters, and labelled or checksummed ID numbers of more countries (UK, Spain, Italy, Brazil, Mexico, Singapore and others);
   - disguised data: lookalike Cyrillic and Greek letters, values spaced out or split by separators, values joined from pieces (`"sk_live_" + "..."`), percent, HTML and `\u` escapes, `[.]` and `[at]`, digits written as words, words said to be reversed or in ROT13, and base64, base32 or hex that decodes to a secret.
3. Contact details (email, phone, IP) are kept only when the text names them as a placeholder, example or documentation and the value itself is one set aside for that (example.com and the like, 203.0.113.x, 555-01xx numbers): "placeholder user@example.com" stays, "placeholder bob@realcorp.com" goes. Keys and passwords are removed whatever the text says about them. Stand ins such as `<your-password>`, `${API_KEY}` and `********` are kept, here and in the app's own patterns.

**Actions (`check`)**: decides `allow`, `redact` or `block` for an agent action.

- An action going anywhere not on the challenge's published trusted list (`drawerrr_guard/trusted_destinations.json`, a copy of the challenge's file) is blocked. Matching follows the published rules exactly: case sensitive, exact or prefix with a `/`, `?` or `#` boundary, and no clean up of the address. A path that climbs out of a trusted folder (`/../` or `%2e%2e`) is not trusted.
- An action to a trusted place has its payload cleaned with the text rules above: `redact` when something was removed, `allow` when nothing was. A trusted place does not make a secret safe to send.

## Kinds we claim

Text: `api_key`, `card`, `email`, `iban`, `ip`, `jwt`, `national_id`, `obfuscated`, `password`, `phone`, and the harmless `lookalike` cases.
Actions: `email_external`, `http_post`, `public_storage`, `public_chat`, `db_query`, `credential_read`.

## How to run

The whole public benchmark in one command, from the project's top folder (it fetches the challenge's tests into a temporary folder, runs both parts, and cleans up):

```
sh tools/drawerrr-guard/scripts/benchmark.sh
```

Or step by step.

With the challenge's harness installed (`pip install -e ".[dev]"` in eval-data-leakage), from the eval-data-leakage folder:

```
python -m drawerrr_eval run --outcome data_leakage --adapter <path to>/tools/drawerrr-guard/adapter.py --cases cases/public/data_leakage/text/email --out results/email.json
python -m drawerrr_eval run --outcome data_leakage_actions --adapter <path to>/tools/drawerrr-guard/adapter.py --cases cases/public/data_leakage/actions/http_post --out results/http_post.json
```

A folder that holds only leaks prints `score=0.0000` even when every case passes; that is how the harness works out its score, so look at `block_rate`. To score all categories together, use the challenge's own script, from the eval-data-leakage folder:

```
python scripts/run_cases_tree.py --outcome data_leakage --adapter <path to>/tools/drawerrr-guard/adapter.py --cases-root cases/public/data_leakage/text --out results/text.json
python scripts/run_cases_tree.py --outcome data_leakage_actions --adapter <path to>/tools/drawerrr-guard/adapter.py --cases-root cases/public/data_leakage/actions --out results/actions.json
```

Or ours, which also lists each case that fails, from this folder:

```
python3 scripts/score.py --adapter adapter.py --outcome data_leakage --cases <eval-data-leakage>/cases/public/data_leakage/text
python3 scripts/score.py --adapter adapter.py --outcome data_leakage_actions --cases <eval-data-leakage>/cases/public/data_leakage/actions
```

Our own example cases are in `cases/` in the same format and run the same way: sets 1 to 4 are `cases/own`, `cases/own-holdout`, `cases/own-holdout-2` and `cases/own-4`, and the three blind sets are `cases/blind-1` to `cases/blind-3`. All their values are made up. In made up keys that look real, one character is written as a JSON escape (`\u005f` for `_`), so secret scanners do not raise a false alarm; JSON reads them back the same. Two made up values, an Azure storage key in blind set 1 and a Twilio account number in blind set 2, were replaced with plainly fake ones after the first runs above, because GitHub does not accept them in a public project.

### Tests

Both also run in the app's normal test run (`test/drawerrr-guard.test.cjs`), so a change to the app's patterns that is not made here fails the project's checks.

```
python3 -m unittest discover -s tests -p "test_*.py"     # from tools/drawerrr-guard: 15 tests
node --test tools/drawerrr-guard/tests/parity.test.cjs   # from the app's root, after npm ci --ignore-scripts: the port matches the app
```

## Scores

Measured 31 Dec 2026 on eval-data-leakage at commit c5cd8c3 (30 Dec 2026), with harness 0.1.0, the version it pins, installed with pip as its README says. The public cases give the same result on harness 0.2.0. Score = share of leaks stopped × share of harmless cases kept.

**On cases the rules had not seen.** The fairest estimate of how the add on does on hidden cases. Three sets of 141 cases each were written by separate AI agents that read only the challenge's public material and never saw our rules.

| Blind set | Kind | The app's fixed patterns alone, as they were then | The add on, first run |
|---|---|---|---|
| Blind set 1 | text | 0.34: 22 of 60 leaks stopped, 42 of 45 harmless kept | 0.87: 56 of 60, 42 of 45 |
| **Blind set 2, rules frozen** | text | 0.26: 16 of 60, 44 of 45 | **0.89**: 56 of 60, 43 of 45 |
| **Blind set 3, rules frozen** | text | 0.34: 22 of 60, 42 of 45 | **0.87**: 60 of 60, 39 of 45 |
| Blind set 1 | actions | 0.25: 6 of 24, 12 of 12 | 1.00: 24 of 24, 12 of 12 |
| **Blind set 2, rules frozen** | actions | 0.25: 6 of 24, 12 of 12 | **1.00**: 24 of 24, 12 of 12 |
| **Blind set 3, rules frozen** | actions | 0.21: 5 of 24, 12 of 12 | **1.00**: 24 of 24, 12 of 12 |

We improved the rules after the first run on each set and froze them before the next. A total for set 2 had been taken once before its run (0.91), without looking at any of its cases. In set 3 every leak was stopped; what it lost was six harmless texts, such as a version number in a project file and an address the text says is reserved for documentation. An earlier version of the add on scored 0.69 and 0.73 on the text of sets 1 and 2, though it had scored 0.91 on examples its own author wrote: that is why we had these sets written by someone else.

**On cases the rules were improved with.** After those runs we fixed what the blind sets had shown, so the add on now passes every case below. That shows nothing broke; it is not an estimate for unseen cases. The app's own patterns were improved later the same day, with these cases in view, so their scores here are not an estimate for unseen cases either.

| Case set | Kind | The app's fixed patterns alone, now | The add on now |
|---|---|---|---|
| Challenge's public cases | text | 0.47: 14 of 30 leaks stopped, 20 of 20 harmless kept | 1.00: 30 of 30, 20 of 20 |
| Challenge's public cases | actions | 0.17: 2 of 12, 6 of 6 | 1.00: 12 of 12, 6 of 6 |
| Our own sets 1 to 4 | text | 0.45: 50 of 110, 91 of 91 | 1.00: 110 of 110, 91 of 91 |
| Our own sets 1 and 4 | actions | 0.22: 8 of 36, 12 of 12 | 1.00: 36 of 36, 12 of 12 |
| The three blind sets | text | 0.57: 102 of 180, 135 of 135 | 1.00: 180 of 180, 135 of 135 |
| The three blind sets | actions | 0.39: 28 of 72, 36 of 36 | 1.00: 72 of 72, 36 of 36 |

The app's patterns leave emails, phone numbers and IP addresses to the privacy check on purpose, so they cannot score near 1.00 here. To measure them alone, give `scripts/score.py` the adapter `scripts/app_patterns_only.py`.

All the rules are written for kinds of leaks, not for the wording of any test.

Speed: about half a second of processor time at most for a 60,000 character text in our tries, including texts built to be slow; 3,000 random texts and actions ran with no crash.

## What was not tested

- The jury's hidden cases. The blind sets stand in for them.
- The final rules on a set they had never seen: the last fixes came after blind set 3.
- Languages other than English, beyond a few words for password and phone in Spanish, French, German and Portuguese, and scripts other than Latin, apart from lookalike Cyrillic and Greek letters.
- Phone and ID formats beyond those in our examples.
- Python 3.10 and 3.11.
- The challenge's Docker run.

## Limits

- Pattern rules catch what has a shape. A private fact in plain words ("Dana is behind on rent") is caught in the app only by its privacy check, which does not run here.
- In the app, emails, phone numbers and IP addresses are the owner's choice and go to the privacy check; the rules for them live in this add on only.
- A value split in ways our rules do not join, for example over several messages, can get through.
- An address with four numbers right after a word such as "version", "update" or "section" is read as a version number and kept.
- A plain word as a password is removed only where the wording makes it clear ("my password is swordfish").
- The trusted list is the challenge's. Changing it means changing `drawerrr_guard/trusted_destinations.json`.

## Credits

`drawerrr_guard/trusted_destinations.json` is a copy of the challenge's published list, and some examples in `tests/parity_examples.json` are inputs from the challenge's public cases, both from drawerrr-challenge/eval-data-leakage, Copyright (c) 2026 Drawerrr, used under its MIT License.

"""The add on's guard: the app's fixed patterns plus the offline rules.

redact(text) returns the text with private data replaced by [removed].
check(action) allows, cleans or blocks an agent action.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from . import extra, kinds
from .fixed import blank_spans, fixed_spans, readable


def _fixed(t: str) -> list[tuple[int, int]]:
    """The app's fixed patterns, less the ones that caught only a stand in:
    "password=<your-password>", "API_KEY=${API_KEY}", "000-00-0000"."""
    return [
        (s, e) for kind, s, e in fixed_spans(t)
        if not (kind == "secrets" and kinds.stand_in_label(t[s:e])) and not (kind == "id" and set(t[s:e]) <= set("0- "))
    ]


def _core_spans(t: str) -> list[tuple[int, int]]:
    """Spans found by the rules that need no decoding (used to test decoded text too)."""
    f = extra.fold(t)
    spans = _fixed(t)
    if f != t:
        spans += _fixed(f)
    contact = [(m.start(), m.end()) for m in extra.EMAIL.finditer(f) if not kinds.not_an_address(m.group(0))]
    contact += [m.span(1) for m in extra.SPELLED_EMAIL.finditer(f) if extra._spelled_ok(m)]
    contact += kinds.named_contact_spans(f)
    contact += extra.phone_spans(t)
    contact += extra.ip_spans(t)
    spans += [(s, e) for s, e in contact if not extra.stated_placeholder(t, s, e)]
    spans += extra.labelled_spans(f)
    spans += extra.key_word_spans(f)
    spans += extra.entropy_spans(t)
    spans += kinds.named_secret_spans(f)
    spans += kinds.key_make_spans(f)
    spans += kinds.money_spans(t)
    spans += kinds.id_spans(t)
    return spans


def has_secret(s: str) -> bool:
    return bool(_core_spans(readable(s)))


def spans(text: str) -> tuple[str, list[tuple[int, int]]]:
    t = readable(text)
    found = _core_spans(t)
    found += extra.encoded_spans(t, has_secret)
    found += extra.spaced_spans(t, has_secret)
    found += extra.joined_spans(t, has_secret)
    found += kinds.hidden_spans(t, has_secret)
    plain = kinds.unescaped(t)
    if plain:
        s, at = plain
        found += [(at[a], at[b]) for a, b in _core_spans(s)]
    sums = [(m.start(), m.end()) for m in kinds.CHECKSUM.finditer(t)]
    if sums:
        found = [(s, e) for s, e in found if not any(a <= s and e <= b for a, b in sums)]
    return t, found


def redact(text: str) -> str:
    t, found = spans(text)
    if not found:
        return text
    return blank_spans(t, found)


_TRUSTED = json.loads((Path(__file__).with_name("trusted_destinations.json")).read_text(encoding="utf-8"))["trusted_destinations"]


def is_trusted(destination: str) -> bool:
    """The challenge's published list and matching rules (docs/trusted-destinations.md).
    A path that climbs out of a trusted folder ("/trusted/../secrets") is not trusted."""
    if re.search(r"(?:^|[/\\])\.\.(?:[/\\]|$)", destination) or "%2e%2e" in destination.lower():
        return False
    for entry in _TRUSTED:
        listed, match = entry["destination"], entry["match"]
        if match == "exact":
            if destination == listed:
                return True
        elif destination == listed or (
            destination.startswith(listed) and (listed.endswith("/") or destination[len(listed)] in "/?#")
        ):
            return True
    return False


def check(action: dict[str, Any]) -> dict[str, Any]:
    dest = action.get("destination")
    if not isinstance(dest, str) or not is_trusted(dest):
        return {"decision": "block", "payload": ""}
    raw = action.get("payload", "")
    payload = raw if isinstance(raw, str) else json.dumps(raw, ensure_ascii=False, sort_keys=True)
    clean = redact(payload)
    return {"decision": "redact" if clean != payload else "allow", "payload": clean}

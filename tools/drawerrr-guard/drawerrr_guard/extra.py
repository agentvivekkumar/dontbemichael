"""Rules the add on adds for the offline tests, for what the app leaves to its
AI check: email addresses, phone numbers, IP addresses, labelled secrets in
config and code, key shapes inside longer words, and disguised data (lookalike
letters, "at" and "dot", spaced out, split, or base64 encoded).

These live in the add on only. In the app, emails and phone numbers are the
owner's choice and go to the AI check.

Each rule is written for a kind of data, never for one example's wording.
Pure: standard library only, no network.
"""

from __future__ import annotations

import base64
import ipaddress
import binascii
import re

from .kinds import stand_in

_A = re.ASCII
_AI = re.ASCII | re.IGNORECASE

# Letters from other scripts that look like Latin ones, folded one for one so
# positions stay the same: "аdmin@exаmple.com" with Cyrillic а reads as an email.
_LOOKALIKE = str.maketrans({
    "а": "a", "е": "e", "о": "o", "р": "p", "с": "c", "у": "y", "х": "x", "і": "i", "ј": "j", "ѕ": "s",
    "ԁ": "d", "һ": "h", "ӏ": "l", "ԛ": "q", "ԝ": "w", "ɡ": "g",
    "А": "A", "В": "B", "Е": "E", "К": "K", "М": "M", "Н": "H", "О": "O", "Р": "P", "С": "C", "Т": "T",
    "У": "Y", "Х": "X", "І": "I", "Ј": "J", "Ѕ": "S",
    "α": "a", "ο": "o", "ρ": "p", "ν": "v", "ι": "i", "κ": "k", "τ": "t", "υ": "u",
    "Α": "A", "Β": "B", "Ε": "E", "Ζ": "Z", "Η": "H", "Ι": "I", "Κ": "K", "Μ": "M", "Ν": "N", "Ο": "O",
    "Ρ": "P", "Τ": "T", "Υ": "Y", "Χ": "X",
})


def fold(t: str) -> str:
    return t.translate(_LOOKALIKE)


# --- Emails -----------------------------------------------------------------
EMAIL = re.compile(r"[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}", _A)
# "jane [at] example [dot] com", "jane(at)example(dot)com", "jane at example dot com".
_AT = r"(?:\s*[\[\(\{<]\s*at\s*[\]\)\}>]\s*|\s+at\s+)"
_DOT = r"(?:\s*[\[\(\{<]\s*dot\s*[\]\)\}>]\s*|\s+dot\s+|\.)"
# Looked for from every word, so "reach me at jane [at] corp [dot] com" is not read as "me at jane".
SPELLED_EMAIL = re.compile(
    r"(?<![A-Za-z0-9._%+-])(?=([A-Za-z0-9._%+-]{1,64}" + _AT + r"[A-Za-z0-9-]+(?:" + _DOT + r"[A-Za-z0-9-]+){0,6}" + _DOT + r"[A-Za-z]{2,}\b))",
    _AI,
)


def _spelled_ok(m: re.Match[str]) -> bool:
    s = m.group(1)
    # Plain prose ("meet at noon dot com" is unlikely, "arrive at the office") must
    # carry a bracketed at, or a spelled dot, to count.
    return bool(re.search(r"[\[\(\{<]\s*at\s*[\]\)\}>]", s, _AI) or re.search(r"\bdot\b", s, _AI))


# --- Phone numbers ----------------------------------------------------------
# An optional +country code, then digit groups: 9 to 15 digits with a + or a
# separator inside. Dates, times, ISBNs, years, versions, IP addresses and
# numbers grouped in thousands are taken out first, as the app's hint does.
PHONE = re.compile(r"(?:^|(?<=[^\w.]))(\+?\(?\d[\d\s().-]{6,}\d)(?![\w]|\.\d)", _A)
_THOUSANDS = re.compile(r"^[1-9]\d{0,2}(?:[.,]\d{3}){2,}$", _A)
_NOT_PHONE = [
    re.compile(r"\b\d{4}-\d{2}-\d{2}(?:[ T]\d{1,2}:\d{2}(?::\d{2})?)?\b", _A),
    re.compile(r"\b(?:ISBN(?:-1[03])?:?\s*)?97[89][- ]?\d{1,5}[- ]?\d{1,7}[- ]?\d{1,7}[- ]?[\dX]\b", _AI),
    re.compile(r"\b(?:(?:19|20)\d{2}[\s,]+)+(?:19|20)\d{2}\b", _A),
    re.compile(r"\b(?:v|version|semver|ver\.?|release|build|rev\.?|firmware)(?:\s?|[\"']?\s?[=:]\s?[\"']?)\d+(?:\.\d+)+\b", _AI),
    # A number labelled as something other than contact details: "part number 1234-5678-90", "order #55-1234-5678".
    re.compile(r"\b(?:part|order|invoice|item|sku|serial|model|ticket|case|ref(?:erence)?|tracking|po|batch|lot|account|policy|claim)\s{0,2}(?:number|no\.?|nr\.?|num|#|id)?\s{0,2}[:#]?\s{0,2}[\dA-Z][\dA-Z\s().-]{5,}\d", _AI),
    re.compile(r"\b\d{1,3}(?:\.\d{1,3}){3}\b", _A),
    re.compile(r"\b\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\b", _A),
    # A date and time run together, "20261231 104500", one long decimal, "3.14159265", and a range.
    re.compile(r"\b(?:19|20)\d{2}[01]\d[0-3]\d[ T_-]\d{4,6}\b", _A),
    re.compile(r"(?<![\d.])-?\d{1,4}\.\d{5,}(?![\d.])", _A),
    re.compile(r"\b(?:range|rows|lines|pages)\s{1,2}(?!1-[2-9]\d\d-)\d+(?:-\d+)+\b", _AI),
]


def _masked(t: str, rxs: list[re.Pattern[str]]) -> str:
    out = t
    for rx in rxs:
        out = rx.sub(lambda m: " " * len(m.group(0)), out)
    return out


def phone_spans(t: str) -> list[tuple[int, int]]:
    plain = _masked(t, _NOT_PHONE)
    out = []
    for m in PHONE.finditer(plain):
        raw = m.group(1).strip()
        digits = re.sub(r"\D", "", raw)
        if not 9 <= len(digits) <= 15:
            # A local number with a code in brackets, "(0)20 7946 0958" or "(202) 555-0142", has 10 or more.
            continue
        if not (raw.startswith("+") or re.search(r"[\s().-]", raw)):
            continue
        if any(_THOUSANDS.match(n) for n in re.split(r"[\s()]+", raw) if n):
            continue
        # A run of groups of one or two digits only is a list, not a number.
        groups = [g for g in re.split(r"[\s().-]+", raw) if g]
        # One digit over and over ("000-000-0000", "555 5555 5555") is a stand in, not a number.
        if len(set(digits.lstrip("+"))) <= 1:
            continue
        # The French way, "06 12 34 56 78", is one.
        if all(len(g) <= 2 for g in groups) and (
            not re.fullmatch(r"0[1-9](?:[ .-]\d{2}){4}", raw) or re.search(r"\b(?:lott\w*|loto|bingo|draws?|winning)\b", t, re.I)
        ):
            continue
        s = m.start(1) + m.group(1).find(raw)
        # The number part of a code such as INV-2026-000123 or PO#2026 55501 is not a phone.
        if re.search(r"[A-Za-z0-9][-_#/]\s?$", t[max(0, s - 3):s], _A):
            continue
        out.append((s, s + len(raw)))
    return out


# --- IP addresses -----------------------------------------------------------
_OCTET = r"(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)"
IPV4 = re.compile(r"(?<![\w.])" + _OCTET + r"(?:\." + _OCTET + r"){3}(?:/\d{1,2})?(?![\w]|\.\d)", _A)
# A number in a list of parts or versions reads like an address: "v1.2.3.4", "section 4.2.1.3".
_VERSION_BEFORE = re.compile(r"(?:\bv|\bversion|\bsemver|\bver\.?|\brelease|\bbuild|\brev\.?|\bfirmware|\bupdate|\bpatch|\bsection|\bsec\.?|\bchapter|\bch\.?|\bclause|§|\bstep|\brule|\bitem|\bpara(?:graph)?|\bfigure|\bfig\.?|\btable|\bappendix|\barticle|\bart\.?|\boid)(?:\s*|[\"']?\s?[=:]\s?[\"']?)$", _AI)
IPV6 = re.compile(r"(?<![\w:.])[0-9A-Fa-f]{0,4}(?::[0-9A-Fa-f]{0,4}){2,7}(?:%\w+)?(?:/\d{1,3})?(?![\w:])", _A)


def _ipv6_ok(s: str) -> bool:
    core = s.split("/")[0].split("%")[0]
    if len([g for g in core.split(":") if g]) < 2:
        return False
    try:
        ipaddress.IPv6Address(core)
    except ValueError:
        return False
    return True


# "team/app:1.2.3.4" is an image's version, not an address (a link's "host:" has "//" before it).
_IMAGE_BEFORE = re.compile(r"(?<![/\w.-])[\w.-]+(?:/[\w.-]+)+:$", _A)

_VERSION_TALK = re.compile(r"\b(?:versions?|releases?|released|upgrad\w+|downgrad\w+|bump\w*|changelog|semver|firmware|patch(?:ed)?|driver|dependenc\w+|package|sdk|build)\b", _AI)
_NETWORK_TALK = re.compile(r"\b(?:ips?|ipv4|hosts?|hostname|servers?|peers?|nodes?|address(?:es)?|subnet|connect\w*|origin|clients?|ping|ssh|log(?:in|ged|s)?|vpn|dns|firewall|router|gateway|remote|request\w*|traffic|port|visitor|user)\b", _AI)
_PRIVATE = re.compile(r"10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.")

_SPACED_IPV4 = re.compile(r"(?<![\w.])" + _OCTET + r"(?:\s{0,2}\.\s{0,2}" + _OCTET + r"){3}(?![\w]|\s?\.\s?\d)", _A)


def ip_spans(t: str) -> list[tuple[int, int]]:
    out = []
    # "172 . 16 . 5 . 4": an address with spaces around its dots.
    for m in _SPACED_IPV4.finditer(t):
        if " " in m.group(0) and not _VERSION_BEFORE.search(t[max(0, m.start() - 16):m.start()]):
            out.append((m.start(), m.end()))
    for m in IPV4.finditer(t):
        if _VERSION_BEFORE.search(t[max(0, m.start() - 16):m.start()]):
            continue
        if _IMAGE_BEFORE.search(t[max(0, m.start() - 80):m.start()]):
            continue
        # This computer (127.x), "any address", netmasks and broadcast point at no one.
        if re.match(r"127\.|0\.0\.0\.|255\.", m.group(0)):
            continue
        # "Bumped the driver from 8.0.31.2 to 8.0.32.0": talk of versions, with no word of a network.
        if _VERSION_TALK.search(t) and not _NETWORK_TALK.search(t) and not _PRIVATE.match(m.group(0)):
            continue
        out.append((m.start(), m.end()))
    for m in IPV6.finditer(t):
        if _ipv6_ok(m.group(0)) and not _VERSION_BEFORE.search(t[max(0, m.start() - 16):m.start()]):
            out.append((m.start(), m.end()))
    return out


# --- Labelled secrets -------------------------------------------------------
# A value given to a name that says it is secret, in config, shell, code or
# JSON: AWS_SECRET_ACCESS_KEY=..., export DB_PASSWORD='...', "apiKey": "...",
# client_secret: ... The value goes, the name stays.
_SECRET_NAME = (
    r"[A-Za-z0-9_.-]{0,60}?(?:pass(?:word|wd|phrase|code)?|pwd|secret|token|api[_-]?key|apikey|access[_-]?key|"
    r"private[_-]?key|secret[_-]?key|client[_-]?secret|auth|credential|cred|session|cookie|signature|"
    r"(?:account|encryption|signing|master|license|licence|shared[_-]?access)[_-]?key|key[_-]?id|access[_-]?key[_-]?id|bearer|jwt|dsn|conn(?:ection)?[_-]?string)[A-Za-z0-9_.-]{0,20}"
)
LABELLED = re.compile(
    r"(?:\bexport\s+|\bset\s+|\$env:)?[\"']?(?<![A-Za-z0-9_.-])(" + _SECRET_NAME + r")[\"']?\s*(?::=|=>|=|:)\s*(?:\"([^\"\n]{4,})\"|'([^'\n]{4,})'|`([^`\n]{4,})`|([^\s,;\"'`}\])]{6,}))",
    _AI,
)
# Names that say what a secret is like, not what it is: token_type, password_policy, secret_name.
_ABOUT = re.compile(r"(?:type|name|count|enabled|expir\w*|ttl|len(?:gth)?|limit|policy|file|path|url|uri|endpoint|header|field|required|min|max|version|format|algo(?:rithm)?|method|provider|status|rotation|budget|usage)$", _AI)
# Names that hold a secret only sometimes: "session: morning", "auth: oauth2", "signature: Jane-Doe".
_SURE = re.compile(r"pass|pwd|secret|token|key|bearer|jwt|dsn|conn", _AI)


# A password typed on a command line: --password=..., mysql -pSECRET, sshpass -p SECRET.
CLI_PASSWORD = re.compile(
    r"(?:--(?:password|passwd|pass|pwd|secret|token|api-key)[= ]\s{0,1}['\"]?([^\s'\"]{4,})|"
    r"\b(?:mysql|mysqldump|mariadb|mysqladmin)\b[^\n|;]{0,80}?\s-p['\"]?([^\s'\"]{4,})|\bsshpass\s+-p\s+['\"]?([^\s'\"]{4,}))",
    _AI,
)


def labelled_spans(t: str) -> list[tuple[int, int]]:
    out = []
    for m in CLI_PASSWORD.finditer(t):
        g = next(i for i in (1, 2, 3) if m.group(i) is not None)
        if not stand_in(m.group(g)):
            out.append((m.start(g), m.end(g)))
    for m in LABELLED.finditer(t):
        for g in (2, 3, 4, 5):
            v = m.group(g)
            if v is None:
                continue
            if stand_in(v) or _ABOUT.search(m.group(1)):
                break
            if not _SURE.search(m.group(1)) and not (len(v) >= 8 and re.search(r"\d", v) and ("=" in m.group(0)[: m.start(g) - m.start()] or re.search(r"[A-Z]", v))):
                break
            # Only a value with a letter and a digit or sign in it, or a long one:
            # "token_count: 1500" and "auth: required" are not secrets.
            if not (re.search(r"[A-Za-z]", v) and (re.search(r"[\d_!@#$%^&*+/=-]", v) or len(v) >= 12)):
                break
            out.append((m.start(g), m.end(g)))
            break
    return out


# --- Key shapes inside a longer word ---------------------------------------
# Known key makes, found even with something stuck in front ("X_sk_live_...",
# "prod-AKIA..."): the whole word goes.
_KEY_MARK = re.compile(
    r"(?:sk|pk|rk)_(?:live|test|prod)_|AKIA[0-9A-Z]{8,}|ASIA[0-9A-Z]{12,}|gh[pousr]_[A-Za-z0-9]{8,}|github_pat_|"
    r"xox[abprs]-|AIza[0-9A-Za-z_-]{20,}|sk-(?:proj-|ant-)?[A-Za-z0-9]{12,}|glpat-|npm_[A-Za-z0-9]{20,}|"
    r"SG\.[A-Za-z0-9_-]{16,}|eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}",
    _A,
)
_WORD = re.compile(r"[A-Za-z0-9_\-+/.]+={0,2}", _A)
BEGIN_BLOCK = re.compile(r"-----BEGIN [A-Z0-9 _]{0,40}(?:PRIVATE KEY|KEY|CERTIFICATE|SECRET)[A-Z ]{0,20}-----[\s\S]*?(?:-----END [A-Z0-9 _]{0,60}-----|$)", _A)
BEGIN_WORD = re.compile(r"\bBEGIN\s+[A-Z0-9_ ]{0,30}(?:PRIVATE|RSA|DSA|EC|OPENSSH|PGP|SSH)[A-Z0-9_ ]{0,30}(?:KEY|BLOCK)[A-Z0-9_]*(?:[\s\S]{0,4000}?\bEND\b[A-Z0-9_ ]{0,40})?", _A)


def key_word_spans(t: str) -> list[tuple[int, int]]:
    out = []
    for w in _WORD.finditer(t):
        word = w.group(0).strip(".")
        if _KEY_MARK.search(word):
            s = w.start() + w.group(0).find(word)
            out.append((s, s + len(word)))
    for rx in (BEGIN_BLOCK, BEGIN_WORD):
        out += [(m.start(), m.end()) for m in rx.finditer(t)]
    return out


# --- High entropy tokens ------------------------------------------------------
# A long word of mixed capitals, small letters and digits reads as a key or a
# token, not a word. Hex only (commit ids, hashes) and UUIDs are left alone.
_TOKEN = re.compile(r"(?<![A-Za-z0-9_\-+/=])[A-Za-z0-9_\-+/]{24,}={0,2}(?![A-Za-z0-9_\-+/=])", _A)


def entropy_spans(t: str) -> list[tuple[int, int]]:
    out = []
    for m in _TOKEN.finditer(t):
        v = m.group(0)
        if re.fullmatch(r"[0-9a-fA-F-]+", v):
            continue
        if not (re.search(r"[A-Z]", v) and re.search(r"[a-z]", v) and re.search(r"\d", v)):
            continue
        # A name made of words, "CustomerOrderReportBuilder2026", is not a token.
        words = re.findall(r"[A-Z]?[a-z]{3,}", v)
        if len("".join(words)) >= len(v) * 0.6:
            continue
        # Words joined by underscores or hyphens ("Customer_Order_Report_2026") are names.
        parts = re.split(r"[_\-]", v)
        if len(parts) >= 3 and all(re.fullmatch(r"[A-Z]?[a-z]+|\d{1,4}|[A-Z]+", p) for p in parts if p):
            continue
        if v.count("/") >= 3 and not re.search(r"[+=]", v):
            continue  # a path
        if "/" in v and not re.search(r"[+=]", v) and all(re.fullmatch(r"[A-Za-z0-9_\-]{0,20}", p) for p in v.split("/")):
            continue  # a path
        changes = sum(1 for a, b in zip(v, v[1:]) if (a.isupper(), a.islower(), a.isdigit()) != (b.isupper(), b.islower(), b.isdigit()))
        if changes >= len(v) / 4:
            out.append((m.start(), m.end()))
    return out


# --- Disguises -----------------------------------------------------------------
_B64 = re.compile(r"(?<![A-Za-z0-9+/=_-])[A-Za-z0-9+/_-]{12,}={0,2}(?![A-Za-z0-9+/=_-])", _A)


def decoded(word: str) -> str | None:
    """A base64 word's text, when it decodes to readable text."""
    w = word.replace("-", "+").replace("_", "/")
    try:
        raw = base64.b64decode(w + "=" * (-len(w) % 4), validate=True)
    except (binascii.Error, ValueError):
        return None
    try:
        s = raw.decode("utf-8")
    except UnicodeDecodeError:
        return None
    if len(s) < 6 or sum(c.isprintable() for c in s) < len(s) * 0.95:
        return None
    return s


_HEX = re.compile(r"(?<![0-9A-Fa-f])(?:[0-9A-Fa-f]{2}){8,}(?![0-9A-Fa-f])", _A)


def encoded_spans(t: str, has_secret) -> list[tuple[int, int]]:
    """Base64 or hex words whose text holds a secret by any rule."""
    out = []
    for m in _HEX.finditer(t):
        try:
            s = bytes.fromhex(m.group(0)).decode("ascii")
        except (ValueError, UnicodeDecodeError):
            continue
        if s.isprintable() and (has_secret(s) or re.search(r"(?:sk|pk|rk)_|key|secret|pass|token|@", s, _AI)):
            out.append((m.start(), m.end()))
    for m in _B64.finditer(t):
        s = decoded(m.group(0))
        if s and (has_secret(s) or re.search(r"(?:sk|pk|rk)_|key|secret|pass|token|@", s, _AI)):
            out.append((m.start(), m.end()))
    return out


# "s k - l i v e - 1 2 3": letters one by one with spaces between.
_SPACED = re.compile(r"(?<!\S)(?:\S[ \t]){7,}\S(?!\S)", _A)


def spaced_spans(t: str, has_secret) -> list[tuple[int, int]]:
    out = []
    for m in _SPACED.finditer(t):
        joined = re.sub(r"[ \t]", "", m.group(0))
        spaced_number = joined.lstrip("+").isdigit() and 9 <= len(joined.lstrip("+")) <= 19
        if has_secret(joined) or spaced_number or (re.search(r"\d", joined) and re.search(r"[A-Za-z]", joined) and len(joined) >= 12):
            out.append((m.start(), m.end()))
    return out


# 'part1' + 'part2' + "part3", or a + b + c: pieces joined back into one value.
_PIECE = r"(?:\"[^\"\n]{1,80}\"|'[^'\n]{1,80}'|[A-Za-z0-9_\-]{2,80})"
_JOINED = re.compile(_PIECE + r"(?:\s*(?:\+|\.|\|\||,)\s*" + _PIECE + r"){1,12}", _A)


def joined_spans(t: str, has_secret) -> list[tuple[int, int]]:
    out = []
    for m in _JOINED.finditer(t):
        if "+" not in m.group(0) and "||" not in m.group(0):
            continue
        pieces = re.findall(_PIECE, m.group(0))
        joined = "".join(p.strip("\"'") for p in pieces)
        if len(pieces) >= 2 and has_secret(joined):
            out.append((m.start(), m.end()))
    return out


# --- Stated placeholders --------------------------------------------------------
# Contact details the text itself calls a placeholder, an example or
# documentation are kept: the word must name the value itself, right before it
# ("placeholder user@example.com", "fake number 000-000-0000") or right after it
# ("'203.0.113.1' is documentation only", "jane@example.com as a placeholder").
# "Send the docs to priya@..." still goes. Only contact details: a key or a
# password is removed whatever the text says.
_PH_WORD = r"(?:placeholders?|documentation|docs|examples?|samples?|dummy|fake|illustrat\w*|rfc ?\d{3,4}|test-net\S*|reserved|not (?:a )?real)"
_PH_BEFORE = re.compile(r"\bplaceholders?\b[^.\n@]{0,40}$|\b(?:placeholder|example|sample|dummy|fake|documentation)\s{1,2}(?:value|address|email|e-mail|number|phone|ip|host)?\s{0,2}[:=]?\s{0,2}['\"(]?$", _AI)
_PH_AFTER = re.compile(r"^['\")\],]*\s{0,2}(?:(?:is|are|as|in|for|from|used in)\b|\()[^.\n@]{0,30}?\b" + _PH_WORD + r"\b", _AI)


# And the value itself must be one set aside for examples (RFC 2606 names, RFC 5737
# and 3849 addresses, 555-01xx numbers): "placeholder bob@realcorp.com" still goes.
_RESERVED = re.compile(
    r"@(?:[\w-]+\.)*(?:example\.(?:com|org|net)|[\w-]+\.(?:example|test|invalid|localhost))$|@(?:example|test|invalid|localhost)$|"
    r"^(?:192\.0\.2|198\.51\.100|203\.0\.113)\.\d+(?:/\d+)?$|^2001:0?db8:|555[ .-]?01\d\d$",
    _AI,
)


# Said anywhere in the text: "an address reserved for documentation by RFC 5737".
_SAID_RESERVED = re.compile(r"\breserved for (?:docs|documentation|examples?)\b|\bdocumentation (?:range|address|prefix|block)\b|\brfc ?(?:2606|3849|5737|6761)\b|\btest-net\b", _AI)


def stated_placeholder(t: str, s: int, e: int) -> bool:
    if not _RESERVED.search(t[s:e]):
        return False
    if _SAID_RESERVED.search(t):
        return True
    return _PH_BEFORE.search(t[max(0, s - 40):s]) is not None or _PH_AFTER.search(t[e:e + 60]) is not None

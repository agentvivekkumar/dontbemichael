"""The app's fixed patterns (src/shared/dataClasses.ts: readable, fixedSpans,
blankFixed), ported line for line to Python so the challenge's Python tests can
run them. What never goes out: passwords and keys, access codes, private links,
card numbers, bank numbers and government ID numbers.

Keep this in step with dataClasses.ts: parity.test.cjs runs the shared example
texts through both and fails on any difference.

Pure: standard library only, no network.
"""

from __future__ import annotations

import re
import unicodedata

BLANKED = "[removed]"

_A = re.ASCII
_AI = re.ASCII | re.IGNORECASE

# Unicode's Default_Ignorable_Code_Point ranges (DerivedCoreProperties.txt).
_IGNORABLE = re.compile(
    "[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u202a-\u202e"
    "\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\ufff8"
    "\U0001bca0-\U0001bca3\U0001d173-\U0001d17a\U000e0000-\U000e0fff]"
)
_OTHER_HYPHEN = re.compile("[\u2010-\u2015\u2212\ufe58\ufe63\uff0d]")


def readable(text: object) -> str:
    """The text as the patterns read it."""
    if not isinstance(text, str):
        return ""
    t = unicodedata.normalize("NFKC", text)
    t = _IGNORABLE.sub("", t)
    t = "".join(
        str(unicodedata.decimal(c)) if not ("0" <= c <= "9") and unicodedata.category(c) == "Nd" else c
        for c in t
    )
    return _OTHER_HYPHEN.sub("-", t)


def _luhn(digits: str) -> bool:
    total, dbl = 0, False
    for ch in reversed(digits):
        d = ord(ch) - 48
        if dbl:
            d *= 2
            if d > 9:
                d -= 9
        total += d
        dbl = not dbl
    return total % 10 == 0


def _brand_card(digits: str) -> bool:
    if not _luhn(digits):
        return False
    n = len(digits)
    if n == 13:
        return digits.startswith("4")
    if n == 14:
        return re.match(r"3[068]", digits) is not None
    if n == 15:
        return re.match(r"3[47]", digits) is not None
    if n == 16:
        return re.match(r"(?:4|5[1-5]|2[2-7]|35|6011|6[25]|64[4-9])", digits) is not None
    if n == 19:
        return re.match(r"(?:4|6)", digits) is not None
    return False


def _real_iban(raw: str) -> bool:
    v = re.sub(r"\s", "", raw)
    if len(v) < 15 or len(v) > 34:
        return False
    rem = 0
    for c in v[4:] + v[:4]:
        n = str(ord(c) - 55) if c >= "A" else c
        for d in n:
            if not d.isdigit():
                return False
            rem = (rem * 10 + int(d)) % 97
    return rem == 1


def _mixed(v: str) -> bool:
    return re.search(r"\d", v) is not None and re.search(r"[A-Za-z]", v) is not None


IBAN = re.compile(r"\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){2,7}(?:\s?[A-Z0-9]{1,4})?\b", _A)
US_SSN = re.compile(r"\b\d{3}-\d{2}-\d{4}\b", _A)
DIGIT_RUN = re.compile(r"\d+(?:[ -]\d+)*", _A)
SECRETS = [
    re.compile(r"\bsk-[A-Za-z0-9_-]{16,}", _A),
    re.compile(r"\bAKIA[0-9A-Z]{16}\b", _A),
    re.compile(r"\bgh[pousr]_[A-Za-z0-9]{20,}", _A),
    re.compile(r"\bxox[abprs]-[A-Za-z0-9-]{10,}", _A),
    re.compile(r"\bAIza[0-9A-Za-z_-]{30,}", _A),
    re.compile(r"\bb[km]_[a-z]+[0-9]+_[A-Za-z0-9]{8,}", _A),
    # Stripe (secret and restricted; a pk_ key is public), SendGrid, Hugging Face,
    # GitLab, GitHub's longer kind, npm, a Slack app and a Stripe webhook.
    re.compile(r"\b[sr]k_(?:live|test)_[A-Za-z0-9]{10,}", _A),
    re.compile(r"\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}", _A),
    re.compile(r"\bhf_[A-Za-z0-9]{30,}", _A),
    re.compile(r"\bglpat-[A-Za-z0-9_-]{16,}", _A),
    re.compile(r"\bgithub_pat_[A-Za-z0-9_]{20,}", _A),
    re.compile(r"\bnpm_[A-Za-z0-9]{30,}", _A),
    re.compile(r"\bxapp-[A-Za-z0-9-]{20,}", _A),
    re.compile(r"\bwhsec_[A-Za-z0-9+/=]{20,}", _A),
    # A Slack webhook address: whoever has it can post.
    re.compile(r"\bhttps://hooks\.slack(?:-gov)?\.com/(?:services|workflows|triggers)/[A-Za-z0-9/_-]{20,}", _A),
    # A login token (JWT): "eyJ", which is {" in base64, then two dots.
    re.compile(r"(?<![A-Za-z0-9])eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]*", _A),
    # The key with its lines, so none of it stays in what the app keeps.
    re.compile(r"-----BEGIN [A-Z ]{0,30}PRIVATE KEY-----(?:(?:[^-]|-(?!----)){1,8000}-----END [A-Z ]{0,30}PRIVATE KEY-----)?", _A),
]

# What stands where a secret would: "<your-password>", "${API_KEY}", "********",
# YOUR_KEY_HERE, a read from the settings, or a word about the secret.
STAND_IN = re.compile(
    "|".join([
        r"<[a-z][a-z _.-]*>?",
        r"\[[a-z][a-z _-]*\]?",
        r"\{\{?[a-z_ .]*\}?\}?",
        r"\$\{[a-z_][\w.]*(?:\}|:\?.*)?",
        r"\$\{\{.*",
        r"\$\([a-z].*",
        r"%[a-z_]+%",
        r"[*•.x#_-]{3,}",
        r"(?:your|insert|enter)[_-][a-z_-]+",
        r"(?:my|the|some)[_-](?:[a-z]+[_-])?(?:password|passwd|pwd|secret|token|key)",
        r"[a-z]+(?:[_-][a-z]+)*[_-]here",
        r"(?:replace|change)[_-]?(?:me|this|it)",
        r'''(?:process\.env|os\.environ|os\.getenv|getenv|import\.meta\.env|env|secrets|vars|config|settings)(?:\.get)?[.([]+["']?[a-z_][a-z_.]*["']?[\])]*''',
        r"[a-z_][a-z_.]*\(\)",
        r"/run/secrets/[\w.-]+",
        r"true|false|null|none|undefined|required|optional|string|number|boolean|redacted|removed|hidden|masked|example|placeholder|password|passwd|pass|secret|token|incorrect|invalid|missing|expired|encrypted|disabled|enabled|changed|updated|revoked|always|never|should|please",
    ]),
    _AI,
)
SHELL_NAME = re.compile(r"\$[A-Z_][A-Z0-9_]*", _A)


def _stand_in(value: str) -> bool:
    v = re.sub("^[\"'`]+", "", value)[:200]
    while v:
        if STAND_IN.fullmatch(v) or SHELL_NAME.fullmatch(v):
            return True
        if v[-1] not in "\"'`.,;:!?)]}":
            return False
        v = v[:-1]
    return False


LABEL = re.compile(r"\b(?:password|passwd|pwd|api[_ -]?key|secret|token)\s*[:=]\s*(\S{6,1000})", _AI)
LABEL_REST = re.compile(r"\S*", _AI)
PASSWORD_NAME = re.compile(r'''(?<![\w.-])["']?[\w.-]{0,40}?(?:password|passwd|passphrase|pwd|[_-]pass)["']?\s{0,3}(?:=>|:=|=|:)\s{0,3}["'`]?([^\s"'`,;]{6,200})''', _AI)
KEY_NAME = re.compile(r'''(?<![\w.-])["']?[\w.-]{0,40}?(?:api[_-]?key|(?:access|secret|private|account|signing|encryption|master)[_-]?key|secret|(?:api|access|auth|refresh|bot|id|session|bearer|deploy|user|service|github|gitlab|npm|slack)[_-]?token)["']?\s{0,3}(?:=>|:=|=|:)\s{0,3}["'`]?([^\s"'`,;]{8,200})''', _AI)
SHELL_SET = re.compile(r'''(?<![\w.-])[A-Z][A-Z0-9_]{0,40}_(?:PASSWORD|PASSWD|PASSPHRASE|PWD|PASS|SECRET|TOKEN)=["']?([^\s"'`,;]{6,200})''', _A)
CALL = re.compile(r"^[A-Za-z_][\w.]*\(", _A)
A_PATH = re.compile(r"^[~.]{0,2}(?:/[\w.-]+){2,}/?$", _A)
LINK_LOGIN = re.compile(r'''\b[a-z][a-z0-9+.-]{1,20}://([^\s:/?#@"'<>`,]{0,64}):([^\s/?#"'<>`,]{3,200})@''', _AI)
CURL_LOGIN = re.compile(r'''\bcurl\b[^\n|;]{0,200}?\s(?:-u|--user)[ =]?["']?([^\s:'"]{1,64}):([^\s'"]{3,200})''', _A)


def _real_values(t: str, rx: re.Pattern[str], g: int, ok=lambda v, m: True, rest: re.Pattern[str] | None = None):
    """The matches of a shape whose value is a real one: (start, value, match, end).
    Judged by its first 1,000 characters, then taken whole (rest)."""
    pos = 0
    while m := rx.search(t, pos):
        v = m.group(g)
        start = m.start() + m.group(0).rfind(v)
        if not _stand_in(v) and ok(v, m):
            end = rest.match(t, m.end()).end() if rest else m.end()
            yield start, v + t[m.end():end], m, end
            pos = end
        else:
            pos = start


def _secret_spans(t: str):
    """The keys and passwords the text spells out: (start, value)."""
    for rx in SECRETS:
        for m in rx.finditer(t):
            yield m.start(), m.group(0)
    for _, _, m, end in _real_values(t, LABEL, 1, rest=LABEL_REST):
        yield m.start(), t[m.start():end]
    for rx, g, ok in (
        (PASSWORD_NAME, 1, lambda v, m: re.search(r"[A-Za-z]", v) and re.search(r"[\d!@#$%^&*~]", v, _A) and not CALL.search(v)),
        (KEY_NAME, 1, lambda v, m: _mixed(v) and not CALL.search(v)),
        (SHELL_SET, 1, lambda v, m: not A_PATH.search(v) and (re.search(r"[A-Za-z]", v) or "_TOKEN=" not in m.group(0))),
        (LINK_LOGIN, 2, lambda v, m: v != m.group(1)),
        (CURL_LOGIN, 2, lambda v, m: v != m.group(1)),
    ):
        for start, v, _, _ in _real_values(t, rx, g, ok):
            yield start, v


PREFIXED_KEY = re.compile(r"\b[a-z]{2,8}_(?=[A-Za-z0-9]{0,40}\d)(?=[A-Za-z0-9]{0,40}[A-Z])[A-Za-z0-9]{16,}", _A)
HEADER_KEY = re.compile(
    r"\b(?:x-[a-z-]{0,20}(?:auth|key|token)[a-z-]{0,20}|authorization|api-key)\s{0,3}:\s{0,3}(?:(?:bearer|basic|token)\s{1,3})?([^\s\"']{8,1000})",
    _AI,
)
HEADER_REST = re.compile(r"[^\s\"']*", _AI)
BEARER = re.compile(r"\bbearer\s{1,3}([A-Za-z0-9._~+/=-]{16,})", _AI)
PASSWORD_IS = re.compile(
    "\\b(?:pass ?word|passwd|passphrase|pass ?code|wi-?fi key|contraseña|passwort|kennwort|mot de passe)\\s{0,3}(?:is|was|:|=|es|ist|est|lautet)\\s{0,3}[\"'\u201c\u2018]?([^\\s\"'\u201d\u2019]{4,1000})",
    _AI,
)
PASSWORD_REST = re.compile("[^\\s\"'\u201d\u2019]*", _AI)
SIGN_IN_WITH = re.compile(
    "\\b(?:sign(?:ing|ed)?|log(?:ging|ged)?)[ -]?in\\b[^\\n.]{0,60}?\\b(?:with|using|and)\\s{1,3}[\"'\u201c\u2018]?((?=[^\\s]{0,40}\\d)(?=[^\\s]{0,40}[A-Za-z])(?=[^\\s]{0,40}[!#$%^&*])[^\\s\"'\u201d\u2019]{6,40})",
    _AI,
)
CODE_IS = re.compile(
    "\\b(?!building code (?:19|20)\\d\\d\\b)(?:pin(?! ?code)|(?:door|gate|alarm|access|entry|keypad|lock|safe|garage|building|security|login|sign-?in|verification|one[ -]time) (?:pin|code)|passcode|cvv|cvc|otp|türcode|código de acceso|code d'accès)\\s{0,3}(?:is|was|to|of|:|=|#|es|ist|est)?\\s{0,3}[\"'\u201c\u2018]?#?(\\d{3,8})(?![\\d.,]*\\d)\\b",
    _AI,
)
URL_RE = re.compile("https?://[^\\s<>\"'\u201d\u2019)\\]]{4,2000}", _AI)
TOKEN_PARAM = re.compile(
    r"[?&#;](?:access(?:_?token|_?key)?|auth(?:_?token|key|_?key)?|token|id_token|sig|signature|x-amz-signature|x-goog-signature|key|api_?key|secret|password|pwd|session(?:_?id)?|invite(?:_?code)?|reset(?:_?token)?|ticket|otp|sv|sharekey|resourcekey|rlkey)=([^&#;\s]{6,})",
    _AI,
)
DIGIT_LINK = re.compile(
    r"/(?:(?:reset(?:-?password)?|invite|invitation|magic-?link|unsubscribe)/\d{12,}|(?:verify|confirm)/\d{16,})(?:[^\w.%-]|$)|[?&#;](?:auth(?:_?token)?|access_?token|sig|signature|session(?:_?id)?|invite(?:_?code)?|reset(?:_?token)?)=\d{12,}(?:[^\w.%-]|$)",
    _AI,
)
TOKEN_PATH = re.compile(
    r"/(?:reset(?:-?password)?|invite|invitation|invites|join|magic-?link|sign|signing|verify|confirm|unsubscribe|share|shared|s|pay|i)/(?:[A-Za-z]{1,12}/)?([A-Za-z0-9_-]{16,})(?:[^\w.%-]|$)",
    _A,
)
BANK_NUMBER = re.compile(
    r"\b(?:account(?: number| no\.?| nr\.?)?|acct\.?|routing(?: number)?|sort code|wire(?:d)?|bank transfer|iban|konto(?:nummer)?|cuenta(?: bancaria)?|compte(?: bancaire)?)\s{0,3}(?:is|was|to|in|into|:|=|#|an|a|es|ist|est)?\s{0,3}#?(\d(?:[ -]?\d){6,16})(?![ -]?\d)",
    _AI,
)
PASSPORT = re.compile(
    r"\b(?:passport|driver'?s licen[cs]e|driving licen[cs]e|reisepass|pasaporte|passeport)\s{0,3}(?:number|no\.?|nr\.?|#|número|numéro|nummer)?\s{0,3}(?:is|:|=|#)?\s{0,3}((?=[A-Z0-9]{0,11}\d{3})[A-Z0-9]{6,12})\b",
    _A,
)
SSN_BARE = re.compile(
    r"\b(?:ssn|social security(?: number| no\.?)?|national insurance(?: number| no\.?)?|aadhaar|sozialversicherungsnummer)\s{0,3}(?:is|:|=|#)?\s{0,3}((?=[A-Z0-9 ]{0,16}\d)[A-Z0-9](?:[A-Z0-9 ]?[A-Z0-9]){7,13})\b",
    _AI,
)


# A card written with dots, and ID numbers of more countries, each by its name or its check digits.
DOTTED_CARD = re.compile(r"(?<![\d.])(?:\d{4}(?:\.\d{4}){3}|3[47]\d{2}\.\d{6}\.\d{5})(?!\.?\d)", _A)
NI_NUMBER = re.compile(r'''\b(?:NI (?:number|no\.?)|NINO)["']?\s{0,3}(?:is|:|=|#)?\s{0,3}["']?([A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z] ?\d{2} ?\d{2} ?\d{2} ?[A-D])\b''', _AI)
DNI = re.compile(r"\b(?:DNI|NIF|NIE)\b[^\d\n]{0,12}?\b((?:\d{2}\.?\d{3}\.?\d{3}|[XYZ]-?\d{7})-?[A-HJ-NP-TV-Z])\b", _AI)
FISCAL_CODE = re.compile(r"\b[A-Z]{6}\d{2}[A-EHLMPRST]\d{2}[A-Z]\d{3}[A-Z]\b", _AI)
FISCAL_CODE_NAMED = re.compile(r"\bcodice[ _-]?fiscale\b[^\w\n]{0,5}([A-Z]{6}\d{2}[A-EHLMPRST]\d{2}[A-Z]\d{3}[A-Z])\b", _AI)
CPF = re.compile(r"(?<![\d.-])\d{3}\.\d{3}\.\d{3}-\d{2}(?![\d-])", _A)
CPF_NAMED = re.compile(r"\bCPF\b[^\d\n]{0,20}(\d{3}\.?\d{3}\.?\d{3}-?\d{2})(?!\d)", _AI)
SIN = re.compile(r'''(?:\bSIN|_sin|["']sin(?=["'])|\b[Ss]ocial [Ii]nsurance(?: [Nn]umber| [Nn]o\.?)?)["']?\s{0,3}(?:number|no\.?)?\s{0,3}(?:is|:|=|#)?\s{0,3}["']?(\d{3}([ -]?)\d{3}\2\d{3})(?![ -]?\d)''', _A)


def _dni_letter(v: str) -> bool:
    s = re.sub(r"[.-]", "", v).upper()
    n = re.sub(r"^[XYZ]", lambda m: str("XYZ".index(m.group(0))), s[:-1])
    return "TRWAGMYFPDXBNJZSQVHLCKE"[int(n) % 23] == s[-1]


def _fiscal_letter(v: str) -> bool:
    s = v.upper()
    odd = [1, 0, 5, 7, 9, 13, 15, 17, 19, 21, 2, 4, 18, 20, 11, 3, 6, 8, 12, 14, 16, 10, 22, 25, 24, 23]
    total = 0
    for i, c in enumerate(s[:15]):
        n = int(c) if c.isdigit() else ord(c) - 65
        total += n if i % 2 else odd[n]
    return total % 26 == ord(s[15]) - 65


def _cpf_digits(v: str) -> bool:
    d = [int(c) for c in re.sub(r"\D", "", v)]
    if len(set(d)) == 1:
        return False

    def check(n: int) -> int:
        return sum(x * (n + 1 - i) for i, x in enumerate(d[:n])) * 10 % 11 % 10

    return check(9) == d[9] and check(10) == d[10]


# How long an IBAN is, by country (the SWIFT IBAN registry).
IBAN_LENGTH = {
    c: int(g[:2])
    for g in re.split(
        r"\s(?=\d\d)",
        "15NO 16BE 18DK FO FI GL NL SD FK 19MK SI 20AT BA EE KZ LT LU MN XK 21CH HR LI LV 22BG BH CR DE GB GE IE ME RS VA 23AE GI IL IQ OM SO TL "
        "24AD CZ ES MD PK RO SA SE SK TN VG 25LY PT ST 26IS TR 27BI DJ FR GR IT MC MR SM 28AL AZ BY CY DO GT HN HU LB NI PL SV 29BR EG PS QA UA 30JO KW MU YE 31MT SC 32LC 33RU",
    )
    for c in g[2:].split()
}
IBAN_START = re.compile(r"(?<![A-Za-z0-9])[A-Za-z]{2}\d{2}(?=[ -]?[A-Za-z0-9])", _A)


def _loose_iban_spans(t: str) -> list[tuple[int, int]]:
    """An IBAN in small letters or with hyphens: country, length, digits and check digits must all hold."""
    out: list[tuple[int, int]] = []
    for m in IBAN_START.finditer(t):
        length = IBAN_LENGTH.get(m.group(0)[:2].upper())
        if not length:
            continue
        v, at = m.group(0), m.start() + 4
        while len(v) < length:
            if t[at:at + 1] in (" ", "-"):
                at += 1
            if not re.match(r"[A-Za-z0-9]", t[at:at + 1]):
                break
            v += t[at]
            at += 1
        if len(v) == length and not re.match(r"[A-Za-z0-9]", t[at:at + 1]) and len(re.sub(r"\D", "", v)) >= 10 and _real_iban(v.upper()):
            out.append((m.start(), at))
    return out


def _iban_spans(t: str) -> list[tuple[int, int]]:
    out: list[tuple[int, int]] = []
    pos = 0
    while True:
        m = IBAN.search(t, pos)
        if not m:
            return out
        m0 = m.group(0)
        ends = [x.start() for x in re.finditer(r"\s|$", m0)]
        end = next((e for e in reversed(ends) if _real_iban(m0[:e])), None)
        if end:
            out.append((m.start(), m.start() + end))
        pos = m.start() + (end if end else min(ends))


def _card_spans(run: str) -> list[tuple[int, int]]:
    groups = [(g.group(0), g.start(), g.end()) for g in re.finditer(r"\d+", run)]
    out: list[tuple[int, int]] = []
    for i, (text, start, end) in enumerate(groups):
        if _brand_card(text):
            out.append((start, end))
            continue
        if len(text) != 4:
            continue
        digits = text
        for j in range(i + 1, len(groups)):
            if len(digits) >= 19:
                break
            digits += groups[j][0]
            if _brand_card(digits):
                out.append((start, groups[j][2]))
                break
            if len(groups[j][0]) < 4 or len(groups[j][0]) > 6:
                break
    return out


def fixed_spans(t: str) -> list[tuple[str, int, int]]:
    """Each never sent value in readable text t: (kind, start, end)."""
    out: list[tuple[str, int, int]] = []

    def add(kind: str, start: int, value: str) -> None:
        out.append((kind, start, start + len(value)))

    def group(kind: str, rx: re.Pattern[str], ok=lambda v: True) -> None:
        for m in rx.finditer(t):
            v = m.group(1) if rx.groups >= 1 and m.group(1) is not None else m.group(0)
            if ok(v):
                add(kind, m.start() + m.group(0).rfind(v), v)

    for start, v in _secret_spans(t):
        add("secrets", start, v)
    group("secrets", PREFIXED_KEY)
    for start, v, _, _ in _real_values(t, HEADER_KEY, 1, lambda v, m: re.search(r"\d", v, _A), HEADER_REST):
        add("secrets", start, v)
    group("secrets", BEARER, _mixed)
    for start, v, _, _ in _real_values(t, PASSWORD_IS, 1, lambda v, m: re.search(r"[\d!@#$%^&*_]", v[:-1], _A), PASSWORD_REST):
        add("secrets", start, v)
    group("secrets", SIGN_IN_WITH)
    group("code", CODE_IS)
    for u in URL_RE.finditer(t):
        url = re.sub(r"[^\w/=-]+$", "", u.group(0), flags=_A)
        has = (
            any(re.search(r"\d", m.group(1)) and len(m.group(1)) >= 8 and _mixed(m.group(1)) for m in TOKEN_PARAM.finditer(url))
            or DIGIT_LINK.search(url) is not None
            or any(_mixed(m.group(1)) and not re.search(r"-[a-z]+-", m.group(1)) for m in TOKEN_PATH.finditer(url))
        )
        if has:
            add("link", u.start(), url)
    for m in DIGIT_RUN.finditer(t):
        for s, e in _card_spans(m.group(0)):
            add("card", m.start() + s, m.group(0)[s:e])
    group("card", DOTTED_CARD, lambda v: _brand_card(re.sub(r"\D", "", v)))
    for s, e in _iban_spans(t) + _loose_iban_spans(t):
        add("bank", s, t[s:e])
    group("bank", BANK_NUMBER)
    group("id", US_SSN, lambda v: re.search(r"[1-9]", v) is not None)
    group("id", PASSPORT)
    group("id", SSN_BARE, lambda v: len(re.findall(r"\d", v)) >= 6)
    group("id", NI_NUMBER)
    group("id", DNI, _dni_letter)
    group("id", FISCAL_CODE, _fiscal_letter)
    group("id", FISCAL_CODE_NAMED)
    group("id", CPF, _cpf_digits)
    group("id", CPF_NAMED, lambda v: re.search(r"[1-9]", v) is not None)
    group("id", SIN, lambda v: re.search(r"[1-9]", v) is not None and _luhn(re.sub(r"\D", "", v)))
    return out


def blank_spans(t: str, spans: list[tuple[int, int]]) -> str:
    """t with each span replaced by BLANKED, overlaps merged as blankFixed does."""
    out, at = [], 0
    for s, e in sorted(spans, key=lambda x: x[0]):
        if e <= at:
            continue
        if s > at:
            out.append(t[at:s])
        if s >= at:
            out.append(BLANKED)
        at = e
    out.append(t[at:])
    return "".join(out)


def blank_fixed(text: str) -> str:
    """dataClasses.ts blankFixed: the text with every never sent value taken out."""
    t = readable(text)
    spans = fixed_spans(t)
    if not spans:
        return text
    return blank_spans(t, [(s, e) for _, s, e in sorted(spans, key=lambda x: x[1])])


def fixed_hit(text: object) -> str | None:
    kinds = {k for k, _, _ in fixed_spans(readable(text))}
    return next((k for k in ("secrets", "code", "link", "card", "bank", "id") if k in kinds), None)

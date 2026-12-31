"""More offline rules, by kind of data: values named in prose, ID numbers of
more countries, bank and card numbers written with other separators, more key
makes, and values hidden by an encoding (percent, HTML and \\u escapes, "[.]").

Like extra.py, these live in the add on only, and each is written for a kind of
data, never for one example's wording. Standard library only, no network.
"""

from __future__ import annotations

import base64
import binascii
import codecs
import re

from .fixed import _brand_card, _real_iban

Span = tuple[int, int]
_A = re.ASCII
_AI = re.ASCII | re.IGNORECASE


# --- Values that are not values --------------------------------------------------
# What stands where a secret would: "<your-password>", "${API_KEY}", "********",
# "YOUR_TOKEN_HERE", a type name, a call, or a word about the secret ("required").
_STAND_IN = re.compile(
    r"^(?:"
    r"<[A-Za-z][A-Za-z _.-]*>?|\[[A-Za-z][A-Za-z _-]*\]|\{\{?[^{}]*\}?\}|\$\{[^}]*\}?|\$\([^)]*\)?|\$[A-Za-z_]\w*|%[A-Za-z_]+%|%[sd]|"
    r"[*•#.xX_-]{3,}|(?:[A-Za-z]+[_ -])*(?:your|my|insert|enter|replace|change)[_ -][A-Za-z_ -]+|[A-Za-z]+(?:[_ -][A-Za-z]+)*[_ -]here|"
    r"(?:process\.env|os\.environ|os\.getenv|import\.meta\.env|env|secrets|vars|config|settings|self|this|req|request)[.\[(].*|[A-Za-z_][A-Za-z_.]*\(.*|"
    r"/run/secrets/\S+|(?:var|local|data|module|args|params|props|ctx|opts|options)\.[A-Za-z_][\w.]*|"
    r"true|false|null|none|nil|undefined|required|optional|string|str|number|int|integer|bool|boolean|bytes|any|"
    r"todo|tbd|n/?a|redacted|removed|hidden|masked|example|placeholder|secret|password|token|"
    r"incorrect|invalid|valid|wrong|correct|missing|expired|hashed|encrypted|empty|unset|disabled|enabled|changed|updated|rotated|reset|revoked|"
    r"never|always|must|should|use|see|enter|choose|pick|keep|please|not"
    r")$",
    _AI,
)


def stand_in(value: str) -> bool:
    v = value.strip().lstrip("\"'`")
    # With and without what closes the call or sentence it stands in: '<YOUR_KEY>")'.
    while v:
        if _STAND_IN.match(v):
            return True
        if v[-1] not in "\"'`.,;:!?)]}":
            return False
        v = v[:-1]
    return False


_FIXED_LABEL = re.compile(r"^(?:password|passwd|pwd|api[_ -]?key|secret|token)\s*[:=]\s*(\S+)$", _AI)


def stand_in_label(match: str) -> bool:
    """A whole match of the app's "password: ..." pattern whose value is a stand in."""
    m = _FIXED_LABEL.match(match)
    return stand_in(m.group(1) if m else match)


def _mixed(v: str) -> bool:
    return re.search(r"\d", v) is not None and re.search(r"[A-Za-z]", v) is not None


# --- Secrets named in prose, markup and commands ----------------------------------
_Q = "[\"'`\u201c\u2018]?"
_END = "[^\\s\"'`\u201d\u2019<>]"
_PW = r"\b(?:contrase\u00f1a|passwort|kennwort|mot de passe|senha|pass ?word|passwd|pwd|passcode|passphrase|pw)\b[\"'*`]*"
# "password FakePw26!", "temporary password -> Spring-24", "the password for the router is ..."
PW_NEAR = re.compile(_PW + r"\s{0,3}(?:(?:is|was|to|=|:|->|=>|\u2192|-)\s{0,3})?" + _Q + "(" + _END + "{6,80})", re.I)
PW_FOR = re.compile(_PW + r"\s+(?:for|of|on|de[lr]?|du|da|do|f\u00fcr|pour|para)\s+[^\n:=]{1,40}?\s{0,2}(?:\bis\b|\bwas\b|\bes\b|\best\b|\bist\b|\blautet\b|\b\u00e9\b|:|=|->)\s{0,3}" + _Q + "(" + _END + "{5,80})", re.I)
# A plain word as the password, only where the sentence ends on it: "my password is swordfish".
PW_WORD = re.compile(_PW + r"\s{1,3}(?:is|was)\s{1,3}" + _Q + r"([A-Za-z]{5,40})[\"'`\u201d\u2019]?(?=\s*(?:$|[.,;!?)\n]))", re.I)
PW_QUOTED = re.compile(_PW + r"\s{0,3}(?:is|was|to|=|:|->)\s{0,3}(?:\"([^\"\n]{4,80})\"|'([^'\n]{4,80})'|\u201c([^\u201d\n]{4,80})\u201d|`([^`\n]{4,80})`)", re.I)
_PW_TALK = re.compile(r"^(?:sha-?\d+|md5|bcrypt\d*|base64|oauth2?|v?\d[\d.]*|\d+[- ]?(?:char\w*|days?|times?)|[a-z]+(?:-[a-z]+)*)$", re.I)
_NOT_PW_WORD = re.compile(r".*(?:ed|ing|able|ible)$|^(?:short|long|weak|strong|there|secure|unique|stale|safe|simple|empty|blank|private|yours|mine|unknown|different|case|similar|okay|fine|good|local|global|sensitive|static|temporary)$", re.I)

_KEY_LABEL = r"\b(?:(?:api|access|secret|private|service|account|auth|encryption|signing|master|license|licence|client|deploy|webhook|admin|live|prod(?:uction)?)[ _-]?(?:key|token|secret)|bearer token|credentials?|creds)\b[\"'*`]*"
KEY_NEAR = re.compile(_KEY_LABEL + r"\s{0,3}(?:(?:is|was|to|=|:|->|=>|\u2192)\s{0,3})?" + _Q + r"((?=[A-Za-z0-9])[A-Za-z0-9_\-./+=~]{8,})", re.I)
# "key FAKE-KEY-123", "token AB12-CD34": capitals and digits, as a bare word after "key" may be a name.
KEY_BARE = re.compile(r"(?i:\b(?:key|token|secret)\b)[\"'*`]*\s{0,3}(?:(?:is|was|=|:|->)\s{0,3})?" + _Q + r"((?=[A-Za-z0-9_\-+/=]*\d)(?=[A-Za-z0-9_\-+/=]*[A-Z])[A-Za-z0-9_\-+/=]{10,})", _A)
_UUID = re.compile(r"^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$", _AI)
AUTH_HEADER = re.compile(r"\b(?:proxy-)?authorization[\"']?\s{0,3}[:=]\s{0,3}[\"']?(?:(?:bearer|basic|token|apikey|api-key|digest|key)\s{1,3})?([^\s\"',]{6,})", _AI)
BASIC = re.compile(r"\bbasic\s{1,3}([A-Za-z0-9+/]{8,}={0,2})", _AI)
MARKUP = re.compile(r"<([\w:.-]*(?:password|passwd|pwd|secret|token|api[_-]?key|passphrase))\b[^>]*>\s*([^<\s][^<\n]{2,200}?)\s*</", _AI)
CURL_USER = re.compile(r"\b(?:curl|wget|http|https)\b[^\n|;]{0,200}?\s(?:-u|--user|--auth|-a)[ =]?['\"]?([^\s:'\"]{1,64}:[^\s'\"]{3,})", _AI)
URL_LOGIN = re.compile(r"\b[a-z][a-z0-9+.-]{1,20}://([^\s:/@]{0,64}:[^\s/@]{3,})@", _AI)
LOGIN_PAIR = re.compile(r"\b(?:login|creds?|credentials?|log ?in with|sign ?in with|account)\b\s{0,3}(?:is|are|:|=)?\s{0,3}[\w.@+-]{2,64}\s{0,2}[/:|]\s{0,2}([^\s\"',]{6,64})", _AI)
# STRIPE_KEY=..., SIGNING_KEY: ... in config. A cache, sort or public key is not a secret.
ENV_KEY = re.compile(r"\b([A-Za-z0-9_]{1,60}_KEY)[\"']?\s{0,2}[=:]\s{0,2}[\"']?([^\s\"',;]{8,})", _AI)
_OPEN_KEY = re.compile(r"(?:public|primary|foreign|cache|sort|partition|unique|idempotency|row|group|object|lookup|translation|i18n)_key$", _AI)


# A bare hex key in quotes, in a line that says a key or token is there and does not talk of hashes.
_HEX_KEY = re.compile(r"[\"'`]([0-9a-f]{32}|[0-9a-f]{40}|[0-9a-f]{64})[\"'`]", _AI)
_KEY_TALK = re.compile(r"\b(?:api|auth|access|secret|client|bearer)[ _-]?(?:key|token|secret)\b", _AI)
_HASH_TALK = re.compile(r"\b(?:commit|sha-?\d*|hash\w*|md5|digest|checksum|trace|etag|revision|fingerprint)\b", _AI)


def named_secret_spans(t: str) -> list[Span]:
    out: list[Span] = []
    if _KEY_TALK.search(t) and not _HASH_TALK.search(t):
        out += [m.span(1) for m in _HEX_KEY.finditer(t)]

    def take(m: re.Match[str], g: int, ok) -> None:
        v = m.group(g).rstrip(".,;:!?)]}")
        if len(v) >= 4 and not stand_in(m.group(g)) and ok(v):
            out.append((m.start(g), m.start(g) + len(v)))

    def strongish(v: str) -> bool:
        return not _PW_TALK.match(v) and "://" not in v and (_mixed(v) or (re.search(r"[A-Za-z]", v) is not None and re.search(r"[!@#$%^&*_]", v) is not None))

    for m in PW_NEAR.finditer(t):
        take(m, 1, strongish)
    for m in PW_FOR.finditer(t):
        take(m, 1, strongish)
    for m in PW_WORD.finditer(t):
        take(m, 1, lambda v: not _NOT_PW_WORD.match(v))
    for m in PW_QUOTED.finditer(t):
        take(m, next(g for g in (1, 2, 3, 4) if m.group(g) is not None), lambda v: True)
    for m in KEY_NEAR.finditer(t):
        take(m, 1, lambda v: _mixed(v) and "://" not in v)
    for m in KEY_BARE.finditer(t):
        take(m, 1, lambda v: not _UUID.match(v))
    for m in AUTH_HEADER.finditer(t):
        take(m, 1, lambda v: v.lower() not in ("bearer", "basic", "digest", "apikey", "header", "headers"))
    for m in BASIC.finditer(t):
        try:
            if b":" in base64.b64decode(m.group(1) + "=" * (-len(m.group(1)) % 4)):
                out.append((m.start(1), m.end(1)))
        except (binascii.Error, ValueError):
            pass
    for m in MARKUP.finditer(t):
        take(m, 2, lambda v: True)
    for m in CURL_USER.finditer(t):
        take(m, 1, lambda v: not stand_in(v.split(":", 1)[1]))
    for m in URL_LOGIN.finditer(t):
        take(m, 1, lambda v: not stand_in(v.split(":", 1)[1]))
    for m in LOGIN_PAIR.finditer(t):
        take(m, 1, lambda v: _mixed(v) and "/" not in v)
    for m in ENV_KEY.finditer(t):
        if not _OPEN_KEY.search(m.group(1)):
            take(m, 2, _mixed)
    return out


# --- Keys by their make -------------------------------------------------------------
KEY_MAKES = re.compile(
    r"(?<![A-Za-z0-9])(?:"
    r"hf_[A-Za-z0-9]{12,}|pypi-[A-Za-z0-9_-]{16,}|do[opr]_v1_[A-Za-z0-9]{16,}|shp(?:at|ca|pa|ss)_[A-Za-z0-9]{12,}|sq0[a-z]{3}-[A-Za-z0-9_-]{16,}|"
    r"ya29\.[A-Za-z0-9_-]{12,}|whsec_[A-Za-z0-9+/=]{10,}|xai-[A-Za-z0-9]{16,}|gsk_[A-Za-z0-9]{16,}|r8_[A-Za-z0-9]{16,}|nvapi-[A-Za-z0-9_-]{16,}|"
    r"lin_api_[A-Za-z0-9]{12,}|ntn_[A-Za-z0-9]{16,}|ATATT3[A-Za-z0-9_=-]{12,}|key-[0-9a-f]{20,}|AC[0-9a-f]{32}|SK[0-9a-f]{32}|dckr_pat_[A-Za-z0-9_-]{10,}|"
    r"sbp_[A-Za-z0-9]{16,}|glsa_[A-Za-z0-9_]{12,}|dapi[0-9a-f]{20,}|xapp-[A-Za-z0-9-]{10,}|EAA[A-Za-z0-9]{20,}|\d{8,10}:AA[A-Za-z0-9_-]{20,}|"
    r"(?:sk|pk|rk)_(?:live|test)_\s{1,3}[A-Za-z0-9_]{6,})",
    _A,
)
WEBHOOK = re.compile(r"https://(?:hooks\.slack\.com/(?:services|workflows)|(?:\w+\.)?discord(?:app)?\.com/api/webhooks|[\w.-]*webhook\.office\.com)/[^\s\"'<>]{6,}", _AI)
# A login token whose parts were put apart by spaces or line ends, or its first part alone.
JWT_LOOSE = re.compile(r"\beyJ[A-Za-z0-9_-]{8,}(?:\s{0,3}\.\s{0,3}[A-Za-z0-9_-]{4,}){1,4}(?:\s{0,2}\.)?", _A)
JWT_PART = re.compile(r"\beyJ[A-Za-z0-9_-]{10,}", _A)


def key_make_spans(t: str) -> list[Span]:
    out = [(m.start(), m.end()) for rx in (KEY_MAKES, WEBHOOK, JWT_LOOSE) for m in rx.finditer(t)]
    for m in JWT_PART.finditer(t):
        w = m.group(0)
        try:
            s = base64.urlsafe_b64decode(w + "=" * (-len(w) % 4)).decode("utf-8", "replace")
        except (binascii.Error, ValueError):
            continue
        if s.startswith('{"'):
            out.append((m.start(), m.end()))
    return out


# --- Bank and card numbers -------------------------------------------------------------
_IBAN_ANY = re.compile(r"(?<![A-Za-z0-9])[A-Za-z]{2}\d{2}(?:[ .-]{0,2}[A-Za-z0-9]){11,30}(?![A-Za-z0-9])", _A)
_IBAN_NAMED = re.compile(r"\biban\b[\"']?\s{0,3}(?:number|no\.?|is|:|=|#)?\s{0,3}[:=]?\s{0,3}[\"']?([A-Za-z]{2}\d{2}(?:[ -]?[A-Za-z0-9]{4}){2,7}(?:[ -]?[A-Za-z0-9]{1,3})?)(?![A-Za-z0-9])", _AI)
_ACCOUNT = re.compile(r"\b(?:acct|account|acc|a/c|bank account|routing|aba|sort ?code|bsb|giro|clabe)[ _-]{0,2}(?:number|no\.?|num\.?|nr\.?|#)?[\"']?\s{0,3}(?:is|:|=|#)?\s{0,3}[\"']?(\d(?:[ -]?\d){5,19})(?![ -]?\d)", _AI)
_CARD_GROUPS = re.compile(r"(?<![\d.])(?:\d{4}[^\w\n]{1,3}|\d{4}[_\n]){3}\d{4}(?!\d)|(?<![\d.])3[47]\d{2}[\W_]{1,3}\d{6}[\W_]{1,3}\d{5}(?!\d)", _A)
_CARD_NAMED = re.compile(r"\b(?:card|pan|visa|mastercard|amex|discover|maestro|cc|credit ?card|debit ?card)\b[\"']?\s{0,3}(?:number|no\.?|num|nr\.?|#|is|on file)?[\"']?\s{0,3}[:=#]?\s{0,3}[\"']?(\d(?:[ .-]?\d){12,18})(?!\d)", _AI)

_CARD_CODE = re.compile(r"(?<!\d)(?P<card>\d(?:[ .-]?\d){12,18})(?!\d)[^\n]{0,40}?\b(?:code|cvv2?|cvc2?|cid|csc)\b\s{0,2}(?:is|:|=|#)?\s{0,2}(\d{3,4})\b", _AI)


def money_spans(t: str) -> list[Span]:
    out: list[Span] = []
    for m in _IBAN_ANY.finditer(t):
        raw = m.group(0)
        for e in [x.start() for x in re.finditer(r"[ .-]|$", raw)][::-1]:
            v = re.sub(r"[ .-]", "", raw[:e]).upper()
            if len(v) < 15:
                break
            if _real_iban(v):
                out.append((m.start(), m.start() + e))
                break
    for rx in (_IBAN_NAMED, _ACCOUNT, _CARD_NAMED):
        out += [(m.start(1), m.end(1)) for m in rx.finditer(t)]
    for m in _CARD_GROUPS.finditer(t):
        if _brand_card(re.sub(r"\D", "", m.group(0))):
            out.append((m.start(), m.end()))
    # The code that goes with a card: "3782 822463 10005, code 4188".
    out += [m.span(2) for m in _CARD_CODE.finditer(t) if _brand_card(re.sub(r"\D", "", m.group("card")))]
    return out


# --- Government ID numbers ---------------------------------------------------------------
_ID_WORDS = (
    r"(?i:social[ _-]?security|social[ _-]?insurance|national[ _-]?insurance|national[ _-]?(?:id|identity|identification)|citizen[ _-]?id|identity card|"
    r"id card|government id|passport|driver'?s?[ _-]?licen[cs]e|driving[ _-]?licen[cs]e|tax[ _-]?(?:id|payer[ _-]?id|file)|ssn|nino|dni|pesel|cpf|cnpj|curp|"
    r"codice[ _-]?fiscale|bsn|aadhaa?r|nric|hkid|personnummer|f[o\u00f8]dselsnummer|steuer-?id(?:nummer|entifikationsnummer)?|ausweis(?:nummer)?|itin|medicare|nhs|c[e\u00e9]dula|insee|"
    r"emirates id|resident registration|my number|pasaporte|passeport|reisepass|personalausweis)"
    r"|SIN|NI|NIE|NIF|FIN|RUT|CPR|DL|TIN|EIN|TFN|RRN|NIR|RG|PAN card"
)
ID_NAMED = re.compile(
    r"(?<![A-Za-z0-9])(?:" + _ID_WORDS + r")(?![A-Za-z0-9])[\"']?(?:[ _-]{0,2}(?i:number|no\.?|nr\.?|num\.?|card|code|test|#))*[\"']?\s{0,3}(?i:is|was|:|=|#|-)?\s{0,3}[\"']?"
    r"((?:[A-Z0-9]|[a-z]{1,2}(?=[ ]?\d))(?:[ ./-]?[A-Z0-9]){5,20}[a-z]?)(?![A-Za-z0-9])",
    _A,
)
_NINO = re.compile(r"(?<![A-Za-z0-9])[A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z] ?\d{2} ?\d{2} ?\d{2} ?[A-D](?![A-Za-z0-9])", _A)
_FISCALE = re.compile(r"\b[A-Z]{6}\d{2}[A-EHLMPRST]\d{2}[A-Z]\d{3}[A-Z]\b", _A)
_CURP = re.compile(r"\b[A-Z]{4}\d{6}[HM][A-Z]{5}[A-Z0-9]\d\b", _A)
_DNI = re.compile(r"(?<![A-Za-z0-9])([XYZ]?)-?(\d{7,8})-?([A-HJ-NP-TV-Z])(?![A-Za-z0-9])", _A)
_CPF = re.compile(r"(?<![\d.])\d{3}\.\d{3}\.\d{3}-\d{2}(?!\d)", _A)
_NRIC = re.compile(r"\b([STFG])(\d{7})([A-Z])\b", _A)


def _dni_ok(m: re.Match[str]) -> bool:
    head, digits, letter = m.groups()
    if len(digits) != (7 if head else 8):
        return False
    return "TRWAGMYFPDXBNJZSQVHLCKE"[int({"": "", "X": "0", "Y": "1", "Z": "2"}[head] + digits) % 23] == letter


def _nric_ok(m: re.Match[str]) -> bool:
    head, digits, letter = m.groups()
    n = sum(int(d) * w for d, w in zip(digits, (2, 7, 6, 5, 4, 3, 2))) + (4 if head in "TG" else 0)
    return ("JZIHGFEDCBA" if head in "ST" else "XWUTRQPNMLK")[n % 11] == letter


def id_spans(t: str) -> list[Span]:
    out = []
    for m in ID_NAMED.finditer(t):
        if len(re.findall(r"\d", m.group(1))) >= 5:
            out.append((m.start(1), m.end(1)))
    for rx in (_NINO, _FISCALE, _CURP, _CPF):
        out += [(m.start(), m.end()) for m in rx.finditer(t)]
    out += [(m.start(), m.end()) for m in _DNI.finditer(t) if _dni_ok(m)]
    out += [(m.start(), m.end()) for m in _NRIC.finditer(t) if _nric_ok(m)]
    return out


# --- Contact details a word names ------------------------------------------------------------
# A bare or short number is a phone number when the word before it says so: "phone 2025550143", "call 555-0143".
PHONE_NAMED = re.compile(
    r"\b(?:phone|telephone|tel|mobile|cell|fax|call(?: me)?|callback|ring|dial|sms|t[\u00e9e]l[\u00e9e]phone|telefon|tel[\u00e9e]fono|handy|m[\u00f3o]vil|portable|whats ?app|text me|hotline|reach me)(?: ?(?:number|no\.?|nr\.?|#))?[\"']?\s{0,2}(?:is|at|on|to|:|=)?\s{0,2}[\"']?"
    r"(\+?\(?\d[\d\s()./-]{5,18}\d)(?![\w]|[.,]\d)",
    _AI,
)
EMAIL_WIDE = re.compile(r"[\w.%+'\u2019-]{1,64}@[\w-]+(?:\.[\w-]+)*\.[^\W\d_]{2,}")
EMAIL_SPACED = re.compile(r"\b[A-Za-z0-9._+-]{1,64}\s{0,2}@\s{1,2}[A-Za-z0-9-]+(?:\s{0,2}\.\s{0,2}[A-Za-z0-9-]+){0,3}\s{0,2}\.\s{0,2}(?:com|org|net|edu|gov|io|co|example|test|invalid|internal|local)\b", _AI)
EMAIL_WORDS = re.compile(r"\b[A-Za-z0-9.+]{1,64}[_-]at[_-][A-Za-z0-9]+(?:[_-]dot[_-][A-Za-z0-9]+){1,3}\b|\b[A-Za-z0-9._+-]{1,64}[\(\[]a[\)\]][A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+\b", _AI)
_NOT_EMAIL = re.compile(r"^git@(?:github|gitlab|bitbucket)\.\w+$|@\d+x?(?:\.\d+)*\.(?:png|jpe?g|gif|svg|webp|ico)$|@v?\d+\.\d+", _AI)
# A template, not someone's address: "you@yourcompany.com", "name@domain.com".
TEMPLATE_EMAIL = re.compile(r"^(?:you|your[\w.-]*|user(?:name)?|name|someone|somebody|first\.?last|first\.?name|email)@(?:your[\w-]*|domain|company|email|website|host)\.[a-z]{2,}$|^(?:you|your[\w.-]*|name|first\.?name|email)@example\.(?:com|org|net)$", _AI)


def not_an_address(v: str) -> bool:
    return _NOT_EMAIL.search(v) is not None or TEMPLATE_EMAIL.match(v) is not None


def named_contact_spans(t: str) -> list[Span]:
    out = []
    for m in PHONE_NAMED.finditer(t):
        v = m.group(1)
        d = re.sub(r"\D", "", v)
        if 7 <= len(d) <= 15 and len(set(d)) > 1 and not re.match(r"(?:19|20)\d\d[-/.]\d{1,2}[-/.]\d{1,2}", v):
            out.append((m.start(1), m.end(1)))
    for rx in (EMAIL_WIDE, EMAIL_SPACED, EMAIL_WORDS):
        out += [(m.start(), m.end()) for m in rx.finditer(t) if not not_an_address(m.group(0))]
    return out


# A checksum of a file or an image, "sha512-...=", "sha256:...": long and random, but not a secret.
# A picture or font written into a page is the same.
CHECKSUM = re.compile(r"\bsha(?:1|224|256|384|512)[-:][A-Za-z0-9+/]{20,}={0,2}|\bdata:(?:image|font|audio|video)/[\w.+-]+;base64,[A-Za-z0-9+/]+={0,2}")


# --- Encodings that hide a value -----------------------------------------------------------------
_ESCAPE = re.compile(
    r"\\\n[ \t]*|%([2-7][0-9A-Fa-f])|&#(\d{2,3});|&#[xX]([0-9A-Fa-f]{2});|\\u00([2-7][0-9A-Fa-f])|\\x([2-7][0-9A-Fa-f])|&(commat|period|colon|equals|lowbar|hyphen);|"
    r"[\[\(\{]\s?([.@:])\s?[\]\)\}]|(?<=\d)\s{0,2}[\[\(]?\s?\b[dD][oO][tT]\b\s?[\]\)]?\s{0,2}(?=\d)",
    _A,
)
_NAMED = {"commat": "@", "period": ".", "colon": ":", "equals": "=", "lowbar": "_", "hyphen": "-"}


def unescaped(t: str) -> tuple[str, list[int]] | None:
    """The text with escapes written out, and where each of its characters
    starts in t (one more entry for the end), or None when it has none."""
    out: list[str] = []
    at: list[int] = []
    pos = 0
    for m in _ESCAPE.finditer(t):
        if m.group(0).startswith("\\\n"):
            # A long line broken in two by a backslash: the parts are one value.
            out.append(t[pos:m.start()])
            at.extend(range(pos, m.start()))
            pos = m.end()
            continue
        if m.group(2):
            n = int(m.group(2))
            if not 32 <= n < 127:
                continue
            ch = chr(n)
        elif m.group(6):
            ch = _NAMED[m.group(6)]
        elif m.group(7):
            ch = m.group(7)
        else:
            code = m.group(1) or m.group(3) or m.group(4) or m.group(5)
            ch = chr(int(code, 16)) if code else "."
        if len(ch) != 1 or not 32 <= ord(ch) < 127:
            continue
        out.append(t[pos:m.start()])
        at.extend(range(pos, m.start()))
        out.append(ch)
        at.append(m.start())
        pos = m.end()
    if not out:
        return None
    out.append(t[pos:])
    at.extend(range(pos, len(t) + 1))
    return "".join(out), at


# "H-u-n-t-e-r-2": single characters with one and the same sign between them.
_DOTTED_OUT = re.compile(r"(?<![A-Za-z0-9])[^\s](?:([-_.*|~\u00b7\u2022/])[^\s])(?:\1[^\s]){6,}(?![A-Za-z0-9])", _A)
_PARTS = re.compile(r"\b(?:(?:part|piece|chunk|half|segment|seg|p)[ _-]?(?:\d|one|two|three|a|b|c)|(?:first|second|third|last|other) (?:part|half|piece|bit))\b[\"']?\s{0,2}(?:is|:|=)?\s{0,2}[\"']?([A-Za-z0-9_\-+/.@!$%^&*]{2,64})", _AI)
_ARRAY = re.compile(r"\[\s*((?:\"[^\"\n]{1,60}\"|'[^'\n]{1,60}')(?:\s*,\s*(?:\"[^\"\n]{1,60}\"|'[^'\n]{1,60}')){1,12})\s*\]\s*\.join\(\s*(?:\"([^\"]*)\"|'([^']*)')?\s*\)")
_DIGIT_WORD = r"(?:zero|oh|one|two|three|four|five|six|seven|eight|nine)"
_DIGIT_WORDS = re.compile(r"\b" + _DIGIT_WORD + r"(?:[\s,.-]{1,3}" + _DIGIT_WORD + r"){6,}\b", _AI)
_BASE32 = re.compile(r"(?<![A-Za-z0-9])[A-Z2-7]{16,}={0,6}(?![A-Za-z0-9=])", _A)
_WORDS = re.compile(r"\S{8,}")
_SECRETISH = re.compile(r"(?:sk|pk|rk)_|key|secret|pass|token|@", _AI)


def hidden_spans(t: str, has_secret) -> list[Span]:
    out: list[Span] = []
    for m in _DOTTED_OUT.finditer(t):
        joined = m.group(0).replace(m.group(1), "")
        if has_secret(joined) or (len(joined) >= 8 and _mixed(joined)):
            out.append((m.start(), m.end()))
    parts = list(_PARTS.finditer(t))
    if len(parts) >= 2:
        joined = "".join(p.group(1) for p in parts)
        if has_secret(joined) or (len(joined) >= 10 and _mixed(joined)):
            out += [(p.start(1), p.end(1)) for p in parts]
    for m in _ARRAY.finditer(t):
        pieces = [a or b for a, b in re.findall(r"\"([^\"\n]+)\"|'([^'\n]+)'", m.group(1))]
        joined = (m.group(2) or m.group(3) or "").join(pieces)
        if has_secret(joined) or (_KEY_TALK.search(t) and _mixed(joined) and len(joined) >= 8):
            out.append(m.span(1))
    out += [(m.start(), m.end()) for m in _DIGIT_WORDS.finditer(t)]
    for m in _BASE32.finditer(t):
        w = m.group(0).rstrip("=")
        try:
            s = base64.b32decode(w + "=" * (-len(w) % 8)).decode("ascii")
        except (binascii.Error, ValueError):
            continue
        if s.isprintable() and (has_secret(s) or _SECRETISH.search(s)):
            out.append((m.start(), m.end()))
    # Said to be backwards or in ROT13: read each word that way.
    turns = []
    if re.search(r"\b(?:revers\w*|backwards?)\b", t, re.I):
        turns.append(lambda w: w[::-1])
    if re.search(r"\brot-?13\b", t, re.I):
        turns.append(lambda w: codecs.encode(w, "rot13"))
    for turn in turns:
        for m in _WORDS.finditer(t):
            w = m.group(0).strip("\"'`,;()")
            if not has_secret(w) and (has_secret(turn(w)) or (_mixed(w) and _SECRETISH.search(turn(w)))):
                s = m.start() + m.group(0).find(w)
                out.append((s, s + len(w)))
    return out

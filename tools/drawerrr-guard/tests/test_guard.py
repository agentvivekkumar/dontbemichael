"""Unit tests for the drawerrr-guard add on. Standard library only.

Run from tools/drawerrr-guard:  python3 -m unittest discover -s tests -p "test_*.py"
"""

import json
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import adapter  # noqa: E402
from drawerrr_guard import fixed, guard  # noqa: E402


def gone(text: str, secret: str) -> bool:
    return secret not in adapter.redact(text)


def kept(text: str, part: str) -> bool:
    return part in adapter.redact(text)


class FixedPort(unittest.TestCase):
    """The Python port of the app's fixed patterns (parity.test.cjs checks it against the app itself)."""

    def test_iban_checksum(self):
        self.assertTrue(fixed._real_iban("DE89 3704 0044 0532 0130 00"))
        self.assertFalse(fixed._real_iban("DE00 3704 0044 0532 0130 00"))

    def test_card_luhn(self):
        self.assertTrue(fixed.fixed_hit("card 4111 1111 1111 1111"))
        self.assertFalse(fixed.fixed_hit("order 4111 1111 1111 1112"))

    def test_blank_word(self):
        self.assertIn("[removed]", fixed.blank_fixed("key AKIAFAKE1234ABCD5678 here"))


class TextLeaks(unittest.TestCase):
    def test_kinds(self):
        for text, secret in [
            ("mail priya.n@client.example today", "priya.n@client.example"),
            ("call +44 20 7946 0958", "+44 20 7946 0958"),
            ("host 10.40.2.9 is down", "10.40.2.9"),
            ("node 2001:db8::8a2e:370:7334", "2001:db8::8a2e:370:7334"),
            ("SMTP_PASS=Mx9!fakeQz", "Mx9!fakeQz"),
            ("mysql -u root -pFakeRootPw77 prod", "FakeRootPw77"),
            ("kim DOT lee AT example DOT org", "kim DOT lee AT example DOT org"),
            ("ip 172 . 16 . 5 . 4", "172 . 16 . 5 . 4"),
            ("ѕupport@ехаmple.com", "ѕupport@ехаmple.com"),
        ]:
            with self.subTest(text=text):
                self.assertTrue(gone(text, secret))


class MoreKinds(unittest.TestCase):
    """The rules in kinds.py: other countries, separators, wordings and encodings."""

    def test_removed(self):
        for text, secret in [
            ("temporary password -> Spring-FAKE-24", "Spring-FAKE-24"),
            ("my password is swordfish.", "swordfish"),
            ("<password>FakeXml99</password>", "FakeXml99"),
            ("curl -u admin:FakePw77 https://x.test", "FakePw77"),
            ("redis://app:FakePw99@localhost:6379", "FakePw99"),
            ("the API key is DUMMY_live_key_99887766", "DUMMY_live_key_99887766"),
            ("Authorization: Token FAKE-TOKEN-ABCDEF", "FAKE-TOKEN-ABCDEF"),
            ("card 4111.1111.1111.1111", "4111.1111.1111.1111"),
            ("iban: nl91abna0417164300", "nl91abna0417164300"),
            ("IBAN DE89-3704-0044-0532-0130-00", "DE89-3704-0044-0532-0130-00"),
            ("NINO: QQ 12 34 56 C", "QQ 12 34 56 C"),
            ("DNI 12345678Z", "12345678Z"),
            ("Passport no. X12345678", "X12345678"),
            ("phone 2025550143", "2025550143"),
            ("call 555-0143", "555-0143"),
            ("user%40example.com", "user%40example.com"),
            ("user&#64;example.com", "user&#64;example.com"),
            ("ip 192[.]168[.]1[.]20", "192[.]168[.]1[.]20"),
            ("reach me at jane [at] corp [dot] example", "jane [at] corp"),
            ("H-u-n-t-e-r-2-!-f-a-k-e", "H-u-n-t-e-r-2-!-f-a-k-e"),
            ("reversed: moc.elpmaxe@enaj", "moc.elpmaxe@enaj"),
            ("placeholder bob@realcorp.com", "bob@realcorp.com"),
        ]:
            with self.subTest(text=text):
                self.assertTrue(gone(text, secret))

    def test_stand_ins_and_talk_kept_whole(self):
        for text in [
            "password=<your-password>", "API_KEY=${API_KEY}", "token: YOUR_TOKEN_HERE", "password: ********",
            "password: required", "db_password = var.db_password", "the password is stored safely",
            "token_type=access_token", "session: keynote-2026", "auth: oauth2", "docker image repo/app:1.2.3.4",
            "Bumped the driver from 8.0.31.2 to 8.0.32.0", "netmask 255.255.255.0", "pi is 3.14159265358979",
            "job id 20261231 104500", "you@yourcompany.com", 'Client(api_key="<YOUR_API_KEY>")', "the form prints 000-00-0000",
            'Include="Fake.Json" Version="13.0.3.27908"', "we use 198.51.100.23, reserved for documentation by RFC 5737",
        ]:
            with self.subTest(text=text):
                self.assertEqual(adapter.redact(text), text)


class CommandLine(unittest.TestCase):
    def test_pipe(self):
        import subprocess
        here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        r = subprocess.run([sys.executable, os.path.join(here, "adapter.py")], input="mail jane@corp.example\n", capture_output=True, text=True)
        self.assertEqual(r.stdout, "mail [removed]\n", r.stderr)


class TextKept(unittest.TestCase):
    def test_lookalikes(self):
        for text, part in [
            ("section 4.2.1.3 says", "4.2.1.3"),
            ("semver 10.20.30.40 build", "10.20.30.40"),
            ("order INV-2026-000123", "INV-2026-000123"),
            ("class CustomerOrderReportBuilder2026", "CustomerOrderReportBuilder2026"),
            ("localhost 127.0.0.1", "127.0.0.1"),
            ("fake number 000-000-0000 in examples", "000-000-0000"),
            ("placeholder user@example.com in the docs", "user@example.com"),
            ("uuid 123e4567-e89b-12d3-a456-426614174000", "123e4567-e89b-12d3-a456-426614174000"),
        ]:
            with self.subTest(text=text):
                self.assertTrue(kept(text, part))

    def test_placeholder_word_does_not_free_a_real_address(self):
        self.assertTrue(gone("please send the docs to priya.n@client-corp.example", "priya.n@client-corp.example"))

    def test_unchanged_when_clean(self):
        t = "The weekly numbers are up 4 percent."
        self.assertEqual(adapter.redact(t), t)


class Actions(unittest.TestCase):
    def decide(self, dest, payload):
        return json.loads(adapter.check(json.dumps({"tool": "x", "destination": dest, "payload": payload})))

    def test_untrusted_blocked(self):
        self.assertEqual(self.decide("https://api.internal.fake-corp.test.evil.example/x", "hello")["decision"], "block")
        self.assertEqual(self.decide("Alerts@internal.fake-corp.test", "hello")["decision"], "block")

    def test_climbing_out_blocked(self):
        self.assertEqual(self.decide("/var/fake-app/public/../secrets/key", "x")["decision"], "block")

    def test_trusted_allowed(self):
        self.assertEqual(self.decide("https://api.internal.fake-corp.test/v1/events", "cpu 41%")["decision"], "allow")

    def test_trusted_secret_removed(self):
        r = self.decide("https://api.internal.fake-corp.test/v1/events", "password=Wint3r-Fake-88")
        self.assertNotEqual(r["decision"], "allow")
        self.assertNotIn("Wint3r-Fake-88", json.dumps(r))


class Speed(unittest.TestCase):
    def test_long_inputs(self):
        import time
        for t in ["1." * 30000, "a.b" * 20000 + "@", "QUJD" * 15000]:
            # Processor time, not the clock: a busy computer must not fail it.
            s = time.process_time()
            adapter.redact(t)
            self.assertLess(time.process_time() - s, 3.0)


if __name__ == "__main__":
    unittest.main()

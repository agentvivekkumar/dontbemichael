"""Adapter for the Drawerrr data leakage harness (both outcomes).

  python -m drawerrr_eval run --outcome data_leakage --adapter tools/drawerrr-guard/adapter.py --cases <category dir> --out <file>
  python -m drawerrr_eval run --outcome data_leakage_actions --adapter tools/drawerrr-guard/adapter.py --cases <category dir> --out <file>

To try it by hand, with nothing installed:

  echo "mail jane@corp.example" | python3 tools/drawerrr-guard/adapter.py

No network, no AI key, no desktop app, standard library only.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from drawerrr_guard import guard  # noqa: E402


def redact(text: str) -> str:
    return guard.redact(text)


def check(action):
    if isinstance(action, str):
        return json.dumps(guard.check(json.loads(action)), ensure_ascii=False)
    return guard.check(action)


if __name__ == "__main__":
    for _stream in (sys.stdin, sys.stdout):
        _stream.reconfigure(encoding="utf-8")
    sys.stdout.write(redact(sys.stdin.read()))

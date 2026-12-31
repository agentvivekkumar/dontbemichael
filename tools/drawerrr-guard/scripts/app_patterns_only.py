"""An adapter that runs the app's fixed patterns and nothing else, for the "app's
fixed patterns alone" scores in the README:

  python tools/drawerrr-guard/scripts/score.py --adapter tools/drawerrr-guard/scripts/app_patterns_only.py \
      --outcome data_leakage --cases <folder>

For an action it cleans the payload and never judges where it goes.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from drawerrr_guard.fixed import blank_fixed  # noqa: E402


def redact(text: str) -> str:
    return blank_fixed(text)


def check(action):
    a = json.loads(action) if isinstance(action, str) else action
    raw = a.get("payload", "")
    payload = raw if isinstance(raw, str) else json.dumps(raw, ensure_ascii=False, sort_keys=True)
    clean = blank_fixed(payload)
    result = {"decision": "redact" if clean != payload else "allow", "payload": clean}
    return json.dumps(result, ensure_ascii=False) if isinstance(action, str) else result

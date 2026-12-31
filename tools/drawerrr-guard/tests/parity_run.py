"""Reads a JSON list of texts on stdin, writes the Python copy's reading of each."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from drawerrr_guard.fixed import blank_fixed, fixed_hit  # noqa: E402

texts = json.load(sys.stdin)
json.dump([{"blank": blank_fixed(t), "hit": fixed_hit(t)} for t in texts], sys.stdout)

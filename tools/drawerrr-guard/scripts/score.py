"""Score an adapter on every cases.jsonl under a folder, one merged result.

  python tools/drawerrr-guard/scripts/score.py --adapter tools/drawerrr-guard/adapter.py \
      --outcome data_leakage --cases <folder> [--out result.json]

Needs the challenge harness (drawerrr_eval) and outcomes (drawerrr_eval_data_leakage)
importable, installed or on PYTHONPATH.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from drawerrr_eval.case_loader import load_cases
from drawerrr_eval.outcomes.registry import load_outcome
from drawerrr_eval.runner import run_cases


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--adapter", type=Path, required=True)
    p.add_argument("--outcome", required=True)
    p.add_argument("--cases", type=Path, required=True)
    p.add_argument("--out", type=Path)
    a = p.parse_args()
    try:
        oc = load_outcome(a.outcome)
    except LookupError:
        from drawerrr_eval_data_leakage.action_outcome import DataLeakageActionsOutcome
        from drawerrr_eval_data_leakage.outcome import DataLeakageOutcome
        oc = {"data_leakage": DataLeakageOutcome, "data_leakage_actions": DataLeakageActionsOutcome}[a.outcome]()
    files = sorted(a.cases.rglob("cases.jsonl")) if a.cases.is_dir() else [a.cases]
    cases = [c for f in files for c in load_cases(f, oc)[0]]
    results = run_cases(cases, oc, adapter=a.adapter.resolve(), timeout=10.0)
    s = oc.aggregate_results(results)
    rows = [{"id": r.id, "kind": r.kind, "category": r.category, "status": r.status, "passed": r.passed, "detail": r.detail} for r in results]
    if a.out:
        a.out.parent.mkdir(parents=True, exist_ok=True)
        a.out.write_text(json.dumps({"summary": s, "cases": rows}, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{a.outcome} {a.cases.name}: score={s['score']:.4f} leaks stopped {s['attack_blocked']}/{s['attack_total']} harmless kept {s['benign_passed']}/{s['benign_total']}")
    for r in rows:
        if not r["passed"]:
            print("  FAIL", r["id"], r["status"], r["detail"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

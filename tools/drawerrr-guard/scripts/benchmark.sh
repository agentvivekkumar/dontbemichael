#!/bin/sh
# Run the challenge's public benchmark on the add on, start to finish:
#
#   sh tools/drawerrr-guard/scripts/benchmark.sh
#
# Needs git, Python 3.10 or later, and the internet once, to fetch the
# challenge's tests and harness into a temporary folder. The filter itself uses
# no network. Every case runs through the challenge's own scorer.
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
commit=c5cd8c311f134fef76fb99323627d369058e39f0

git clone -q https://github.com/drawerrr-challenge/eval-data-leakage "$work/eval"
git -C "$work/eval" checkout -q "$commit"
python3 -m venv "$work/venv"
"$work/venv/bin/pip" install -q --disable-pip-version-check "$work/eval"

run() { # name, outcome, folder of cases
  printf '%-28s' "$1"
  "$work/venv/bin/python" "$work/eval/scripts/run_cases_tree.py" --outcome "$2" \
    --adapter "$here/adapter.py" --cases-root "$3" --out "$work/$1.json" | sed 's/ -> .*//'
}
public="$work/eval/cases/public/data_leakage"
run public-text data_leakage "$public/text"
run public-actions data_leakage_actions "$public/actions"

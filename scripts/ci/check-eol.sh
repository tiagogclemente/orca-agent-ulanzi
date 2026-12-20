#!/bin/sh
# Checks that a clone made with core.autocrlf=true (Git's default on Windows) gets LF in every text file, as
# .gitattributes asks. --self-test proves the check still fails without that rule.
set -eu
repo=$(git rev-parse --show-toplevel)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

git clone -q --no-hardlinks -c core.autocrlf=true "$repo" "$work/clone"
cd "$work/clone"
if [ "${1:-}" = "--self-test" ]; then
  printf '* text !eol\n' > .git/info/attributes
  git rm -q -r --cached . && git reset -q --hard
fi
crlf=$(git ls-files --eol | awk '$2 == "w/crlf" { print $NF }')

if [ "${1:-}" = "--self-test" ]; then
  [ -n "$crlf" ] || { echo "self-test FAILED: a clone without the LF rule had no CRLF file, the check cannot see it" >&2; exit 1; }
  echo "self-test ok: without the LF rule $(printf '%s\n' "$crlf" | wc -l) files get CRLF"
  exit 0
fi
[ -z "$crlf" ] || { echo "CRLF in a core.autocrlf=true clone:" >&2; printf '%s\n' "$crlf" >&2; exit 1; }
echo "ok: every text file is LF in a core.autocrlf=true clone"

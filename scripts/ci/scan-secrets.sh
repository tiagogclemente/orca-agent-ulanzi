#!/bin/sh
# Scans the whole Git history for secrets with gitleaks, after a self-test: a scan that reports nothing may be clean
# or may be broken, so a made-up key is planted first and must be found. Known test fixtures are in .gitleaksignore
# (old commits) or marked gitleaks:allow on their line.
# GITLEAKS=/path/to/gitleaks uses that binary; otherwise the pinned release is downloaded and its checksum checked.
set -eu
VERSION=8.30.1
SHA256=551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb
repo=$(git rev-parse --show-toplevel)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

gitleaks=${GITLEAKS:-}
if [ -z "$gitleaks" ]; then
  url="https://github.com/gitleaks/gitleaks/releases/download/v$VERSION/gitleaks_${VERSION}_linux_x64.tar.gz"
  curl -fsSL -o "$work/gitleaks.tgz" "$url"
  echo "$SHA256  $work/gitleaks.tgz" | sha256sum -c -
  tar -xzf "$work/gitleaks.tgz" -C "$work" gitleaks
  gitleaks="$work/gitleaks"
fi

mkdir "$work/planted"
printf 'aws_access_key_id = AKIA%s\n' "$(tr -dc 'A-Z2-7' </dev/urandom | head -c 16)" > "$work/planted/keys.env"
if "$gitleaks" dir --no-banner --redact "$work/planted" >/dev/null 2>&1; then
  echo "self-test FAILED: gitleaks did not find the planted key" >&2
  exit 1
fi
echo "self-test ok: gitleaks finds a planted key"

"$gitleaks" git --no-banner --redact --gitleaks-ignore-path "$repo/.gitleaksignore" "$repo"

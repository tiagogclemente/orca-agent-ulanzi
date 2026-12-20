#!/usr/bin/env bash
# The version in orca-plugin.json is the release; its tag `vX.Y.Z` on `main` registers it.
#
#   release-tag.sh check   A pull request into main: fails when tag v<version> already exists, so a promotion
#                          that did not raise the version is caught before the merge.
#   release-tag.sh tag     A push to main: creates and pushes the annotated tag v<version> on HEAD. Passes when the
#                          tag is already on HEAD (a re-run); fails when it is on another commit.
#
# Needs a clone with the tags fetched (actions/checkout with fetch-depth: 0) and, for `tag`, push rights.
set -euo pipefail

mode="${1:-}"
version="$(jq -r '.version' orca-plugin.json)"
if ! [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "::error::orca-plugin.json has no X.Y.Z version (found: $version)."
  exit 1
fi
tag="v$version"
git fetch --quiet --tags origin

case "$mode" in
  check)
    if git rev-parse --quiet --verify "refs/tags/$tag" >/dev/null; then
      echo "::error::$tag is already released. Raise the version (both manifests, the packages, CHANGELOG) in a work branch into staging before promoting staging to main."
      exit 1
    fi
    echo "OK: this promotion releases $tag."
    ;;
  tag)
    head="$(git rev-parse HEAD)"
    if at="$(git rev-parse --quiet --verify "refs/tags/$tag^{commit}")"; then
      if [ "$at" = "$head" ]; then
        echo "OK: $tag is already on $head."
        exit 0
      fi
      echo "::error::$tag is on $at, not on main's $head: main changed without a new version."
      exit 1
    fi
    git -c user.name="github-actions[bot]" -c user.email="41898282+github-actions[bot]@users.noreply.github.com" \
      tag -a "$tag" -m "Agent Deck for Ulanzi $version" "$head"
    git push --quiet origin "refs/tags/$tag"
    echo "Released $tag on $head."
    ;;
  *)
    echo "usage: $0 check|tag" >&2
    exit 2
    ;;
esac

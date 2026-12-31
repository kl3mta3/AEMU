#!/usr/bin/env bash
set -euo pipefail

publish="${1:-false}"
version=$(node -p "require('./src-tauri/tauri.conf.json').version || ''")
if ! [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "::error::The version in src-tauri/tauri.conf.json has to be three numbers, such as 0.2.0. It is \"$version\"." >&2
  exit 1
fi

if [ "$publish" = "true" ]; then
  releases=$(gh release list --limit 1000 --json tagName,isDraft,isPrerelease --jq '.[] | "\(.tagName) \(.isDraft or .isPrerelease)"')
  names=$(printf '%s\n' "$releases" | cut -d' ' -f1; git tag --list 'v*')
  if grep -qxF "v$version" <<< "$names"; then
    again=false
    if [ "${GITHUB_RUN_ATTEMPT:-1}" -gt 1 ] && [ "$(git rev-list -n 1 "v$version" 2> /dev/null || true)" = "${GITHUB_SHA:-none}" ]; then
      again=true
    fi
    if [ "$again" = "true" ]; then
      echo "This run already made v$version, so running it again finishes that release." >&2
    else
      taken="$version"
      version="${version%.*}.$GITHUB_RUN_NUMBER"
      if grep -qxF "v$version" <<< "$names"; then
        echo "::error::v$taken and v$version both exist already. Raise the version in src-tauri/tauri.conf.json." >&2
        exit 1
      fi
      echo "::warning::v$taken already exists, so this release is $version instead. Raise the version in src-tauri/tauri.conf.json to choose the number yourself." >&2
    fi
  fi
  newest=$(printf '%s\n' "$releases" | sed -nE 's/^v([0-9]+\.[0-9]+\.[0-9]+) false$/\1/p' | sort -V | tail -n 1)
  if [ -n "$newest" ] && [ "$newest" != "$version" ] && [ "$(printf '%s\n%s\n' "$newest" "$version" | sort -V | tail -n 1)" = "$newest" ]; then
    echo "::warning::$version is lower than $newest, which is already published. Copies of AEMU on $newest will not be offered this release." >&2
  fi
fi

echo "$version"

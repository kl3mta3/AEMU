#!/usr/bin/env bash
set -euo pipefail
tag="$1"
version="$2"
shift 2
base="https://github.com/$GITHUB_REPOSITORY/releases/download/$tag"
for try in 1 2 3 4; do
  rm -rf manifest
  mkdir -p manifest
  gh release download "$tag" --pattern latest.json --dir manifest > /dev/null 2>&1 || true
  if node scripts/update-manifest.mjs --version "$version" --base "$base" --file manifest/latest.json --check "$@"; then
    echo "The release's update list has this build."
    exit 0
  fi
  node scripts/update-manifest.mjs --version "$version" --base "$base" --file manifest/latest.json "$@"
  gh release upload "$tag" manifest/latest.json --clobber
  sleep $((try * 5))
done
echo "::error::The release's update list could not be updated. Run this build again."
exit 1

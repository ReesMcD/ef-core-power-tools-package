#!/usr/bin/env bash
# Lists upstream EF Core Power Tools commits since the last sync recorded in UPSTREAM.md, marking the ones that
# change the engine (what efcpt-cli runs). With --fail, exits 1 when there are any of those.
# Usage: .github/scripts/upstream-status.sh [--fail]
set -euo pipefail

repo_root=$(git rev-parse --show-toplevel)
upstream_url=https://github.com/ErikEJ/EFCorePowerTools
engine_paths=(src/Core src/Nupkg src/GUI/RevEng.Shared samples/efcpt-config.schema.json)

last=$(sed -n 's/^Last synced upstream commit: `\([0-9a-f]*\)`.*/\1/p' "$repo_root/UPSTREAM.md")
if [ -z "$last" ]; then
  echo "UPSTREAM.md has no 'Last synced upstream commit' line" >&2
  exit 2
fi

git fetch --quiet "$upstream_url" master
head=$(git rev-parse FETCH_HEAD)

total=$(git rev-list --count --no-merges "$last..$head")
engine=$(git rev-list --count --no-merges "$last..$head" -- "${engine_paths[@]}")

{
  echo "## Upstream EF Core Power Tools since \`${last:0:7}\`"
  echo
  if [ "$total" -eq 0 ]; then
    echo "Up to date."
  else
    echo "$total new commits, $engine changing the engine (**engine**). The rest only touch the Visual Studio extension, docs or CI. See UPSTREAM.md for how to sync."
    echo
    echo "| Commit | Date | | Title |"
    echo "| --- | --- | --- | --- |"
    git log --no-merges --date=short --format='%H%x09%ad%x09%s' "$last..$head" | while IFS=$'\t' read -r sha date title; do
      if [ -n "$(git diff --name-only "$sha^" "$sha" -- "${engine_paths[@]}" 2>/dev/null | head -1)" ]; then mark="**engine**"; else mark=""; fi
      echo "| [\`${sha:0:7}\`]($upstream_url/commit/$sha) | $date | $mark | ${title//|/\\|} |"
    done
  fi
} | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"

if [ "${1:-}" = "--fail" ] && [ "$engine" -gt 0 ]; then
  echo "::warning::Upstream has $engine new engine commits since the last sync. See UPSTREAM.md."
  exit 1
fi

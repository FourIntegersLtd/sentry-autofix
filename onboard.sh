#!/usr/bin/env bash
# Usage: ./onboard.sh <product-checkout> <sentry-slug>=<app>[:autofix] ...
# Creates the labels, writes the caller workflow and a setup stub (never
# overwrites), and prints the relay route lines. See README.md for the rest.
set -euo pipefail
[ $# -ge 2 ] || { sed -n '2,4p' "$0"; exit 1; }
hub=$(cd "$(dirname "$0")" && pwd)
dir=$1; shift
repo=$(gh repo view "$dir" --json nameWithOwner -q .nameWithOwner 2>/dev/null \
  || (cd "$dir" && gh repo view --json nameWithOwner -q .nameWithOwner))

gh label create sentry-autofix --repo "$repo" --color B60205 --description "Hand this Sentry error to Claude Code" --force
gh label create needs-human --repo "$repo" --color FBCA04 --description "Claude could not fix it safely" --force

apps=()
echo; echo "Route lines for relay/wrangler.toml [vars.ROUTES]:"
for arg in "$@"; do
  slug=${arg%%=*}; rest=${arg#*=}; app=${rest%%:*}
  apps+=("$app")
  auto=""; [ "$rest" != "${rest%:autofix}" ] && auto=", autofix = true"
  echo "$slug = { repo = \"$repo\", app = \"$app\"$auto }"
done

checks=$(printf '%s\n' "${apps[@]}" | sort -u | jq -R . | jq -sc 'map({(.): "TODO: the command its CI runs"}) | add')
wf="$dir/.github/workflows/sentry-autofix.yml"
setup="$dir/.github/actions/autofix-setup/action.yml"
mkdir -p "$(dirname "$wf")" "$(dirname "$setup")"
[ -e "$wf" ] || sed -e "s|__CHECKS__|$checks|" -e 's|__TOOLS__||' "$hub/templates/sentry-autofix.yml" > "$wf"
[ -e "$setup" ] || cp "$hub/templates/autofix-setup.yml" "$setup"
echo; echo "Wrote (if absent): $wf and $setup. Fill in their TODOs, then follow README.md steps 1-6."

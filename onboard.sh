#!/usr/bin/env bash
# Usage: ./onboard.sh <owner/repo> <sentry-slug>=<app>[:autofix] ...
# Creates the labels in the product repo, writes products/<repo>/action.yml
# here (never overwrites), and prints the relay route lines, the workflow step
# and the stub for the product repo. See README.md for the rest.
set -euo pipefail
[ $# -ge 2 ] || { sed -n '2,5p' "$0"; exit 1; }
hub=$(cd "$(dirname "$0")" && pwd)
repo=$1; shift; name=${repo#*/}

gh label create sentry-autofix --repo "$repo" --color B60205 --description "Hand this Sentry error to Claude Code" --force
gh label create needs-human --repo "$repo" --color FBCA04 --description "Claude could not fix it safely" --force

apps=()
echo; echo "1. Under [vars.ROUTES] in relay/wrangler.toml:"
for arg in "$@"; do
  slug=${arg%%=*}; rest=${arg#*=}; app=${rest%%:*}
  apps+=("$app")
  auto=""; [ "$rest" != "${rest%:autofix}" ] && auto=", autofix = true"
  echo "$slug = { repo = \"$repo\", app = \"$app\"$auto }"
done

setup="$hub/products/$name/action.yml"
if [ -e "$setup" ]; then
  echo; echo "$repo is already set up: add any new app to CHECKS in $setup."
  exit 0
fi
{
  checks=$(printf '%s\n' "${apps[@]}" | sort -u | jq -R . | jq -sc 'map({(.): "TODO: the command its CI runs"}) | add')
  mkdir -p "$(dirname "$setup")"
  sed -e "s|__REPO__|$repo|g" -e "s|__CHECKS__|$checks|" "$hub/products/_template.yml" > "$setup"
}
cat <<STEP

2. Fill in the TODOs in $setup

3. In .github/workflows/autofix.yml, next to the other "Set up" steps:
      - name: Set up $name
        if: github.repository == '$repo'
        uses: FourIntegersLtd/sentry-autofix/products/$name@main
        with:
          app: \${{ steps.app.outputs.app }}

4. Copy $hub/templates/sentry-autofix.yml to the product repo's
   .github/workflows/sentry-autofix.yml, on its default branch.
STEP

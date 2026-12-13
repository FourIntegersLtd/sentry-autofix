# sentry-autofix

One hook for every FourIntegersLtd product: a new production error in Sentry
becomes a GitHub issue in that product's repo, Claude Code tries to fix it, and
the result comes back as a **draft pull request** (or a `needs-human` comment
with its analysis). Nothing merges or deploys on its own.

```
Sentry alert rule ─► "Claude autofix" integration ─► relay/ (Cloudflare Worker, ROUTES)
  ─► issue in the product repo (+ sentry-autofix label for backends)
  ─► the repo's sentry-autofix.yml ─► .github/workflows/autofix.yml here ─► draft PR / needs-human
```

| Part | Where | What it does |
|---|---|---|
| `relay/` | Cloudflare Worker `sentry-relay` | Checks Sentry's signature, keeps `production` errors, files one issue per Sentry issue in the routed repo with an `**App:**` line |
| `.github/workflows/autofix.yml` | Reusable workflow | Reads the app, runs the repo's setup action, runs Claude Code (Sonnet, 80 turns, an allow list of tools), prints why it stopped |
| `templates/` | Copied by `onboard.sh` | The product repo's caller workflow and setup action |

Runs use the owner's Claude subscription (`CLAUDE_CODE_OAUTH_TOKEN`); Actions
minutes are billed to the product repo (about 5–15 minutes a run). Only the app
named in the issue is installed and checked.

## Add a product

Run `./onboard.sh <path-to-product-checkout> <sentry-slug>=<app>[:autofix] ...`,
for example `./onboard.sh ~/Projects/eventtz eventtz-api=api:autofix eventtz-frontend=web`.
It creates the labels, writes the two files below into the product checkout and
prints the route lines. Then:

In the product repo
1. Fill in `.github/actions/autofix-setup/action.yml` (install each app as its CI does) and the `checks` map in `.github/workflows/sentry-autofix.yml`; commit both to the default branch (the Claude action refuses a workflow that differs from the default branch).
2. Set the secret: run `claude setup-token`, copy the token, then `pbpaste | tr -d ' \n\r' | gh secret set CLAUDE_CODE_OAUTH_TOKEN --repo <owner/repo>`.
3. Give the Claude GitHub App access to the repo (github.com/settings/installations → Claude → Repository access).

In this repo
4. Paste the printed lines under `[vars.ROUTES]` in `relay/wrangler.toml`, then `cd relay && npx wrangler deploy`. `autofix` only for backends: a frontend DSN is public, so a person reads those issues and adds the label.
5. Add the repo to the relay's fine-grained `GITHUB_TOKEN` (GitHub → Settings → Developer settings → the token → Repository access; Issues read/write).

In Sentry
6. On each project: an alert rule for a new issue, environment `production`, action "Claude autofix".

Prove it: `gh workflow run sentry-autofix.yml --repo <owner/repo> -f issue_number=<n>` on an issue holding a real error, and watch for the draft PR or `needs-human`.

## Visibility

A public repo can only call a reusable workflow from a public repo, so this repo
is public while any product repo is. When every product is private, make this
one private too and set Settings → Actions → General → Access → "Accessible
from repositories owned by FourIntegersLtd".

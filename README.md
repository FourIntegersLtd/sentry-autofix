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
| `.github/workflows/autofix.yml` | Reusable workflow | Reads the app, runs the repo's setup action, runs Claude Code (Opus, no turn limit, an allow list of tools; the job timeout still applies), prints why it stopped |
| `products/<repo>/action.yml` | Composite action, one per product | Installs the app named in the issue, starts its services, exports the test env, `CHECKS` (app → the command its CI runs) and `AUTOFIX_TOOLS` |
| `templates/sentry-autofix.yml` | The only file in a product repo | A stub that calls the shared workflow |

Runs use the owner's Claude subscription (`CLAUDE_CODE_OAUTH_TOKEN`); Actions
minutes are billed to the product repo (about 5–15 minutes a run). Only the app
named in the issue is installed and checked.

## Add a product

Run `./onboard.sh <owner/repo> <sentry-slug>=<app>[:autofix] ...`, for example
`./onboard.sh FourIntegersLtd/eventtz eventtz-api=api:autofix eventtz-frontend=web`.
It creates the labels, writes `products/<repo>/action.yml` and prints steps 1–4.

In this repo
1. Paste the printed route lines under `[vars.ROUTES]` in `relay/wrangler.toml`, then `cd relay && npx wrangler deploy`. `autofix` only for backends: a frontend DSN is public, so a person reads those issues and adds the label.
2. Fill in `products/<repo>/action.yml`: install each app as its CI does, and the `CHECKS` map.
3. Add the printed "Set up" step to `.github/workflows/autofix.yml`. Commit and push.

In the product repo
4. Copy `templates/sentry-autofix.yml` to `.github/workflows/sentry-autofix.yml` on the default branch (the Claude action refuses a workflow that differs from the default branch).
5. Set the secret: run `claude setup-token`, copy the token, then `pbpaste | tr -d ' \n\r' | gh secret set CLAUDE_CODE_OAUTH_TOKEN --repo <owner/repo>`.
6. Give the Claude GitHub App access to the repo (github.com/settings/installations → Claude → Repository access), and add the repo to the relay's fine-grained `GITHUB_TOKEN` (Issues read/write).

In Sentry
7. On each project: an alert rule for a new issue, environment `production`, action "Claude autofix".

Prove it: `gh workflow run sentry-autofix.yml --repo <owner/repo> -f issue_number=<n>` on an issue holding a real error, and watch for the draft PR or `needs-human`.

## Bug reports from a product

A product's backend can send its own bug reports (a staff "Report a bug" form)
the same way: `POST https://sentry-relay.sentry-relay.workers.dev/report/<name>`
with `Authorization: Bearer <token>` and JSON

```json
{"id": "<unique, [A-Za-z0-9_-]>", "title": "Bug report", "message": "...",
 "app": "api (optional)", "details": {"portal": "admin"}, "autofix": true,
 "kind": "feature (optional)"}
```

`"kind": "feature"` asks for something new: the issue header gets `**Kind:** feature`
and Claude follows the repo's build-feature skill and opens a `feat:` draft PR.
Anything else is a bug, fixed the fix-bug way.

The relay files one issue per `id`. It adds the `sentry-autofix` label only when
`autofix` is `true` and `[vars.REPORTS]` allows it: set `autofix` only for reports
your staff wrote, since anyone else's text is untrusted. Leave personal data
(emails) out of the payload; the issue holds everything sent.

To add one: a line under `[vars.REPORTS]` in `relay/wrangler.toml`, a token of
32+ characters added to the `REPORT_TOKENS` secret (JSON `{"<name>": "<token>"}`,
`npx wrangler secret put REPORT_TOKENS`), and the same URL and token in the
product's settings. eventtz does this from its contact service.

## Visibility

A public repo can only call a reusable workflow from a public repo, so this repo
is public while any product repo is. When every product is private, make this
one private too and set Settings → Actions → General → Access → "Accessible
from repositories owned by FourIntegersLtd".

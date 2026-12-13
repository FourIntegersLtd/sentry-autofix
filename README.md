# sentry-relay

A Cloudflare Worker that turns a Sentry alert into a GitHub issue, because
Sentry's free plan cannot create GitHub issues from alerts. It is the one hook
for every FourIntegersLtd product: `[vars.ROUTES]` in `wrangler.toml` maps each
Sentry project to the repo its errors are filed on. A route with `autofix`
labels the issue `sentry-autofix`, which starts that repo's
`.github/workflows/sentry-autofix.yml` (Claude Code opens a draft fix PR).
Frontend routes leave it off: their DSN is public, so a person reads the issue
and adds the label.

To add a product:

In this repo
1. A route in `wrangler.toml` under `[vars.ROUTES]`: the Sentry project slug, the repo, the app folder, and `autofix = true` for backends.
2. `npx wrangler deploy`.

In GitHub
3. Add the repo to the relay's fine-grained `GITHUB_TOKEN` (Issues read/write).
4. In the product repo: the labels `sentry-autofix` and `needs-human`, the `CLAUDE_CODE_OAUTH_TOKEN` secret, the Claude GitHub App, and its `sentry-autofix.yml`.

In Sentry
5. An alert rule on the project: a new issue, environment `production`, action "Claude autofix" (see Sentry side below).

```
Sentry alert rule ─► internal integration "Claude autofix" ─► this Worker ─► GitHub issue (+label) ─► workflow
```

## Deploy

```bash
cd infra/sentry-relay
npx wrangler login
npx wrangler deploy
npx wrangler secret put SENTRY_CLIENT_SECRET   # the integration's Client Secret
npx wrangler secret put GITHUB_TOKEN           # fine-grained PAT: the routed repos only, Issues read/write
```

## Sentry side

Settings → Custom Integrations → Create New Integration → Internal Integration:
- Webhook URL: the Worker's URL from `wrangler deploy`
- Alert Rule Action: on
- Permissions: Issue & Event: Read

Then each project's alert rule (a new issue, environment `production`) uses the
"Claude autofix" action.

## Test

```bash
node --experimental-strip-types --test infra/sentry-relay/src/index.test.ts
npx wrangler tail   # watch live requests
```

The PAT's resource owner must be the FourIntegersLtd organisation, and the
organisation must allow (or approve) fine-grained tokens. Otherwise GitHub
files the issue but silently drops the label, and no run starts; the Worker
logs "issue filed without labels" (see `npx wrangler tail`).

The PAT's owner must be listed in the workflow's sender check, because issues
the Worker creates are sent as that account.

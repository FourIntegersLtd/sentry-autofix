# sentry-relay

A Cloudflare Worker that turns a Sentry alert into a GitHub issue, because
Sentry's free plan cannot create GitHub issues from alerts. Issues from
`platform-api` and `assessment-workers` get the `sentry-autofix` label, which
starts `.github/workflows/sentry-autofix.yml` (Claude Code opens a draft fix PR).
`platform-web` issues are filed without it: its DSN is public, so a person
reads the issue and adds the label.

```
Sentry alert rule ─► internal integration "Claude autofix" ─► this Worker ─► GitHub issue (+label) ─► workflow
```

## Deploy

```bash
cd infra/sentry-relay
npx wrangler login
npx wrangler deploy
npx wrangler secret put SENTRY_CLIENT_SECRET   # the integration's Client Secret
npx wrangler secret put GITHUB_TOKEN           # fine-grained PAT: this repo only, Issues read/write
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

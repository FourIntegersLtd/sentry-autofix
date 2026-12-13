# sentry-relay

A Cloudflare Worker that turns a Sentry alert into a GitHub issue, because
Sentry's free plan cannot create GitHub issues from alerts. It is the one hook
for every FourIntegersLtd product: `[vars.ROUTES]` in `wrangler.toml` maps each
Sentry project to the repo its errors are filed on. A route with `autofix`
labels the issue `sentry-autofix`, which starts that repo's
`.github/workflows/sentry-autofix.yml` (Claude Code opens a draft fix PR).
Frontend routes leave it off: their DSN is public, so a person reads the issue
and adds the label.

To add a product, follow the checklist in the hub's README (`../README.md`).

```
Sentry alert rule ─► internal integration "Claude autofix" ─► this Worker ─► GitHub issue (+label) ─► workflow
```

## Deploy

```bash
cd relay
npx wrangler login
npx wrangler deploy
npx wrangler secret put SENTRY_CLIENT_SECRET   # the integration's Client Secret
npx wrangler secret put GITHUB_TOKEN           # fine-grained PAT: the routed repos only, Issues read/write
```

The PAT's resource owner must be the FourIntegersLtd organisation, and the
organisation must allow (or approve) fine-grained tokens. Otherwise GitHub
files the issue but silently drops the label, and no run starts; the Worker
logs "issue filed without labels" (see `npx wrangler tail`).

The PAT's owner must own the product repos: the shared workflow only starts
when the label's sender is the repository owner.

## Sentry side

Settings → Custom Integrations → Create New Integration → Internal Integration:
- Webhook URL: the Worker's URL from `wrangler deploy`
- Alert Rule Action: on
- Permissions: Issue & Event: Read

Then each project's alert rule (a new issue, environment `production`) uses the
"Claude autofix" action.

## Test

```bash
node --experimental-strip-types --test src/index.test.ts   # from relay/
npx wrangler tail   # watch live requests
```

# Free deployment

This app is built for the genuinely free Cloudflare tier: Workers (compute + static assets), D1
(SQLite) and R2 (object storage). No credit card is required for these free plans, and every feature in
the app works within them for small classrooms. Limits change, so verify the current plan pages before
relying on them.

Typical free allowances (verify on Cloudflare's pricing pages):

| Service | Free allowance | What it means here |
| --- | --- | --- |
| Workers | ~100,000 requests/day, short CPU per request | API calls and asset requests count; a class of 40 doing a 20-question test uses a few hundred requests |
| D1 | 5 GB storage, millions of rows read/day, 100k rows written/day | Comfortable for a school; bulk imports write sections in batches |
| R2 | 10 GB storage, 1M Class A / 10M Class B operations, free egress | 25 MB per file; 10 GB is roughly 400 full-size textbooks |

## Steps

```bash
# 1. Authenticate the Cloudflare CLI (browser login, no payment details)
npx wrangler login

# 2. Create the database and copy its id into wrangler.jsonc (d1_databases[0].database_id)
npx wrangler d1 create learnova

# 3. Create the private bucket used for materials
npx wrangler r2 bucket create learnova-files

# 4. Apply the schema to the remote database
npx wrangler d1 execute learnova --remote --file=migrations/0001_schema.sql

# 5. Secrets (never commit these)
npx wrangler secret put AI_KEY_SECRET          # 32+ random bytes; encrypts users' provider keys
#   Optional, only while you want the demo data seeding route:
#   npx wrangler secret put SEED_TOKEN
#   then add ALLOW_SEED = "true" to a [vars] block and REMOVE IT after seeding

# 6. Build the frontend and deploy Worker + assets
npm ci
npm run build
npx wrangler deploy
```

The Worker serves the SPA from `dist/` through the `ASSETS` binding and handles `/api/*` itself.

## Post-deploy checks

1. `GET https://<worker>/api/health` returns `{"ok":true}`.
2. Register the first account — it becomes the platform administrator.
3. Create a classroom, invite a second account, accept the invitation from the link.
4. Upload a small text file, share it, confirm the student can open it and a non-member cannot.
5. Create a Demo/Test assessment, publish it, submit it, then confirm in browser dev tools that the
   start response contains no `answer` field.
6. Set `AI_KEY_SECRET`, then save a provider key in Settings and run "Test connection" before using AI
   features.

## Demo seeding on a deployment

`POST /api/dev/seed` only works when `ALLOW_SEED=true` **and** the `x-seed-token` header matches
`SEED_TOKEN`. Both are off by default. If you seed a public deployment, remove `ALLOW_SEED` (or the
secret) immediately afterwards; the demo accounts share a published password.

## Freebuff Sites

Freebuff Sites hosts this app: the Worker bundle in `build/worker/worker.js`, static assets from `dist/`,
and site storage with bindings `DB` (D1) and `FILES` (R2), declared in `deploy-manifest.json`.

| Environment | URL | Status |
| --- | --- | --- |
| Production | <https://learnova-mqlxqa.freebuff.site> | published, last deploy 2026-12-02 |
| Preview | <https://learnova-mqlxqa-preview.freebuff.site> | published, last deploy 2026-12-02 |

Each environment has its own database, so accounts and demo data do not carry over between preview and
production, or from a local `.wrangler/state`. After a first deploy, register an account to claim the
administrator role; demo accounts require seeding that environment's database.

## AppDeploy

The original project (`learnova-j9i1rn`) cannot receive new deployments on this account. AppDeploy
reported `FREE_DEPLOYMENT_WINDOW_EXPIRED` with `deploy_app_allowed: false` and a free-window expiry of
`2026-11-18T16:43:20.801Z`. Upgrading the AppDeploy account (Lite/Plus) or publishing this continuation
to a free host are the two honest options; nothing was published anywhere in this session.

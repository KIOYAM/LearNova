# Environment

Local development reads `.dev.vars` (git-ignored). Deployed environments use `wrangler secret put` or
the host's secret store. Never commit real values, and never paste a provider key into chat.

| Name | Required | Purpose |
| --- | --- | --- |
| `AI_KEY_SECRET` | For AI features | 32+ random characters. Derives the AES-256-GCM key that encrypts each user's provider API keys. Without it, saving a provider key returns 503 and AI features stay disabled. Rotating it invalidates previously saved keys (users must re-enter them). |
| `ALLOW_SEED` | No | Set to the string `true` to enable `POST /api/dev/seed`. Off by default; remove after seeding. |
| `SEED_TOKEN` | With `ALLOW_SEED` | Shared token required in the `x-seed-token` header. |
| `APP_ORIGIN` | No | Reserved for absolute links in notifications/emails. Not required for the current flows. |

Bindings configured in `wrangler.jsonc`:

| Binding | Type | Notes |
| --- | --- | --- |
| `DB` | D1 database | Local state under `.wrangler/state`; remote id must be set before deploy |
| `FILES` | R2 bucket | Private; downloads are streamed through authenticated routes only |
| `ASSETS` | Static assets | Built frontend in `dist/` with SPA fallback |

Local `.dev.vars` created in this workspace (values are local-only and git-ignored):

```
AI_KEY_SECRET=<random>
ALLOW_SEED=true
SEED_TOKEN=<random>
```

Demo account password (only meaningful after seeding): `Learnova#2026`. Remove or rename demo accounts
before using a deployment with real students.

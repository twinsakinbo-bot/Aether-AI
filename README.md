# Aether

An AI gateway. One OpenAI-compatible endpoint in front of every model, with a
live catalogue, automatic model routing, and failover between providers.

Users sign up, get an API key, and point their own application at
`POST /api/v1/chat/completions`. The gateway resolves a published model id to a
provider, routes the request, falls over to another backend when the first one
fails, and meters the tokens against the account's plan.


## Open source and community

The original software source code that the maintainers have the right to license is available under the [Apache License 2.0](LICENSE). See [license scope](LICENSE-SCOPE.md) for excluded content, trademarks, third-party assets and retained rights. Existing notices and separately licensed components remain in force.

- [Contributing and local development](CONTRIBUTING.md)
- [Security reporting](SECURITY.md)
- [Community standards](CODE_OF_CONDUCT.md)
- [Maintenance priorities](ROADMAP.md)
- [Open an issue](https://github.com/twinsakinbo-bot/Aether-AI/issues) or propose a pull request.

The code license does not include access to the hosted service, credentials, paid features, or third-party services. Self-hosted instances use their own configuration and resources.

## The API

```
POST /api/v1/chat/completions   OpenAI's chat completions format
GET  /api/v1/models              The published catalogue
GET  /api/v1/providers           The backends that are live
```

Authentication is a bearer token. Keys look like `aether_live_<secret>` and are
created in the dashboard. Only a SHA-256 digest is stored, so a database leak
cannot be replayed against the gateway.

```bash
curl https://obasi-ai.vercel.app/api/v1/chat/completions \
  -H "Authorization: Bearer aether_live_..." \
  -H "Content-Type: application/json" \
  -d '{"model":"auto","messages":[{"role":"user","content":"Hello"}]}'
```

The full reference lives at `/docs`.

## How it works

**The catalogue is live.** Each provider's model list is fetched at runtime,
not written by hand. The two providers that are read do not agree on field
names, so both shapes are read. Every listing is collapsed onto a canonical
signature, so a model two backends serve appears once. In practice that turns
950 raw listings into about 745 published models.

**The ids are ours.** Every model is published under an id we own
(`aether-llama-3-3-70b`), decoupled from the upstream provider's id. A model
can move to a different backend without breaking anyone's code.

**Routing picks a model.** `model: "auto"` selects one from what the request
contains: a vision model for images, the reasoning tier for a reasoning budget,
balanced otherwise. A free plan only ever sees free models.

**Failover happens inside one request.** The requested model on its own
provider, then the same model on a different provider, then another model of the
same tier. Only 429 and 5xx trigger it. A 400 or a 401 comes straight back,
because retrying a rejected request cannot succeed and would burn the
caller's quota.

**Providers are configuration, not code.** They live in the `Provider` table, so
one can be added, reprioritised, or disabled from the admin dashboard without a
redeploy. The environment seeds the table on first boot.

## Plans

| Plan | Tokens / month | Models | Price |
| --- | --- | --- | --- |
| Free | 1,000,000 | Free models only | $0 |
| Starter | 2,500,000 | Every model | $2/mo |
| Pro | 5,000,000 | Every model | $5/mo |
| Business | 25,000,000 | Every model | $15/mo |
| Enterprise | 100,000,000 | Every model | $49/mo |

Tokens are the only limit. The number of calls is shown in your usage as a
count, but no plan caps it, so a caller who sends many small requests is not
charged more than one who sends a few large ones.

The plan catalogue in `src/lib/billing/plans.ts` is the single source of truth.
The pricing page, the landing page, the metering, and the seeded database
rows all read from it, so the price on the site is always the price that is
enforced.

The ceiling is checked before the request reaches a provider, so a request that
would exceed it is refused with a 402 and the remaining balance.

## Stack

| Layer | Choice | Why |
| --- | --- | --- |
| Framework | Next.js 15 (App Router) | SSR and API routes in one deploy target |
| Language | TypeScript (strict) | `tsc --noEmit` is clean |
| Database | **Postgres on Supabase** | Managed, pooled, scales past a single instance |
| Query layer | Prisma | Typed client over that Postgres, not a separate database |
| Auth | Supabase Auth (`supabase-js`) | Sessions, OAuth, email and password |
| Providers | Vercel AI Gateway, OpenRouter, Groq, Cerebras | Configurable, with failover |

Supabase does two jobs here: it **hosts the Postgres database** and it provides
**Auth**. Prisma is only the query builder on top of that same Postgres
(`DATABASE_URL` points at the Supabase pooler), so the two are not alternatives.

## Layout

```
src/lib/gateway/      providers, catalogue, routing, keys, metering, auth
src/lib/ai/           the provider client, the OpenAI-shaped base provider
src/lib/billing/      the plan catalogue, the source of truth for pricing
src/app/api/v1/       the public gateway
src/app/api/admin/    provider and catalogue management
src/app/models/       the catalogue and model detail pages
src/app/playground/   sending a prompt by hand
src/app/dashboard/    API keys, quota, usage, request log
src/app/admin/        the operator's control panel
```

The chat application that this replaced is gone: its routes, its components,
and its tool implementations. `node scripts/reachability.mjs` lists any source
file that nothing points at, which is how the dead code was found.

## Local setup

```bash
npm install
cp .env.example .env          # fill in DATABASE_URL and the provider keys
npx prisma generate
npx prisma db push            # creates the tables
npm run db:seed               # the provider registry and the plan rows
npm run catalog:sync          # pull the live catalogue
npm run dev
```

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Dev server |
| `npm run build` | `prisma generate` and the production build |
| `npm start` | Serve the production build |
| `npm test` | Vitest suite |
| `npx tsc --noEmit` | Typecheck |
| `npm run db:push` | Sync the schema to the database |
| `npm run db:deploy` | Apply the migrations |
| `npm run db:seed` | Seed the provider registry and the plans |
| `npm run catalog:sync` | Rebuild the catalogue from the live provider lists |
| `node scripts/reachability.mjs` | List source files nothing points at |

## Environment

See `.env.example` for the full list. The ones that matter most:

| Variable | Required | Notes |
| --- | --- | --- |
| `DATABASE_URL` | yes | Use the Supabase **pooler** URL (port `6543`) in production |
| `AUTH_SECRET` | yes (prod) | ≥32 chars, e.g. `openssl rand -hex 32`. Boots fail fast without it |
| `NEXT_PUBLIC_SUPABASE_URL` | yes | |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | |
| `AI_GATEWAY_API_KEY` / `OPENROUTER_API_KEY` / `GROQ_API_KEY` / `CEREBRAS_API_KEY` | one of | At least one provider is required |
| `ADMIN_EMAILS` | no | Comma-separated. Unlocks the `/admin` dashboard |
| `TRUST_PROXY` | prod | `true` on Vercel, so rate limiting keys on the real client IP |
| `NEXT_PUBLIC_SITE_URL` | prod | The public URL, used in the docs and the code samples |
| `STRIPE_*` | no | Omit to stay in demo billing mode |

## Before production

- [ ] Apply migrations: `npx prisma migrate deploy`
- [ ] Use the Supabase **connection pooler** (port 6543) for `DATABASE_URL`.
      The direct port exhausts connections under serverless traffic.
- [ ] Seed and sync: `npm run db:seed` then `npm run catalog:sync`
- [ ] Set `AUTH_SECRET` to a real random value
- [ ] Set `TRUST_PROXY=true` when deploying behind Vercel
- [ ] Set `ADMIN_EMAILS` for whoever operates the instance
- [ ] Point `NEXT_PUBLIC_SITE_URL` at the real domain (sitemap, robots, code samples)

`DEPLOY.md` has the full checklist.

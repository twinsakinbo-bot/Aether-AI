# Deploying Aether to Vercel

Aether is an AI gateway. Users sign up, get an API key, and point their own
application at `POST /api/v1/chat/completions`. The gateway resolves a
published model id to a provider, routes the request, fails over to another
backend when the first one fails, and meters the tokens.

## 1. Database (required)

SQLite does not work on Vercel (read-only, ephemeral filesystem). The app uses
**Postgres hosted on Supabase**, with Prisma as the query layer over it — the two
are not alternatives, `DATABASE_URL` points straight at the Supabase pooler.

Supabase does two jobs here: it hosts the database *and* provides Auth
(`supabase-js`). Prisma only generates the typed client for that same Postgres.

1. Create a Supabase project and copy the **connection pooler** string from
   Project Settings -> Database -> Connection pooling (port **6543**):
   `postgresql://postgres.[ref]:[password]@aws-0-[region].pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=1`

   **Use the pooler, not the direct port.** The direct port (5432) does not
   survive Vercel's serverless connection pool and will exhaust connections under
   real traffic.

2. Apply the migrations:
   ```bash
   DATABASE_URL="<pooler-url>" npx prisma migrate deploy
   ```

   `migrate deploy` is the correct command for production. Do **not** use
   `prisma db push` — it bypasses the migrations directory, so the `ownerId`
   backfill in `20250101_ownership_owner_id` would be skipped and every
   conversation written before the change would become invisible to its owner.

   **Use the session-mode URL for migrations, not the transaction pooler.**
   Prisma's migration engine uses prepared statements, and PgBouncer in
   transaction mode does not support them. With the 6543 pooler the command
   fails with `prepared statement "s1" already exists`. Point `DATABASE_URL`
   at port 5432 for the migration, and keep 6543 for the runtime.

   The migrations are:

   | Migration | What it does |
   | --- | --- |
   | `0_init` | The base schema. |
   | `20250101_ownership_owner_id` | The universal owner key, its backfill, and the hot-path indexes. |
   | `20251021_gateway_schema` | The gateway tables: `Provider`, `GatewayModel`, `ApiKey`, `GatewayRequest`, `Plan`, the `User.role` column, and the `ProviderEvent.providerId` link. Every statement is idempotent, so it is safe to apply to a database where the tables already exist. |
   | `20251022_plan_tokens_only` | Drops the request allowance from `Plan`. A plan caps tokens and nothing else. |

3. Seed the provider registry and the plans:
   ```bash
   npm run db:seed
   ```
   This reads the provider keys from the environment and inserts a `Provider`
   row for each one that has a key, plus the three plan rows. A provider with no
   key is skipped rather than inserted as a dead entry. After this the admin
   dashboard is the source of truth, and the environment is only a seed.

4. Build the model catalogue:
   ```bash
   npm run catalog:sync
   ```
   This pulls each provider's live model list, collapses the duplicates onto a
   canonical signature, and publishes one row per model under an id we own.
   Without it the catalogue is empty, although the app will build it on the
   first request if it has not been run.

## 2. Environment variables (Vercel -> Settings -> Environment Variables)

Add these for Production, Preview and Development:

| Name | Value | Required |
| --- | --- | --- |
| `DATABASE_URL` | Supabase pooled Postgres URL (see above) | yes |
| `AUTH_SECRET` | `openssl rand -hex 32` — at least 32 chars | yes (prod) |
| `AI_GATEWAY_API_KEY` | your Vercel AI Gateway key | one provider |
| `OPENROUTER_API_KEY` | your OpenRouter key | one provider |
| `GROQ_API_KEY` | your Groq key | one provider |
| `CEREBRAS_API_KEY` | your Cerebras key | one provider |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL | yes |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon key | yes |

The app throws at boot in production if `AUTH_SECRET` is missing or shorter than
32 characters, rather than silently falling back to an insecure default.

| Name | Value | Purpose |
| --- | --- | --- |
| `TRUST_PROXY` | `true` | Required on Vercel. Rate limiting keys on the real client IP only when this is set; without it every request appears to come from the proxy and the limiter cannot distinguish users. |
| `ADMIN_EMAILS` | `you@example.com` | Comma-separated. Anyone on this list can reach `/admin` even before the `ADMIN` role is set on their user row. |
| `NEXT_PUBLIC_SITE_URL` | `https://yourdomain.com` | Used in the docs, the code samples, the sitemap, and robots.txt. |
| `AUTH_SECRET` | see above | HMAC secret for the signed guest cookie. |

Optional billing vars (omit to stay in demo mode):

| Name | Value |
| --- | --- |
| `STRIPE_SECRET_KEY` | Stripe secret key |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret |
| `STRIPE_PRICE_PRO` | Stripe price id for Pro |
| `STRIPE_PRICE_TEAM` | Stripe price id for Team |
| `NEXT_PUBLIC_STRIPE_ENABLED` | `true` to enable live billing |

Optional overrides: `GATEWAY_MODEL`, `GROQ_MODEL`, `CEREBRAS_MODEL`,
`OPENROUTER_MODEL`.

## 3. Build

`vercel.json` sets `buildCommand` to `prisma generate && next build`. The
`postinstall` script also runs `prisma generate` so the client is always present.

## 4. Post-deploy checklist

- [ ] `prisma migrate deploy` has been run against the production database
- [ ] `npm run db:seed` has been run, so the provider table is populated
- [ ] `npm run catalog:sync` has been run, so the model catalogue is populated
- [ ] `AUTH_SECRET` is a real random value (not the dev fallback)
- [ ] `TRUST_PROXY=true` — otherwise rate limiting is effectively global
- [ ] `ADMIN_EMAILS` is set for whoever needs the admin dashboard
- [ ] `GET /api/v1/models` returns the published catalogue
- [ ] `GET /api/v1/providers` lists the live backends
- [ ] `POST /api/v1/chat/completions` without a key returns 401, not a model answer
- [ ] A key created in the dashboard works against `/api/v1/chat/completions`
- [ ] The free plan reaches the free models, and a metered model returns 402

## 5. Local development

Set a local Postgres `DATABASE_URL` in `.env` (Supabase works too), then:

```bash
npx prisma db push   # fine locally: no existing data to protect
npm run db:seed
npm run catalog:sync
npm run dev
```

Note: the previous SQLite `file:./dev.db` URL no longer works now that the
Prisma provider is `postgresql`.

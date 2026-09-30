# Deploying Aether to Vercel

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

2. Apply the schema and migrations:
   ```bash
   DATABASE_URL="<pooler-url>" npx prisma migrate deploy
   ```

   `migrate deploy` is the correct command for production. Do **not** use
   `prisma db push` — it bypasses the migrations directory, so the `ownerId`
   backfill in `20250101_ownership_owner_id` would be skipped and every
   conversation written before the change would become invisible to its owner.

## 2. Environment variables (Vercel -> Settings -> Environment Variables)

Add these for Production, Preview and Development:

| Name | Value | Required |
| --- | --- | --- |
| `DATABASE_URL` | Supabase pooled Postgres URL (see above) | yes |
| `AUTH_SECRET` | `openssl rand -hex 32` — at least 32 chars | yes (prod) |
| `GROQ_API_KEY` | your Groq key | one provider |
| `CEREBRAS_API_KEY` | your Cerebras key | one provider |
| `OPENROUTER_API_KEY` | your OpenRouter key | one provider |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL | yes |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon key | yes |

The app throws at boot in production if `AUTH_SECRET` is missing or shorter than
32 characters, rather than silently falling back to an insecure default.

| Name | Value | Purpose |
| --- | --- | --- |
| `TRUST_PROXY` | `true` | Required on Vercel. Rate limiting keys on the real client IP only when this is set; without it every request appears to come from the proxy and the limiter cannot distinguish users. |
| `ADMIN_EMAILS` | `you@example.com` | Comma-separated. Unlocks full provider telemetry in `/api/diagnostics`; everyone else gets aggregate metrics only. |
| `NEXT_PUBLIC_SITE_URL` | `https://yourdomain.com` | Used for sitemap.xml and robots.txt. |
| `AUTH_SECRET` | see above | HMAC secret for the signed guest cookie. |

Optional billing vars (omit to stay in demo mode):

| Name | Value |
| --- | --- |
| `STRIPE_SECRET_KEY` | Stripe secret key |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret |
| `STRIPE_PRICE_PRO` | Stripe price id for Pro |
| `STRIPE_PRICE_TEAM` | Stripe price id for Team |
| `NEXT_PUBLIC_STRIPE_ENABLED` | `true` to enable live billing |

Optional overrides: `GROQ_MODEL`, `CEREBRAS_MODEL`, `OPENROUTER_MODEL`,
`AETHER_SYSTEM_PROMPT`.

## 3. Build

`vercel.json` sets `buildCommand` to `prisma generate && next build`. The
`postinstall` script also runs `prisma generate` so the client is always present.

## 4. Post-deploy checklist

- [ ] `prisma migrate deploy` has been run against the production database
- [ ] `AUTH_SECRET` is a real random value (not the dev fallback)
- [ ] `TRUST_PROXY=true` — otherwise rate limiting is effectively global
- [ ] `ADMIN_EMAILS` is set for whoever needs provider telemetry
- [ ] A guest can send a message, refresh, and still see their conversation
- [ ] A second user cannot see the first user's conversations by id
- [ ] `curl https://yourdomain.com/api/diagnostics` returns 401, not provider data

## 5. Local development

Set a local Postgres `DATABASE_URL` in `.env` (Supabase works too), then:

```bash
npx prisma db push   # fine locally: no existing data to protect
npm run dev
```

Note: the previous SQLite `file:./dev.db` URL no longer works now that the
Prisma provider is `postgresql`.

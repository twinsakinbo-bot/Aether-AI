# Deploying Aether to Vercel

## 1. Database (required)

SQLite does not work on Vercel (read-only, ephemeral filesystem). Use Postgres.

1. Create a Supabase project and copy the **connection pooler** string from
   Project Settings -> Database -> Connection pooling (port 6543):
   `postgresql://postgres.[ref]:[password]@aws-0-[region].pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=1`
2. Push the schema to that database from your machine:
   `DATABASE_URL="<pooler-url>" npx prisma db push`
   (or use `npm run db:deploy` with DATABASE_URL exported)

## 2. Environment variables (Vercel -> Settings -> Environment Variables)

Add these for Production, Preview and Development:

| Name | Value |
| --- | --- |
| `DATABASE_URL` | Supabase pooled Postgres URL (see above) |
| `GROQ_API_KEY` | your Groq key |
| `CEREBRAS_API_KEY` | your Cerebras key |
| `OPENROUTER_API_KEY` | your OpenRouter key |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon key |

Optional billing vars (omit to stay in demo mode):

| Name | Value |
| --- | --- |
| `STRIPE_SECRET_KEY` | Stripe secret key |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret |
| `STRIPE_PRICE_PRO` | Stripe price id for Pro |
| `STRIPE_PRICE_TEAM` | Stripe price id for Team |
| `NEXT_PUBLIC_STRIPE_ENABLED` | `true` to enable live billing |

Optional overrides: `GROQ_MODEL`, `CEREBRAS_MODEL`, `OPENROUTER_MODEL`, `AETHER_SYSTEM_PROMPT`.

## 3. Build

`vercel.json` sets `buildCommand` to `prisma generate && next build`. The
`postinstall` script also runs `prisma generate` so the client is always present.

## 4. Local development

Set a local Postgres `DATABASE_URL` in `.env` (Supabase works too), then:

```
npx prisma db push
npm run dev
```

Note: the previous SQLite `file:./dev.db` URL no longer works now that the
Prisma provider is `postgresql`.
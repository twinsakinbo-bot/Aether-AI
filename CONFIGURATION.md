# Configuration Guide

## Custom Domain Setup

When you buy a custom domain for your Aether gateway, you need to update the site URL in one place:

### 1. Update Environment Variable

In your `.env` file (or your deployment platform's environment settings), update:

```bash
NEXT_PUBLIC_SITE_URL=https://your-custom-domain.com
```

That's it! The site URL is now centralized in `src/lib/config/site.ts` and automatically used throughout:

- API documentation examples
- Code samples in the dashboard
- Sitemap and robots.txt
- OpenGraph metadata
- All user-facing URLs

### 2. Deploy

After updating the environment variable, redeploy your application:

```bash
npm run build
# Deploy to your platform (Vercel, etc.)
```

## Provider Configuration

### Why Providers Show "Cannot Be Reached"

When you add a new provider and see "cannot be reached" after syncing the catalog, it means:

1. **Invalid API URL**: The provider's API endpoint URL is incorrect or incomplete
2. **Invalid API Key**: The API key is missing, expired, or has insufficient permissions
3. **Network/Firewall Issues**: The provider's API is blocked or timing out
4. **Provider-Specific Issues**: The provider requires special headers or configuration

### Debugging Provider Issues

The catalog sync now logs detailed error information. Check your server logs for messages like:

```
[Gateway] Provider groq returned 401 for https://api.groq.com/openai/v1/models
[Gateway] Failed to fetch models from cerebras: fetch failed
[Gateway] Provider openrouter response has no model list
```

### Common Provider URL Formats

Here are the correct base URLs for common providers:

```bash
# OpenRouter
https://openrouter.ai/api/v1

# Groq
https://api.groq.com/openai/v1

# Cerebras
https://api.cerebras.ai/v1

# Vercel AI Gateway
https://ai-gateway.vercel.sh/v1

# Cloudflare Workers AI
https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/run
```

**Important**: Use the **base URL** (ending with `/v1`), not the full chat completions endpoint. The gateway automatically constructs the full endpoint.

### Testing Provider Connectivity

You can test if a provider is reachable manually:

```bash
# Test if the models endpoint works
curl https://api.groq.com/openai/v1/models \
  -H "Authorization: Bearer YOUR_API_KEY"
```

If this fails, the provider will show as unreachable in the admin dashboard.

### Provider Priority

When multiple providers serve the same model, the one with the **lowest priority number** is used first. If you add a new provider and it shows "0 of 100 served", it means:

1. Other providers with lower priority numbers already serve those models
2. Give your new provider a **lower priority number** (e.g., 0 or 1) to make it serve models

Example:
- OpenRouter (priority: 0) serves Llama 3.3 70B
- Groq (priority: 1) also serves Llama 3.3 70B
- **Result**: OpenRouter serves it, Groq is fallback

## Catalog Sync Improvements

The catalog sync now:

1. **Increases timeout** from 8s to 12s for slow providers
2. **Logs detailed errors** so you can diagnose issues
3. **Shows clear status** in the admin UI: "could not be reached" vs "0 of X served"

## Environment Variables Reference

### Required
- `NEXT_PUBLIC_SITE_URL` - Your public domain (e.g., `https://yourdomain.com`)
- `DATABASE_URL` - PostgreSQL connection string
- `NEXT_PUBLIC_SUPABASE_URL` - Supabase project URL
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` - Supabase anonymous key
- `AUTH_SECRET` - Secret for signing cookies (min 32 chars)

### Provider Keys (at least one required)
- `AI_GATEWAY_API_KEY` - Vercel AI Gateway
- `OPENROUTER_API_KEY` - OpenRouter
- `GROQ_API_KEY` - Groq
- `CEREBRAS_API_KEY` - Cerebras Cloud
- `CLOUDFLARE_API_KEY` - Cloudflare Workers AI

### Optional
- `TAVILY_API_KEY` - Web search (falls back to DuckDuckGo)
- `STRIPE_SECRET_KEY` - Stripe billing
- `ADMIN_EMAILS` - Comma-separated admin emails

## Vercel Deployment

When deploying to Vercel:

1. Set `NEXT_PUBLIC_SITE_URL` in project settings:
   ```
   Settings → Environment Variables → Add
   NEXT_PUBLIC_SITE_URL = https://your-domain.com
   ```

2. After adding a custom domain in Vercel, update this variable to match

3. Redeploy the application

## Troubleshooting

### "Could not be reached" after adding provider

1. Check server logs for the specific error
2. Verify the API key is correct and has permissions
3. Test the provider's `/v1/models` endpoint manually
4. Ensure you used the base URL, not the full chat endpoint
5. Check if your server can reach the provider's API (firewall/proxy issues)

### New domain not reflected in docs

1. Ensure `NEXT_PUBLIC_SITE_URL` is set in environment
2. Redeploy the application (environment changes require rebuild)
3. Clear browser cache or test in incognito mode

### Models not showing in catalog

1. Run "Sync live models" in the admin dashboard
2. Check provider status in the sync report
3. Verify at least one provider has a valid API key
4. Check that providers are enabled in the admin UI

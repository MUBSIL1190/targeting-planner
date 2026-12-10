# Targeting Planner: deploy guide

## Files
- public/index.html: the page people use
- api/plan.js: server function that calls Claude (your API key lives only here)

## Deploy on Vercel (free plan is enough to start)
1. Get an API key: console.anthropic.com, then API Keys. In Billing, set a monthly spend limit first.
2. Put this folder on GitHub (or install the Vercel CLI and run `vercel`).
3. On vercel.com choose Add New, Project, and import the repo. No build settings needed.
4. Before deploying, open Settings, Environment Variables and add ANTHROPIC_API_KEY. Optionally add HOURLY_LIMIT (default 10 plans per IP per hour).
5. Deploy. You get a yourproject.vercel.app link that works for anyone.
6. Custom domain: Settings, Domains, add your domain and follow the DNS steps. HTTPS is automatic.

## Before you promote it
- The hourly limit in api/plan.js is in memory, so it resets and is not shared between servers. For a real launch use Upstash Redis or Vercel KV.
- Add login (Supabase Auth or Clerk) and per-user plan limits so costs stay under control.
- Add a privacy policy and terms page. Say plans are AI-generated suggestions.
- Check the Anthropic usage policy for your use case.

## Later: live audience sizes
Plans use Claude's general knowledge. For real audience sizes, connect the Meta Marketing API (reach estimate) or Google Ads API (Keyword Planner) in a new serverless function and show the numbers next to each interest.

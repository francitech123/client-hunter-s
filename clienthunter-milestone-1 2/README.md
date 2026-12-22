# ClientHunter

AI-assisted client acquisition for web developers and agencies: discover businesses, research their websites, score leads, find public contact routes, draft personalised outreach and track results. Built to respect opt-outs, suppression lists and channel rules (no spam).

## Stack
- **Frontend** (`client/`): React, TypeScript, Tailwind CSS v4, Vite
- **Backend** (`server/`): Node.js, Express 5, TypeScript, Zod, Pino
- **Database and auth**: Supabase (Postgres, Auth, Row Level Security)
- **Shared** (`shared/`): Zod schemas and types used by both sides

```
client/   React app (pages, features, components, services)
server/   Express API (routes, middleware, config, agents/*)
shared/   Shared enums, schemas and types
supabase/ SQL migrations
```

## Milestone status
- [x] **M1**: monorepo, auth, database schema with RLS, API + client wired to the database
- [ ] M2: business and lead management, CSV import/export
- [ ] M3: discovery, website research, scoring
- [ ] M4: AI message generation, campaigns, permission-aware outreach
- [ ] M5: scheduling, reply tracking, analytics, security checks
- [ ] M6: production prep and docs

## Setup

GitHub stores the code but does not install packages. After you clone the repo (or open it in a Codespace), run once:

```bash
npm install
```

1. **Create a free Supabase project** at supabase.com.
2. **Run the migration**: Supabase dashboard, SQL Editor, paste `supabase/migrations/0001_init.sql`, Run.
3. **Auth settings**: Authentication, Providers, Email. For quick local testing you can turn off "Confirm email".
4. **Create env files** (never commit them):
   - `cp server/.env.example server/.env` and fill in `SUPABASE_URL` and `SUPABASE_ANON_KEY`
   - `cp client/.env.example client/.env` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`
   - Keys are in Supabase, Project Settings, API. Use the **anon** key only. The service-role key is not used yet and must never go in the client.

## Run

```bash
npm run dev        # API on :4000, app on :5173
npm test           # server tests
npm run typecheck  # type-check shared, server and client
npm run build      # production build
```

Open http://localhost:5173, create an account and sign in. The dashboard shows live counts from your database (all zero until you add data).

## Security notes
- Every table has Row Level Security: rows are only visible to the user who owns them.
- The API acts as the signed-in user (it forwards their token to Supabase), so RLS applies to every query.
- Foreign keys include `user_id`, so one user's records cannot reference another user's.
- `activity_logs` is append-only for users (insert and select only).
- Secrets live in `.env` files, which are git-ignored.

## Deploy on Render (code in GitHub, secrets on Render)

1. Push this repo to GitHub. Do not commit `.env` files (they are git-ignored).
2. In Render: **New, Blueprint**, pick your repo. Render reads `render.yaml` and creates one web service.
3. When asked, enter the four secrets: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (use the same URL and anon key for each pair).
4. After the first deploy, open your `https://<name>.onrender.com` address. The service serves both the UI and the API.
5. In Supabase, Authentication, URL Configuration: set **Site URL** to your Render address and add it to **Redirect URLs**, so email confirmation links work.

Notes:
- `VITE_*` values are baked into the frontend at build time. If you change them on Render, trigger a new deploy.
- Render's free plan sleeps after about 15 minutes without traffic, so the first visit after a pause takes up to a minute.

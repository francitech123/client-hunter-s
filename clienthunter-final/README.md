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
- [x] **M2**: business and lead management, CSV import/export, audit log on the dashboard
- [x] **M3**: discovery (OpenStreetMap), website research, transparent lead scoring
- [x] **M4**: message drafting, campaigns, permission-aware outreach
- [x] **M5**: scheduling, follow-ups, reply and delivery tracking, analytics, tests and security checks
- [x] **M6**: production hardening, CI, deployment and operations docs, QA checklist

## What you can do now
- **Businesses**: add, edit, delete, search, filter, sort, paginate. Duplicates are blocked (by website domain, else name + city + country).
- **Import / export CSV**: preview before importing; invalid rows are reported, not silently dropped. Exports neutralise spreadsheet formulas.
- **Discover**: pick an industry and city, preview public OpenStreetMap listings, save the ones you want. OSM coverage varies by country, and a missing website there means "not listed", never "has no website".
- **Website research**: fetches the homepage (with SSRF protection) and runs real checks: HTTPS, viewport tag, title/description, headings, navigation, calls to action, image alt text, outdated markup, copyright year, response time, and up to 10 internal links. Every check that ran (or was skipped) is listed on the report. JavaScript is not executed.
- **Lead scoring**: 100 points = need (35) + relevance (20) + contact availability (25) + research confidence (20). Every lead shows why it scored what it did.

## Outreach and compliance (Milestone 4)
- **Drafts only**: messages are written from your real research findings. The built-in rule-based writer is free and only states facts found in the report; an optional AI provider (any OpenAI-compatible endpoint, such as local Ollama or a free tier) falls back to it on any failure. A human always reviews and clicks send.
- **One compliance gate** (`server/src/services/compliance.ts`) decides whether anything may go out. It blocks on: emergency stop, suppression list (email, phone or whole domain), no recorded legal basis, WhatsApp without recorded opt-in consent, invalid or bounced contacts, campaign not active, campaign daily limit, account-wide cap, contacted in the last 30 days, and (for automatic email) outside the recipient's local sending hours or unknown recipient timezone.
- **Opt-out**: every automatic email carries your postal address and a one-click unsubscribe link. Clicking it adds the recipient to your suppression list and cancels anything still waiting for them.
- **Channels**: email can be sent automatically if you configure a provider. WhatsApp and LinkedIn are manual (open the chat, send it yourself, click "I sent it myself"). Publicly listed numbers are never treated as WhatsApp permission.
- **Audit log**: every draft, edit, send, opt-out and setting change is recorded.
- **Database**: run the files in `supabase/migrations/` in order: 0001, 0002, 0003.
- **Optional env vars** are listed at the bottom of `server/.env.example` (email provider, AI provider, daily cap). On Render, add them under Environment and redeploy.

## Documentation
- `docs/DEPLOYMENT.md` deploy to Render, environment variables, free-plan scheduler tip
- `docs/SECURITY.md` what protects your data, known limits, compliance responsibilities
- `docs/ARCHITECTURE.md` modules and message lifecycle
- `docs/OPERATIONS.md` logs, backups, emergency procedures
- `docs/QA-CHECKLIST.md` manual end-to-end checks
- `.github/workflows/ci.yml` typecheck, tests (including security checks), build and audit on every push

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

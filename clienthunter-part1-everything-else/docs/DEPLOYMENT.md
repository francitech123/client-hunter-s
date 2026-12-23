# Deploying ClientHunter (GitHub + Supabase + Render)

One Render web service serves both the API and the built React app. Secrets live on Render, never in GitHub.

## 0. Getting the code into GitHub
GitHub's web uploader accepts **at most 100 files per commit**, and this project has more than that, so upload it in batches (or use GitHub Desktop or `git push`, which have no limit). The build runs `scripts/verify.mjs` first and lists any file that did not arrive. Dotfiles such as `.gitignore` are optional for the build.

## 1. Supabase (once)
1. Create a free project at supabase.com.
2. SQL Editor: run, in order, `supabase/migrations/0001_init.sql`, `0002_outreach.sql`, `0003_scheduling.sql`. Check **Table Editor** lists the tables.
3. Authentication, URL Configuration: set **Site URL** to your Render address and add it under Redirect URLs.
4. Project Settings, API: note the **Project URL**, the **publishable (anon)** key and the **secret (service_role)** key.

## 2. Render
Create the service from `render.yaml` (New, Blueprint) or by hand:

| Setting | Value |
|---|---|
| Build command | `npm install --include=dev && npm run build` |
| Start command | `npm run start -w server` |
| Health check path | `/api/health` |

### Environment variables

| Variable | Required | Notes |
|---|---|---|
| `NODE_ENV` | yes | `production` |
| `NODE_VERSION` | yes | `22` |
| `SUPABASE_URL` | yes | Project URL |
| `SUPABASE_ANON_KEY` | yes | publishable key (`sb_publishable_...`) |
| `VITE_SUPABASE_URL` | yes | same URL, baked into the frontend at build time |
| `VITE_SUPABASE_ANON_KEY` | yes | same publishable key. Redeploy after changing |
| `SUPABASE_SERVICE_ROLE_KEY` | for scheduling | **server only**. Enables scheduled sends, follow-ups and delivery webhooks |
| `CRON_SECRET` | recommended | 16+ random characters. Lets an external cron call `/internal/tick` |
| `EMAIL_PROVIDER` | optional | `brevo` (free tier, HTTPS) or `smtp`. Default `none` |
| `EMAIL_FROM_ADDRESS` | with email | a sender address you verified with the provider |
| `BREVO_API_KEY` | with brevo | |
| `BREVO_WEBHOOK_SECRET` | optional | 16+ random characters, for delivery tracking |
| `AI_PROVIDER` | optional | `rule_based` (default, free) or `openai_compatible` with `AI_BASE_URL`, `AI_MODEL`, `AI_API_KEY` |
| `GLOBAL_DAILY_SEND_CAP` | optional | default 100 per rolling 24h |
| `PUBLIC_BASE_URL` | optional | defaults to Render's address (used in unsubscribe links) |

The **service-role key bypasses all security rules**. Add it only as a Render environment variable. Never commit it or paste it into chat.

## 3. First run
1. Open your Render address, create an account, sign in.
2. **Settings**: fill in your name, business and **postal address** (required in every email footer).
3. Add or discover businesses, run research, score leads, draft messages.

## 4. Optional: automatic email with Brevo (free tier)
1. Create a Brevo account, verify a sender address, create an API key.
2. On Render set `EMAIL_PROVIDER=brevo`, `EMAIL_FROM_ADDRESS`, `BREVO_API_KEY`, then redeploy.
3. Delivery tracking: in Brevo, Transactional, Settings, Webhook, add
   `https://YOUR-APP.onrender.com/webhooks/brevo?secret=YOUR_BREVO_WEBHOOK_SECRET`
   with events delivered, hard bounce, blocked, invalid email, spam, unsubscribed.

Render's free plan may block outbound SMTP. Brevo's HTTPS API is not affected.

## 5. Scheduled sends on Render's free plan
The free plan **sleeps after about 15 minutes without traffic**, and a sleeping server cannot send scheduled emails. Fix it for free:
1. Set `CRON_SECRET` on Render.
2. At cron-job.org (free) create a job that calls
   `https://YOUR-APP.onrender.com/internal/tick?secret=YOUR_CRON_SECRET` every 5 minutes.
This wakes the server and runs the scheduler. A paid Render instance does not need it.

## 6. Updating
Push to GitHub. Render redeploys. If a release adds a file in `supabase/migrations/`, run it in the SQL Editor first.

## 7. Rollback
In Render, Events, pick the last good deploy and choose **Rollback**. Migrations are additive and do not need undoing.

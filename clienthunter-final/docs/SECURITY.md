# Security notes

## What protects your data
- **Row Level Security** is on every table. A signed-in user can only read and write rows where `user_id` is theirs.
- The API acts as the signed-in user (it forwards their token to Supabase), so those rules apply to every request.
- **Composite foreign keys** include `user_id`, so one user's records cannot reference another user's.
- **Audit log** (`activity_logs`) is insert and select only for users: entries cannot be edited or deleted from the app.
- **Service-role key**: used only by the scheduler and delivery webhooks. Every query made with it filters by `user_id`. It is never sent to the browser (a test fails the build if client code references it).
- **Public endpoints** are limited to health, the unsubscribe link (secret per-message token), the cron tick and the Brevo webhook (both need a secret, compared in constant time) and are rate limited.
- **Outbound fetching** (website research) blocks non-http(s) URLs, internal hostnames, private and link-local addresses, odd ports, and re-checks every redirect.
- **CSV export** neutralises spreadsheet formulas. **Helmet** sets security headers and a content security policy.
- **Secrets** live in environment variables. `.env` files are git-ignored. A test scans the repo for committed keys.

## Known limits
- Website research checks the address before fetching; a hostile DNS server could in theory change its answer between check and fetch (DNS rebinding). The fetch is read-only, size-limited and time-limited, and never returns raw content to the user.
- Research reads HTML as served. It does not run JavaScript, so script-built pages may look emptier than they are.
- Rate limits are per server process. Running several instances would need a shared store.
- The `activity_logs` table can be deleted by cascade when a user account is deleted.

## Compliance responsibilities
ClientHunter enforces opt-outs, suppression, permissions, limits and local sending hours, but **you** decide whether you may lawfully contact someone. Laws differ by country (for example NDPA in Nigeria, GDPR and PECR in the UK and EU, CAN-SPAM in the US). The legal-basis record is a log of your decision, not legal advice. Do not use the tool to bypass platform limits or to message people who have not agreed where consent is required (WhatsApp always needs opt-in).

## Reporting an issue
Run `npm audit` regularly. CI runs it on every push.

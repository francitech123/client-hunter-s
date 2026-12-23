# Architecture

```
client/  React + TypeScript + Tailwind (Vite)        pages/, features/, components/, services/
server/  Express + TypeScript                        routes/, middleware/, services/, scheduler/, config/
shared/  Zod schemas and types used by both          schemas/, utils/
supabase/migrations/                                  0001 core, 0002 outreach, 0003 scheduling
```

## Request flow
Browser, Supabase Auth (sign-in), then API calls with the user's token. `requireAuth` verifies the token and attaches an RLS-scoped database client, so routes cannot read other users' data.

## Key modules
| Module | File | Purpose |
|---|---|---|
| Discovery | `services/discovery/osm.ts` | Public OpenStreetMap listings (preview, then save) |
| Research | `services/research/` | Safe fetch plus real checks; every check run or skipped is recorded |
| Qualification | `services/qualification.ts` | 100-point transparent score with reasoning |
| Message writer | `services/ai/` | Replaceable provider: free rule-based writer, optional OpenAI-compatible |
| Compliance gate | `services/compliance.ts` | One function decides whether anything may be sent |
| Delivery | `services/messageService.ts` | `deliverEmail` is the only sending path; re-runs the gate |
| Scheduler | `scheduler/index.ts` | Sends due emails, retries time-based blocks, holds or cancels the rest |
| Webhooks | `routes/hooks.ts` | Brevo delivery events and the cron tick |
| Analytics | `services/analytics.ts` | Pure aggregation of real rows |

## Message lifecycle
`draft` or `review` (needs attention) then `scheduled` (optional) then `sent` then `delivered` then `replied`. Side exits: `cancelled`, `failed`. Follow-ups are `scheduled` messages linked to the original and cancelled automatically on reply or opt-out.

## Adding a channel or provider
- New email provider: add a branch in `services/email/index.ts`.
- New AI provider: implement `MessageProvider` in `services/ai/`.
- New discovery source: add a service next to `osm.ts` and a route in `routes/discovery.ts`.

# Operating ClientHunter

- **Logs**: Render, Logs. Look for `Scheduler tick finished`, `Opt-out failed`, `Brevo webhook handling failed`.
- **Backups**: Supabase free projects have limited backups. Export your data regularly (Businesses, Export CSV) and consider Supabase's paid daily backups before relying on it for a real business.
- **Pausing everything**: Settings, Emergency stop. This blocks sending immediately, including anything scheduled.
- **Stuck scheduled messages**: open Messages, filter Scheduled. Anything that cannot send is moved to Review with the reason.
- **Rotating a leaked key**: Supabase, Project Settings, API, regenerate the key, update it on Render, redeploy.
- **Costs**: all defaults are free (Render free web service, Supabase free, rule-based writer, OpenStreetMap, Brevo free tier). The free Render plan sleeps; see DEPLOYMENT.md section 5.

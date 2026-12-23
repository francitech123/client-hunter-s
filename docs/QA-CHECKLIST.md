# Final QA checklist (run after each deploy)

Automated: push to GitHub and confirm the **CI** run is green (typecheck, tests including security checks, build).

## Accounts and data isolation
- [ ] Sign up, sign in, sign out
- [ ] Create a second account: it sees none of the first account's data

## Milestones 2 and 3
- [ ] Add, edit, delete a business; adding the same one again is refused
- [ ] Import a CSV with a bad row: valid rows import, the bad row is reported
- [ ] Export CSV opens correctly; cells starting with `=` are prefixed
- [ ] Discover: search a city, save two results, they appear in Businesses
- [ ] Run research on a real website: findings and "checks run" list appear
- [ ] Run research on a business with no website: no problems are invented
- [ ] Score a lead: score, priority and reasoning shown

## Milestone 4
- [ ] Settings: save profile. Drafting is refused until it is saved
- [ ] Draft a message: it only cites findings that exist in the research report
- [ ] Sending is blocked with a clear reason when: no legal basis, campaign not active, emergency stop on
- [ ] Add an address to the do-not-contact list: drafts for them are blocked
- [ ] Emergency stop banner appears everywhere; turning it off resumes

## Milestones 5 and 6 (needs the service-role key and an email provider)
- [ ] Schedule an email 2 minutes ahead: it sends, status becomes sent
- [ ] Schedule outside the recipient's working hours: it is refused or held, not sent
- [ ] Schedule a follow-up, then mark the original "They replied": the follow-up is cancelled
- [ ] Click the unsubscribe link in a test email: you see the confirmation page, and the address is on the do-not-contact list
- [ ] Brevo webhook: a delivered event turns a message to delivered
- [ ] Analytics numbers match what you see in Messages and Leads
- [ ] `/api/health` shows `"scheduler": true`
- [ ] Phone-width screen: every page usable

-- Milestones 5-6: follow-ups, reply tracking, delivery tracking. Run after 0002_outreach.sql.
alter table public.messages
  add column if not exists follow_up_of uuid,
  add column if not exists reply_sentiment text check (reply_sentiment in ('positive','neutral','negative')),
  add column if not exists delivered_at timestamptz;

-- a follow-up belongs to the same user's original message; deleting the original removes its follow-ups
alter table public.messages drop constraint if exists messages_follow_up_of_fkey;
alter table public.messages add constraint messages_follow_up_of_fkey
  foreign key (follow_up_of, user_id) references public.messages (id, user_id) on delete cascade;

-- the scheduler looks for due messages across all users
create index if not exists messages_due on public.messages (scheduled_for) where status = 'scheduled';
create index if not exists messages_provider_id on public.messages (provider_message_id) where provider_message_id is not null;
create index if not exists businesses_created on public.businesses (user_id, created_at);

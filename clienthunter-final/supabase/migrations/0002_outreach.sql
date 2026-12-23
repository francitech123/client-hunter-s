-- Milestone 4: outreach, campaigns, settings, opt-out. Run after 0001_init.sql.

-- message statuses gain "cancelled"
alter table public.messages drop constraint if exists messages_status_check;
alter table public.messages add constraint messages_status_check
  check (status in ('draft','review','scheduled','sent','delivered','failed','replied','cancelled'));

alter table public.messages
  add column if not exists opt_out_token uuid not null default gen_random_uuid(),
  add column if not exists review_reason text,
  add column if not exists generated_by text not null default 'rule_based',
  add column if not exists provider_message_id text;

create unique index if not exists messages_opt_out_token_key on public.messages (opt_out_token);
-- duplicate prevention: one initial message per contact per campaign
create unique index if not exists messages_one_initial_per_contact_campaign
  on public.messages (user_id, contact_id, campaign_id)
  where is_follow_up = false and status <> 'cancelled' and contact_id is not null and campaign_id is not null;
create index if not exists messages_contact_sent on public.messages (user_id, contact_id, sent_at);

alter table public.campaigns
  add column if not exists send_window_start smallint not null default 9 check (send_window_start between 0 and 23),
  add column if not exists send_window_end smallint not null default 17 check (send_window_end between 1 and 24);

create unique index if not exists outreach_permissions_contact_channel_key
  on public.outreach_permissions (user_id, contact_id, channel);

-- per-user settings (sender profile + emergency stop)
create table if not exists public.user_settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  sender_name text,
  sender_business text,
  portfolio_url text,
  sender_address text,        -- shown in the email footer
  signature text,
  emergency_stop boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.user_settings enable row level security;
create policy "user_settings_owner_all" on public.user_settings for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create trigger set_updated_at before update on public.user_settings for each row execute function public.set_updated_at();

-- One-click opt-out from an email link. Callable without login, but only with the secret per-message token.
-- It records a suppression for the recipient and cancels anything still waiting to be sent to them.
create or replace function public.opt_out_by_token(p_token uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare m public.messages%rowtype; c public.contacts%rowtype;
begin
  select * into m from public.messages where opt_out_token = p_token;
  if not found then return false; end if;
  if m.contact_id is not null then
    select * into c from public.contacts where id = m.contact_id and user_id = m.user_id;
    if found then
      if c.email is not null then
        insert into public.suppressions (user_id, channel, value, reason)
          values (m.user_id, 'all', lower(c.email), 'opt_out_link') on conflict do nothing;
      end if;
      if c.phone is not null and regexp_replace(c.phone, '\D', '', 'g') <> '' then
        insert into public.suppressions (user_id, channel, value, reason)
          values (m.user_id, 'all', regexp_replace(c.phone, '\D', '', 'g'), 'opt_out_link') on conflict do nothing;
      end if;
    end if;
    update public.messages set status = 'cancelled', review_reason = 'Recipient opted out'
      where user_id = m.user_id and contact_id = m.contact_id and status in ('draft','review','scheduled');
  end if;
  insert into public.activity_logs (user_id, entity_type, entity_id, action, metadata)
    values (m.user_id, 'message', m.id, 'opt_out_received', jsonb_build_object('via', 'unsubscribe_link'));
  return true;
end $$;
revoke all on function public.opt_out_by_token(uuid) from public;
grant execute on function public.opt_out_by_token(uuid) to anon, authenticated;

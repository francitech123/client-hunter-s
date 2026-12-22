-- ClientHunter initial schema. Run in the Supabase SQL editor or via `supabase db push`.
create extension if not exists pgcrypto;

create or replace function public.set_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;

-- ---------- businesses ----------
create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  dedupe_key text not null,               -- set by the server: normalized domain, else name+city+country
  industry text,
  country text,
  city text,
  website text,
  description text,
  source text not null default 'manual',  -- manual | csv_import | directory | api:<name>
  discovered_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, dedupe_key)
);

-- ---------- contacts ----------
create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  business_id uuid not null,
  name text,
  email text,
  phone text,
  source_url text,
  verification_status text not null default 'unverified'
    check (verification_status in ('unverified','verified','invalid','bounced')),
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (email is not null or phone is not null),
  unique (id, user_id),
  foreign key (business_id, user_id) references public.businesses (id, user_id) on delete cascade
);

-- ---------- research_reports ----------
create table public.research_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  business_id uuid not null,
  summary text,
  findings jsonb not null default '[]'::jsonb,         -- each finding cites the check that produced it
  tests_performed jsonb not null default '[]'::jsonb,  -- only checks that actually ran
  confidence numeric(3,2) not null default 0 check (confidence between 0 and 1),
  created_at timestamptz not null default now(),
  foreign key (business_id, user_id) references public.businesses (id, user_id) on delete cascade
);

-- ---------- campaigns ----------
create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  target_country text,
  target_industry text,
  service_offered text not null check (service_offered in ('new_website','redesign','landing_page')),
  criteria jsonb not null default '{}'::jsonb,
  daily_limit integer not null default 20 check (daily_limit between 1 and 500),
  status text not null default 'draft' check (status in ('draft','active','paused','stopped')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);

-- ---------- leads ----------
create table public.leads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  business_id uuid not null,
  campaign_id uuid,
  score integer not null default 0 check (score between 0 and 100),
  priority text not null default 'low' check (priority in ('high','medium','low')),
  score_breakdown jsonb not null default '{}'::jsonb,
  reasoning text,                                       -- why the lead got this score
  status text not null default 'new' check (status in ('new','qualified','contacted','replied','converted','lost')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, business_id),
  foreign key (business_id, user_id) references public.businesses (id, user_id) on delete cascade,
  foreign key (campaign_id, user_id) references public.campaigns (id, user_id)
);

-- ---------- outreach_permissions ----------
create table public.outreach_permissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  contact_id uuid not null,
  channel text not null check (channel in ('email','whatsapp','linkedin_manual')),
  legal_basis text not null,        -- e.g. consent, legitimate_interest (with notes), prior_relationship
  consent_evidence text,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (contact_id, user_id) references public.contacts (id, user_id) on delete cascade
);

-- ---------- suppressions ----------
create table public.suppressions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  channel text not null check (channel in ('email','whatsapp','linkedin_manual','all')),
  value text not null,              -- lower-cased email, E.164 phone, or domain
  reason text not null default 'opt_out',
  created_at timestamptz not null default now(),
  unique (user_id, channel, value)
);

-- ---------- messages ----------
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  lead_id uuid not null,
  contact_id uuid,
  campaign_id uuid,
  channel text not null check (channel in ('email','whatsapp','linkedin_manual')),
  subject text,
  body text not null,
  status text not null default 'draft'
    check (status in ('draft','review','scheduled','sent','delivered','failed','replied')),
  is_follow_up boolean not null default false,
  scheduled_for timestamptz,
  sent_at timestamptz,
  replied_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (lead_id, user_id) references public.leads (id, user_id) on delete cascade,
  foreign key (contact_id, user_id) references public.contacts (id, user_id),
  foreign key (campaign_id, user_id) references public.campaigns (id, user_id)
);

-- ---------- activity_logs (append-only audit trail) ----------
create table public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  entity_type text not null,
  entity_id uuid,
  action text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ---------- indexes ----------
create index on public.businesses (user_id, created_at desc);
create index on public.contacts (user_id, business_id);
create index on public.research_reports (user_id, business_id);
create index on public.leads (user_id, status);
create index on public.leads (user_id, priority);
create index on public.campaigns (user_id, status);
create index on public.outreach_permissions (user_id, contact_id);
create index on public.messages (user_id, status);
create index on public.messages (user_id, scheduled_for) where status = 'scheduled';
create index on public.activity_logs (user_id, created_at desc);

-- ---------- updated_at triggers ----------
do $$ declare t text; begin
  foreach t in array array['businesses','contacts','campaigns','leads','messages'] loop
    execute format('create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t);
  end loop;
end $$;

-- ---------- Row Level Security: every row belongs to exactly one user ----------
do $$ declare t text; begin
  foreach t in array array['businesses','contacts','research_reports','leads','campaigns','outreach_permissions','suppressions','messages'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "%1$s_owner_all" on public.%1$I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;

-- audit logs: users can read and append their own entries, never edit or delete them
alter table public.activity_logs enable row level security;
create policy "activity_logs_owner_select" on public.activity_logs for select to authenticated using (user_id = (select auth.uid()));
create policy "activity_logs_owner_insert" on public.activity_logs for insert to authenticated with check (user_id = (select auth.uid()));

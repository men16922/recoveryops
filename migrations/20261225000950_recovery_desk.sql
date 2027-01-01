-- Only the server connector owns these rows. No browser/Data API privileges.
create table public.ro_cases (
  sid uuid primary key, csrf uuid not null, body jsonb not null,
  expires timestamptz not null default now() + interval '2 hours'
);
create index ro_cleanup on public.ro_cases (expires);
create table public.ro_grants (
  sid uuid references public.ro_cases on delete cascade,
  workspace text, subscription text, feature text, starts timestamptz, ends timestamptz not null,
  granted_at timestamptz default now(),
  primary key(sid,workspace,subscription,feature,starts)
);
create table public.ro_product (
  sid uuid references public.ro_cases on delete cascade,
  customer text, workspace text, report text, allowed boolean not null default false,
  row_count int not null, primary key (sid,customer,workspace,report)
);
create table public.ro_budget (day date primary key, calls int not null);
alter table public.ro_cases enable row level security;
alter table public.ro_grants enable row level security;
alter table public.ro_product enable row level security;
alter table public.ro_budget enable row level security;
revoke all on public.ro_cases, public.ro_grants, public.ro_product, public.ro_budget from public;

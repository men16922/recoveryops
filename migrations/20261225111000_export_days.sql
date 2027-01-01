-- Aggregate synthetic activity in the product independently of the dashboard.
-- Each fixture row is a batch of events at a single instant. No customer data.
create table public.ro_demo_batches (
  occurred_at timestamptz primary key,
  events integer not null check(events > 0)
);
alter table public.ro_demo_batches enable row level security;
revoke all on public.ro_demo_batches from public;
insert into public.ro_demo_batches (occurred_at,events) values
  ('2027-01-01 18:00:00+00',820),
  ('2027-01-02 18:00:00+00',1040),
  ('2027-01-03 18:00:00+00',960),
  ('2027-01-04 18:00:00+00',1180),
  ('2027-01-05 18:00:00+00',1120),
  ('2027-01-06 18:00:00+00',1210),
  ('2027-01-07 00:30:00+00',300),
  ('2027-01-07 18:00:00+00',1210),
  ('2027-01-08 18:00:00+00',1430),
  ('2027-01-09 18:00:00+00',1460),
  -- The last (partial) day ends at the desk's Jan 10 09:00 UTC snapshot.
  ('2027-01-10 08:15:00+00',1750);

alter table public.ro_product
  add column day_zone text not null default 'America/Los_Angeles'
    check (day_zone in ('UTC','America/Los_Angeles')),
  add column daily_events integer[];

-- Backfill any still-live sandbox projection from the previous CSV schema.
update public.ro_product set row_count=10, daily_events=(
  select array_agg(day_total order by report_day) from (
    select (occurred_at at time zone 'America/Los_Angeles')::date report_day,
           sum(events)::int day_total from public.ro_demo_batches group by 1
  ) days
);
alter table public.ro_product alter column daily_events set not null;

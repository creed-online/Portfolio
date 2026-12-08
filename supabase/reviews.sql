-- Peer review: table, row level security and public view for the portfolio's reviews section.
-- Paste this whole file into the Supabase SQL editor and run it once. It is safe to re-run.
--
-- How it works:
--   * Visitors (the public "anon" role) can INSERT a review, but only with approved = false.
--   * Visitors can NOT read the table. They read the view public.reviews_public, which only
--     contains approved rows and leaves out the `approved` column.
--   * Visitors can NOT update or delete anything.
--   * You approve a review in the Table Editor by setting approved = true.

create table if not exists public.reviews (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  name        text not null,
  role        text,
  company     text,
  project     text not null,
  rating      smallint not null,
  body        text not null,
  linkedin    text,
  approved    boolean not null default false,

  -- Keep these in step with src/reviews/model.ts (the browser checks the same limits first).
  constraint reviews_name_len     check (char_length(btrim(name)) between 2 and 80),
  constraint reviews_role_len     check (role is null or char_length(role) <= 80),
  constraint reviews_company_len  check (company is null or char_length(company) <= 80),
  constraint reviews_project_len  check (char_length(btrim(project)) between 1 and 120),
  constraint reviews_rating_range check (rating between 1 and 5),
  constraint reviews_body_len     check (char_length(btrim(body)) between 20 and 1200),
  constraint reviews_linkedin_fmt check (linkedin is null or (char_length(linkedin) <= 300 and linkedin ~ '^https://([a-z]{2,3}\.)?linkedin\.com/'))
);

create index if not exists reviews_approved_created_idx on public.reviews (approved, created_at desc);

-- Row level security: on, and nothing is allowed unless a policy says so.
alter table public.reviews enable row level security;

-- Start from a clean slate for the public roles, then grant back the minimum.
revoke all on public.reviews from anon, authenticated;
-- Insert only the columns a visitor fills in. They cannot set id, created_at or approved.
grant insert (name, role, company, project, rating, body, linkedin) on public.reviews to anon;

drop policy if exists "anon can submit pending reviews" on public.reviews;
create policy "anon can submit pending reviews"
  on public.reviews
  for insert
  to anon
  with check (approved = false);

-- No select / update / delete policy for anon: with RLS on, that means no access.
-- (You, in the dashboard, use the postgres role, which is not affected by these policies.)

-- Public read: approved rows only, and no `approved` column. The view runs with its owner's rights,
-- so anon needs no access to the table itself.
create or replace view public.reviews_public
  with (security_barrier = true) as
  select id, created_at, name, role, company, project, rating, body, linkedin
  from public.reviews
  where approved = true;

revoke all on public.reviews_public from anon, authenticated;
grant select on public.reviews_public to anon;

-- Anti-flood: refuse a new review when more than 20 pending ones were added in the last hour.
-- security definer so it can count rows even though anon cannot read the table.
create or replace function public.reviews_flood_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.reviews
        where approved = false and created_at > now() - interval '1 hour') > 20 then
    raise exception 'Too many reviews right now, please try again later.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function public.reviews_flood_guard() from public, anon, authenticated;

drop trigger if exists reviews_flood_guard on public.reviews;
create trigger reviews_flood_guard
  before insert on public.reviews
  for each row execute function public.reviews_flood_guard();

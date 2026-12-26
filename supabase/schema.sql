-- NAYANAM Newsroom schema for Supabase (PostgreSQL)
-- Run this once in your Supabase project: SQL Editor -> New query -> Run.

create table if not exists public.articles (
  id text primary key,
  slug text unique not null,
  category text not null default 'kerala',
  cover_image text not null default '',
  image_caption jsonb not null default '{"ml":"","en":""}'::jsonb,
  author text not null default 'NAYANAM Desk',
  published_date text not null,
  published_at text not null default '',
  status text not null default 'published' check (status in ('published', 'draft')),
  reading_minutes integer not null default 1 check (reading_minutes >= 0 and reading_minutes <= 240),
  views integer not null default 0 check (views >= 0),
  is_breaking boolean not null default false,
  is_featured boolean not null default false,
  title jsonb not null default '{"ml":"","en":""}'::jsonb,
  excerpt jsonb not null default '{"ml":"","en":""}'::jsonb,
  body jsonb not null default '{"ml":[],"en":[]}'::jsonb,
  pull_quote jsonb not null default '{"ml":"","en":""}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.breaking (
  id text primary key,
  article_slug text not null default '',
  text jsonb not null default '{"ml":"","en":""}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.photos (
  id text primary key,
  image_url text not null,
  category text not null default 'kerala',
  album text not null default 'Editorial',
  date text not null,
  photographer text not null default 'NAYANAM Desk',
  caption jsonb not null default '{"ml":"","en":""}'::jsonb,
  location jsonb not null default '{"ml":"","en":""}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.ads (
  id text primary key,
  title text not null,
  position text not null check (position in ('homepage_banner', 'sidebar', 'category_sponsor')),
  sponsor text not null,
  target_url text not null default '#/advertise',
  image_url text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.enquiries (
  id text primary key,
  name text not null,
  email text not null,
  organization text not null default '',
  placement text not null check (placement in ('homepage_banner', 'sidebar', 'category_sponsor')),
  message text not null default '',
  created_at_label text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.settings (
  id text primary key check (id = 'site'),
  site_title text not null default 'NAYANAM',
  editor_name text not null default 'Sidra Editor',
  editor_email text not null default 'sidrafriends25@gmail.com',
  contact_email text not null default 'sidrafriends25@gmail.com',
  contact_phone text not null default '+91 77367 09177',
  default_lang text not null default 'ml' check (default_lang in ('ml', 'en', 'ar', 'fr', 'es', 'tr')),
  updated_at timestamptz not null default now()
);

-- Authorized admin check helper
create or replace function public.is_nayanam_admin()
returns boolean
language sql
stable
as $$
  select auth.role() = 'authenticated'
    and lower(coalesce(auth.jwt() ->> 'email', '')) = 'sidrafriends25@gmail.com';
$$;

-- Enable Row Level Security on every table
alter table public.articles enable row level security;
alter table public.breaking enable row level security;
alter table public.photos enable row level security;
alter table public.ads enable row level security;
alter table public.enquiries enable row level security;
alter table public.settings enable row level security;

-- Articles policies
drop policy if exists "Public reads published articles" on public.articles;
create policy "Public reads published articles"
  on public.articles for select
  using (status = 'published' or public.is_nayanam_admin());

drop policy if exists "Admin writes articles" on public.articles;
create policy "Admin writes articles"
  on public.articles for all
  using (public.is_nayanam_admin())
  with check (public.is_nayanam_admin());

-- Breaking news policies
drop policy if exists "Public reads breaking" on public.breaking;
create policy "Public reads breaking"
  on public.breaking for select
  using (true);

drop policy if exists "Admin writes breaking" on public.breaking;
create policy "Admin writes breaking"
  on public.breaking for all
  using (public.is_nayanam_admin())
  with check (public.is_nayanam_admin());

-- Photos policies
drop policy if exists "Public reads photos" on public.photos;
create policy "Public reads photos"
  on public.photos for select
  using (true);

drop policy if exists "Admin writes photos" on public.photos;
create policy "Admin writes photos"
  on public.photos for all
  using (public.is_nayanam_admin())
  with check (public.is_nayanam_admin());

-- Ads policies
drop policy if exists "Public reads active ads" on public.ads;
create policy "Public reads active ads"
  on public.ads for select
  using (active = true or public.is_nayanam_admin());

drop policy if exists "Admin writes ads" on public.ads;
create policy "Admin writes ads"
  on public.ads for all
  using (public.is_nayanam_admin())
  with check (public.is_nayanam_admin());

-- Enquiries policies (public submit, admin read/delete)
drop policy if exists "Public submits enquiries" on public.enquiries;
create policy "Public submits enquiries"
  on public.enquiries for insert
  with check (true);

drop policy if exists "Admin manages enquiries" on public.enquiries;
create policy "Admin manages enquiries"
  on public.enquiries for select
  using (public.is_nayanam_admin());

drop policy if exists "Admin deletes enquiries" on public.enquiries;
create policy "Admin deletes enquiries"
  on public.enquiries for delete
  using (public.is_nayanam_admin());

-- Settings policies
drop policy if exists "Public reads settings" on public.settings;
create policy "Public reads settings"
  on public.settings for select
  using (true);

drop policy if exists "Admin writes settings" on public.settings;
create policy "Admin writes settings"
  on public.settings for all
  using (public.is_nayanam_admin())
  with check (public.is_nayanam_admin());

-- Explicit role privileges (RLS policies above still restrict every row)
grant usage on schema public to anon, authenticated;
grant execute on function public.is_nayanam_admin() to anon, authenticated;
grant select on public.articles, public.breaking, public.photos, public.ads, public.settings to anon, authenticated;
grant insert on public.enquiries to anon, authenticated;
grant insert, update, delete on public.articles, public.breaking, public.photos, public.ads, public.settings to authenticated;
grant select, delete on public.enquiries to authenticated;

-- =====================================================================================================
-- Aşama 743 (B20-01): oyun veritabanı sınaması — Supabase'in YERİNE GEÇEN küçük temel (yalnız yerel sınama).
-- Roller, auth.uid() / auth.role() (PostgREST'in JWT taleplerinden), oyun işlevlerinin dokunduğu basit tablolar
-- (kurumlar, classes, students, teachers, student_notifications, kurum_durumlari) ve yetki işlevlerinin sade hâlleri.
-- Oyun tabloları ve işlevleri buraya YAZILMAZ: kur.mjs onları supabase/schema.sql'den olduğu gibi alır.
-- =====================================================================================================
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
end $$;

create extension if not exists pgcrypto with schema public;
create schema if not exists auth;
create or replace function auth.role() returns text language sql stable as
$$ select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), current_setting('request.jwt.claims', true)::jsonb ->> 'role') $$;
create or replace function auth.uid() returns uuid language sql stable as
$$ select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;

-- yetki işlevleri: kurum ve idare bilgisi JWT talebinden (kurum, idare) okunur; oyun bölümü her zaman açık
create or replace function public.my_kurum_id() returns uuid language sql stable as
$$ select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'kurum', '')::uuid $$;
create or replace function public.ders_yonetici() returns boolean language sql stable as
$$ select coalesce((current_setting('request.jwt.claims', true)::jsonb ->> 'idare')::boolean, false) $$;
create or replace function public.oyun_yetkili() returns boolean language sql stable as $$ select true $$;

create table if not exists public.kurumlar (id uuid primary key default gen_random_uuid(), ad text, modules jsonb default '{}'::jsonb);
create table if not exists public.kurum_durumlari (kurum_id uuid, durum text);
create table if not exists public.classes (id text primary key, name text);
create table if not exists public.students (id text primary key, name text, class_id text, class_name text, status text default 'active', kurum_id uuid, auth_user_id uuid);
create table if not exists public.teachers (id text, kurum_id uuid, auth_user_id uuid, name text);
create table if not exists public.student_notifications (id text primary key, student_id text, type text, title text, message text, source_id text,
  source_title text, teacher_name text, link_tab text, created_by uuid, created_at timestamptz default now());

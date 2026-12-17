-- =====================================================================================================
-- Aşama 750 (B23-01): talep veritabanı sınaması — Supabase'in YERİNE GEÇEN küçük temel (yalnız yerel sınama).
-- Roller, auth.uid() (psql'de request.jwt.claims ayarından), talep işlevlerinin dokunduğu sade tablolar (kurumlar,
-- teachers, teacher_roles, canli_sinyal, akademik_takvim) ve yetki işlevlerinin sade hâlleri.
-- Talep tabloları ve işlevleri buraya YAZILMAZ: kurTalep.mjs onları supabase/schema.sql'den olduğu gibi alır.
-- =====================================================================================================
do $$ begin
 if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
 if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
 if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end $$;
create extension if not exists pgcrypto;
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub','')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
create table if not exists public.kurumlar (id uuid primary key default gen_random_uuid(), name text, modules jsonb default '{}'::jsonb, tur text default 'kurum');
create table if not exists public.teachers (id text primary key, kurum_id uuid, auth_user_id uuid, name text, branch text, email text, status text default 'approved', is_admin boolean default false);
create table if not exists public.teacher_roles (teacher_id text, role text, kurum_id uuid);
create table if not exists public.teacher_section_access (teacher_id text, deny_sections text[]);
create or replace view public.teacher_roles_etkin as select teacher_id, role, kurum_id from public.teacher_roles;
create table if not exists public.canli_sinyal (kanal text, tablo text, ids text[], islem text, changed_at timestamptz, primary key (kanal, tablo));
create table if not exists public.akademik_takvim (id uuid default gen_random_uuid(), kurum_id uuid, tarih date, ad text, sinif text, birim text, zumre text, kapsam text, yer text, salon boolean, kontrol boolean, unique (kurum_id, tarih, ad, sinif));
create or replace function public.iki_adim_gecerli() returns boolean language sql stable as $$ select true $$;
create or replace function public.kurum_roles_on() returns boolean language sql stable as $$ select true $$;
create or replace function public.is_teacher() returns boolean language sql stable as $$ select auth.uid() is not null $$;
create or replace function public.section_explicit_allow(text) returns boolean language sql stable as $$ select false $$;
create or replace function public.akademik_zumre_ad(a text, b text) returns text language sql stable as $$ select a $$;
create or replace function public.my_kurum_id() returns uuid language sql stable security definer set search_path=public,pg_temp as $$ select t.kurum_id from public.teachers t where auth.uid() is not null and t.auth_user_id = auth.uid() limit 1 $$;
create or replace function public.is_kurum_admin() returns boolean language sql stable security definer set search_path=public,pg_temp as $$ select exists (select 1 from public.teachers t where t.auth_user_id = auth.uid() and t.kurum_id is not null and coalesce(t.is_admin,false) and coalesce(t.status,'approved')='approved') $$;
create or replace function public.has_any_role(p text[]) returns boolean language sql stable security definer set search_path=public,pg_temp as $$ select exists (select 1 from public.teachers t join public.teacher_roles_etkin r on r.teacher_id=t.id where t.auth_user_id = auth.uid() and coalesce(t.status,'approved')='approved' and r.role = any(p)) $$;
create or replace function public.ders_uyesi() returns boolean language sql stable security definer set search_path=public,pg_temp as $$ select public.my_kurum_id() is not null and exists (select 1 from public.teachers t where t.auth_user_id = auth.uid() and coalesce(t.status,'approved')='approved') $$;
-- Aşama 760: sistem sahibi (yerelde JWT talebi "sahip": true)
create or replace function public.is_head_admin() returns boolean language sql stable as
$$ select coalesce((current_setting('request.jwt.claims', true)::jsonb ->> 'sahip')::boolean, false) $$;

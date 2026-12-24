-- Minimale nabootsing van een Supabase-project: rollen, auth.users, auth.uid() en storage.
-- Enkel voor tests. De migraties draaien als sb, een gewone eigenaar zoals 'postgres' bij Supabase.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create role sb nologin createrole bypassrls;
grant anon, authenticated, service_role to sb;
alter schema public owner to sb;
grant usage on schema public to anon, authenticated;
create schema auth authorization sb; create schema storage authorization sb;
grant usage on schema auth, storage to anon, authenticated;
set role sb;
create table auth.users(id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb, created_at timestamptz default now());
create table auth.identities(id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id) on delete cascade, identity_data jsonb);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal', coalesce(nullif(current_setting('request.jwt.claim.aal',true),''),'aal1')) $$;
create table auth.mfa_factors(id uuid primary key default gen_random_uuid(), user_id uuid, status text);
create table storage.buckets(id text primary key,name text,public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner_id text, created_at timestamptz default now());
alter table storage.objects enable row level security;
grant all on storage.objects to authenticated, anon;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name,'/'))[1:array_length(string_to_array(name,'/'),1)-1] $$;

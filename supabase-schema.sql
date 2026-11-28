-- FAMILY DOCUMENT VAULT: run this in Supabase SQL Editor.
-- Run once in a new project. This app is designed for one authenticated admin account.
-- Create that admin in Supabase Dashboard > Authentication > Users.
-- Disable public sign-ups in Authentication settings.

create extension if not exists pgcrypto;

create table if not exists public.folders (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  parent_id uuid null,
  created_at timestamptz not null default now(),
  constraint folders_parent_same_owner_fk
    foreign key (parent_id, owner_id)
    references public.folders(id, owner_id)
    on delete cascade,
  constraint folders_id_owner_unique unique (id, owner_id)
);

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  folder_id uuid not null,
  document_name text not null check (char_length(document_name) between 1 and 255),
  storage_path text not null unique,
  mime_type text not null,
  file_size bigint not null check (file_size > 0 and file_size <= 52428800),
  created_at timestamptz not null default now(),
  constraint documents_folder_same_owner_fk
    foreign key (folder_id, owner_id)
    references public.folders(id, owner_id)
    on delete restrict
);

create index if not exists folders_owner_idx on public.folders(owner_id);
create index if not exists folders_parent_idx on public.folders(parent_id);
create index if not exists documents_owner_idx on public.documents(owner_id);
create index if not exists documents_folder_idx on public.documents(folder_id);
create index if not exists documents_created_idx on public.documents(created_at desc);

alter table public.folders enable row level security;
alter table public.documents enable row level security;

-- Admin can only access rows owned by the signed-in account.
drop policy if exists "admin manages own folders" on public.folders;
create policy "admin manages own folders"
on public.folders for all to authenticated
using (owner_id = (select auth.uid()))
with check (owner_id = (select auth.uid()));

drop policy if exists "admin manages own documents" on public.documents;
create policy "admin manages own documents"
on public.documents for all to authenticated
using (owner_id = (select auth.uid()))
with check (
  owner_id = (select auth.uid())
  and exists (
    select 1 from public.folders f
    where f.id = folder_id and f.owner_id = (select auth.uid())
  )
);

-- Private bucket. 50 MiB per file. Restrict MIME types at storage level too.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'family-documents',
  'family-documents',
  false,
  52428800,
  array['application/pdf','image/jpeg','image/png','image/webp']
)
on conflict (id) do update set
  public = false,
  file_size_limit = 52428800,
  allowed_mime_types = array['application/pdf','image/jpeg','image/png','image/webp'];

-- Storage object paths are: <auth-user-uuid>/<folder-uuid>/<generated-file-name>
drop policy if exists "admin reads own vault files" on storage.objects;
create policy "admin reads own vault files"
on storage.objects for select to authenticated
using (
  bucket_id = 'family-documents'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "admin uploads own vault files" on storage.objects;
create policy "admin uploads own vault files"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'family-documents'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "admin updates own vault files" on storage.objects;
create policy "admin updates own vault files"
on storage.objects for update to authenticated
using (
  bucket_id = 'family-documents'
  and (storage.foldername(name))[1] = (select auth.uid())::text
)
with check (
  bucket_id = 'family-documents'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "admin deletes own vault files" on storage.objects;
create policy "admin deletes own vault files"
on storage.objects for delete to authenticated
using (
  bucket_id = 'family-documents'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

-- Optional: add a text-search index if you later expand the search feature.

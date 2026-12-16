-- NOTO sync schema for Supabase.
--
-- Paste this whole file into the Supabase SQL editor and press Run once. It is
-- idempotent: running it twice changes nothing. It creates the server-side copy
-- of a device's data, the operation log other devices pull from, and the row
-- level security that keeps one account's rows invisible to another.
--
-- At the bottom are three checks that prove the policies actually work: one
-- insert as the owner, one read that must see the owner's row, one read that
-- must see nothing as a different user. Each check runs inside a transaction
-- that is rolled back, so running the file leaves no test data behind.

-- ---------------------------------------------------------------- tables ---

create table if not exists public.noto_devices (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  device_key   text not null,
  name         text not null,
  platform     text not null check (platform in ('web', 'windows')),
  last_seen_at timestamptz,
  created_at   timestamptz not null default now(),
  unique (user_id, device_key)
);

create table if not exists public.noto_documents (
  user_id      uuid not null references auth.users (id) on delete cascade,
  document_id  text not null,
  workspace_id text,
  folder_id    text,
  title        text not null default '',
  editor_type  text not null default 'plain' check (editor_type in ('rich', 'code', 'plain')),
  rev          integer not null default 1,
  deleted_at   timestamptz,
  updated_at   timestamptz not null default now(),
  primary key (user_id, document_id)
);

create table if not exists public.noto_bodies (
  user_id     uuid not null references auth.users (id) on delete cascade,
  document_id text not null,
  body_text   text not null default '',
  rich_json   text,
  format      text not null default 'text' check (format in ('text', 'rich')),
  rev         integer not null default 1,
  updated_at  timestamptz not null default now(),
  primary key (user_id, document_id)
);

create table if not exists public.noto_document_preferences (
  user_id         uuid not null references auth.users (id) on delete cascade,
  document_id     text not null,
  background_json text,
  typography_json text,
  updated_at      timestamptz not null default now(),
  primary key (user_id, document_id)
);

create table if not exists public.noto_attachments (
  user_id       uuid not null references auth.users (id) on delete cascade,
  attachment_id text not null,
  document_id   text,
  filename      text not null,
  mime_type     text not null,
  byte_size     bigint not null check (byte_size >= 0 and byte_size <= 26214400),
  sha256        text not null,
  storage_path  text not null,
  created_at    timestamptz not null default now(),
  primary key (user_id, attachment_id)
);

-- The log every other device pulls from. server_rev is the cursor: it only
-- moves forward, so "give me everything after 41" is one indexed range scan.
create table if not exists public.noto_operations (
  server_rev   bigint generated always as identity primary key,
  user_id      uuid not null references auth.users (id) on delete cascade,
  device_id    uuid not null references public.noto_devices (id) on delete cascade,
  client_op_id text not null,
  entity       text not null check (entity in ('workspace', 'folder', 'document', 'document_body', 'document_preferences', 'tab_group', 'attachment')),
  entity_id    text not null,
  op           text not null check (op in ('upsert', 'delete')),
  base_rev     integer,
  payload      jsonb,
  created_at   timestamptz not null default now(),
  unique (user_id, client_op_id)
);

create index if not exists ix_noto_operations_cursor on public.noto_operations (user_id, server_rev);
create index if not exists ix_noto_documents_updated on public.noto_documents (user_id, updated_at desc);

-- ------------------------------------------------------- row level security ---
-- Every table is scoped to the signed-in user, for reads and for writes. The
-- anon key in the client is useless without a session, and a session only ever
-- sees its own rows.

alter table public.noto_devices enable row level security;
alter table public.noto_documents enable row level security;
alter table public.noto_bodies enable row level security;
alter table public.noto_document_preferences enable row level security;
alter table public.noto_attachments enable row level security;
alter table public.noto_operations enable row level security;

do $$
declare
  t text;
begin
  foreach t in array array[
    'noto_devices', 'noto_documents', 'noto_bodies',
    'noto_document_preferences', 'noto_attachments', 'noto_operations'
  ]
  loop
    execute format('drop policy if exists %I_owner on public.%I', t, t);
    execute format(
      'create policy %I_owner on public.%I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())',
      t, t
    );
  end loop;
end
$$;

-- Attachment bytes live in a private bucket, one folder per user.
insert into storage.buckets (id, name, public, file_size_limit)
values ('noto-attachments', 'noto-attachments', false, 26214400)
on conflict (id) do update set public = false, file_size_limit = 26214400;

do $$
begin
  drop policy if exists noto_attachments_owner_read on storage.objects;
  drop policy if exists noto_attachments_owner_write on storage.objects;
  create policy noto_attachments_owner_read on storage.objects
    for select to authenticated
    using (bucket_id = 'noto-attachments' and (storage.foldername(name))[1] = auth.uid()::text);
  create policy noto_attachments_owner_write on storage.objects
    for insert to authenticated
    with check (bucket_id = 'noto-attachments' and (storage.foldername(name))[1] = auth.uid()::text);
end
$$;

-- --------------------------------------------------------------- checks ---
-- Run these one block at a time if the editor complains about multiple
-- statements. Each is wrapped in a transaction that is rolled back.

-- Check 1: the owner can insert a row, and can read it back. Expect 1 row.
begin;
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-000000000001')::text, true);
set local role authenticated;
insert into public.noto_documents (user_id, document_id, title, rev)
values ('00000000-0000-4000-8000-000000000001', 'doc-owner-check', 'owner doc', 1);
select count(*) as owner_sees_own_rows from public.noto_documents;
rollback;

-- Check 2: a different user cannot see that row. Expect 0 rows.
begin;
insert into public.noto_documents (user_id, document_id, title, rev)
values ('00000000-0000-4000-8000-000000000001', 'doc-owner-check', 'owner doc', 1);
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-000000000002')::text, true);
set local role authenticated;
select count(*) as other_user_sees_nothing from public.noto_documents;
rollback;

-- Check 3: a different user cannot write a row that claims to be someone else's.
-- Expect an error: "new row violates row-level security policy".
begin;
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-000000000002')::text, true);
set local role authenticated;
insert into public.noto_documents (user_id, document_id, title, rev)
values ('00000000-0000-4000-8000-000000000001', 'doc-forged', 'forged', 1);
rollback;

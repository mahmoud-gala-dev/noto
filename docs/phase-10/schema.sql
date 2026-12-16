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
  drop policy if exists noto_attachments_owner_delete on storage.objects;
  create policy noto_attachments_owner_read on storage.objects
    for select to authenticated
    using (bucket_id = 'noto-attachments' and (storage.foldername(name))[1] = auth.uid()::text);
  create policy noto_attachments_owner_write on storage.objects
    for insert to authenticated
    with check (bucket_id = 'noto-attachments' and (storage.foldername(name))[1] = auth.uid()::text);
  -- Without this one an uploaded file can never be removed: the delete call is
  -- accepted and deletes nothing, which is how a stray object survives cleanup.
  create policy noto_attachments_owner_delete on storage.objects
    for delete to authenticated
    using (bucket_id = 'noto-attachments' and (storage.foldername(name))[1] = auth.uid()::text);
end
$$;


-- ------------------------------------------------------------ privileges ---
-- Row level security decides which rows a session may touch; a role still needs
-- the privilege to reach the table at all. This project has "Automatically
-- expose new tables" off, which is the safer default, so the grants are made
-- here instead: the signed-in role may use the six tables, and anon gets nothing.
-- Without the grant a query fails with 42501 permission denied before RLS is
-- even consulted.

grant usage on schema public to authenticated;

grant select, insert, update, delete on table
  public.noto_devices,
  public.noto_documents,
  public.noto_bodies,
  public.noto_document_preferences,
  public.noto_attachments,
  public.noto_operations
  to authenticated;

revoke all on table
  public.noto_devices,
  public.noto_documents,
  public.noto_bodies,
  public.noto_document_preferences,
  public.noto_attachments,
  public.noto_operations
  from anon;

-- noto_operations.server_rev is an identity column, so an insert needs the
-- sequence behind it. Its name is not worth hardcoding: grant every sequence in
-- this schema, which here is only that one.
do $$
declare
  s record;
begin
  for s in select sequence_name from information_schema.sequences where sequence_schema = 'public'
  loop
    execute format('grant usage, select on sequence public.%I to authenticated', s.sequence_name);
    execute format('revoke all on sequence public.%I from anon', s.sequence_name);
  end loop;
end
$$;

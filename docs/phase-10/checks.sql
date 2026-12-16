-- NOTO self-checks. Run this file AFTER docs/phase-10/schema.sql, on its own.
--
-- Each check is self-contained: it creates its own throwaway users inside its own
-- transaction, uses them as owner and intruder, and rolls everything back. No real
-- account and no real uuid from any project is baked in, so the file works on any
-- project, and the intruder side is a real auth user so check 3's refusal is an RLS
-- refusal rather than a foreign key error.
--
-- Check 3 raises on purpose: that is the proof. Keeping these out of schema.sql
-- matters because the SQL editor runs a file as one transaction, so a passing check
-- would roll the schema back with it.

-- Check 1: the owner can insert a row and read it back. Expect 1 row.
begin;
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('11111111-1111-4111-8111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'check-owner@noto.invalid', 'not-a-real-hash', now(), now(), now())
on conflict (id) do nothing;
select set_config('request.jwt.claims', json_build_object('sub', '11111111-1111-4111-8111-111111111111')::text, true);
set local role authenticated;
insert into public.noto_documents (user_id, document_id, title, rev)
values ('11111111-1111-4111-8111-111111111111', 'doc-owner-check', 'owner doc', 1);
select count(*) as owner_sees_own_rows from public.noto_documents;
rollback;

-- Check 2: a second user cannot see the owner's row. Expect 0 rows.
begin;
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('11111111-1111-4111-8111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'check-owner@noto.invalid', 'not-a-real-hash', now(), now(), now()),
  ('22222222-2222-4222-8222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'check-intruder@noto.invalid', 'not-a-real-hash', now(), now(), now())
on conflict (id) do nothing;
insert into public.noto_documents (user_id, document_id, title, rev)
values ('11111111-1111-4111-8111-111111111111', 'doc-owner-check', 'owner doc', 1);
select set_config('request.jwt.claims', json_build_object('sub', '22222222-2222-4222-8222-222222222222')::text, true);
set local role authenticated;
select count(*) as other_user_sees_nothing from public.noto_documents;
rollback;

-- Check 3: the intruder cannot write a row that claims to be the owner's.
-- Expect an error: "new row violates row-level security policy".
begin;
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('11111111-1111-4111-8111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'check-owner@noto.invalid', 'not-a-real-hash', now(), now(), now()),
  ('22222222-2222-4222-8222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'check-intruder@noto.invalid', 'not-a-real-hash', now(), now(), now())
on conflict (id) do nothing;
select set_config('request.jwt.claims', json_build_object('sub', '22222222-2222-4222-8222-222222222222')::text, true);
set local role authenticated;
insert into public.noto_documents (user_id, document_id, title, rev)
values ('11111111-1111-4111-8111-111111111111', 'doc-forged', 'forged', 1);
rollback;

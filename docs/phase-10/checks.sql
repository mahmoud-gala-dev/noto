-- NOTO self-checks. Run this file AFTER docs/phase-10/schema.sql, on its own.
--
-- Every check runs inside a transaction that is rolled back, and check 3 raises
-- on purpose: that is the proof. Keeping them out of schema.sql matters because
-- the SQL editor runs a file as one transaction, so a passing check 3 would roll
-- the schema back with it.
--
-- Each block is safe to run on its own if the editor complains about several
-- statements at once.

-- Check 1: the owner can insert a row and read it back. Expect 1 row.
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

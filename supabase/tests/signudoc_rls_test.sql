-- SignuDoc DB tests. Run on a scratch database that has the CRM migrations
-- (crm_has_permission, user_roles) plus 20261201000000_signudoc.sql applied.
-- Every check RAISEs on failure; "ALL SIGNUDOC DB TESTS PASSED" means success.
\set ON_ERROR_STOP on
\set ECHO none
SET client_min_messages = warning;

-- fixtures (as postgres): the LIVE CRM role system (crm_roles + crm_user_role_assignments)
INSERT INTO auth.users(id,email) VALUES
 ('11111111-1111-1111-1111-111111111111','bdm1@t'),('22222222-2222-2222-2222-222222222222','bdm2@t'),
 ('33333333-3333-3333-3333-333333333333','admin@t'),('44444444-4444-4444-4444-444444444444','patient@t'),
 ('55555555-5555-5555-5555-555555555555','finance@t'),('66666666-6666-6666-6666-666666666666','viewer@t')
ON CONFLICT DO NOTHING;
INSERT INTO public.crm_roles(id,role_key,name,permissions,is_system) VALUES
 ('a0000000-0000-0000-0000-000000000001','bdm','BDM','{}',true),
 ('a0000000-0000-0000-0000-000000000002','admin','Admin','{}',true),
 ('a0000000-0000-0000-0000-000000000003','finance_ops','Finance Ops','{"finance.write": true, "finance.read": true}',false),
 ('a0000000-0000-0000-0000-000000000004','viewer','Viewer','{"crm.read": true}',false)
ON CONFLICT DO NOTHING;
INSERT INTO public.crm_user_role_assignments(user_id,role_id) VALUES
 ('11111111-1111-1111-1111-111111111111','a0000000-0000-0000-0000-000000000001'),
 ('22222222-2222-2222-2222-222222222222','a0000000-0000-0000-0000-000000000001'),
 ('33333333-3333-3333-3333-333333333333','a0000000-0000-0000-0000-000000000002'),
 ('55555555-5555-5555-5555-555555555555','a0000000-0000-0000-0000-000000000003'),
 ('66666666-6666-6666-6666-666666666666','a0000000-0000-0000-0000-000000000004') ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION pg_temp.expect_fail(sql text, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE sql; EXCEPTION WHEN OTHERS THEN RETURN; END;
  RAISE EXCEPTION 'EXPECTED FAILURE BUT SUCCEEDED: %', label;
END $$;
CREATE OR REPLACE FUNCTION pg_temp.expect_rows(sql text, n int, label text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE c int;
BEGIN EXECUTE 'with q as ('||sql||') select count(*) from q' INTO c;
  IF c <> n THEN RAISE EXCEPTION 'ROWCOUNT % (wanted %): %', c, n, label; END IF; END $$;
GRANT EXECUTE ON FUNCTION pg_temp.expect_fail(text,text), pg_temp.expect_rows(text,int,text) TO PUBLIC;

-- ===== as BDM #1 =====
SET ROLE authenticated; SET request.jwt.claim.sub='11111111-1111-1111-1111-111111111111'; SET request.jwt.claim.role='authenticated';
INSERT INTO public.signudoc_documents(id,title,created_by,status) VALUES ('aaaaaaaa-0000-0000-0000-000000000001','MOU A','11111111-1111-1111-1111-111111111111','draft');
SELECT pg_temp.expect_fail($$INSERT INTO public.signudoc_documents(title,created_by,status) VALUES ('x','11111111-1111-1111-1111-111111111111','completed')$$,'insert non-draft status');
SELECT pg_temp.expect_fail($$INSERT INTO public.signudoc_documents(title,created_by) VALUES ('x','22222222-2222-2222-2222-222222222222')$$,'insert as someone else');
SELECT pg_temp.expect_fail($$UPDATE public.signudoc_documents SET status='completed' WHERE id='aaaaaaaa-0000-0000-0000-000000000001'$$,'client sets status (column grant)');
SELECT pg_temp.expect_fail($$UPDATE public.signudoc_documents SET final_path='x' WHERE id='aaaaaaaa-0000-0000-0000-000000000001'$$,'client sets final_path');
UPDATE public.signudoc_documents SET title='MOU A v2' WHERE id='aaaaaaaa-0000-0000-0000-000000000001';
INSERT INTO public.signudoc_signers(id,document_id,name,email,sign_order) VALUES ('bbbbbbbb-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000001','Alice','alice@example.com',1);
INSERT INTO public.signudoc_fields(document_id,signer_id,page,x,y,width,height) VALUES ('aaaaaaaa-0000-0000-0000-000000000001','bbbbbbbb-0000-0000-0000-000000000001',1,.1,.1,.2,.05);
SELECT pg_temp.expect_fail($$SELECT token_hash FROM public.signudoc_signers$$,'token_hash readable by client');
SELECT pg_temp.expect_fail($$SELECT otp_hash FROM public.signudoc_signers$$,'otp_hash readable by client');
SELECT pg_temp.expect_fail($$SELECT * FROM public.signudoc_signers$$,'select * must be denied (secret columns)');
SELECT pg_temp.expect_fail($$INSERT INTO public.signudoc_signers(document_id,name,email,status) VALUES ('aaaaaaaa-0000-0000-0000-000000000001','Eve','eve@example.com','signed')$$,'client sets signer status');
SELECT pg_temp.expect_fail($$INSERT INTO public.signudoc_signers(document_id,name,email) VALUES ('aaaaaaaa-0000-0000-0000-000000000001','Bad','not-an-email')$$,'invalid email');
SELECT pg_temp.expect_fail($$INSERT INTO public.signudoc_audit_events(document_id,event_type,actor_type) VALUES ('aaaaaaaa-0000-0000-0000-000000000001','forged','user')$$,'client writes audit');
SELECT pg_temp.expect_rows($$SELECT id FROM public.signudoc_documents$$,1,'owner sees own doc');
-- storage
INSERT INTO storage.objects(bucket_id,name) VALUES ('signudoc','originals/11111111-1111-1111-1111-111111111111/a.pdf');
SELECT pg_temp.expect_fail($$INSERT INTO storage.objects(bucket_id,name) VALUES ('signudoc','originals/22222222-2222-2222-2222-222222222222/a.pdf')$$,'upload into another user folder');
SELECT pg_temp.expect_fail($$INSERT INTO storage.objects(bucket_id,name) VALUES ('signudoc','final/aaaaaaaa-0000-0000-0000-000000000001/signed.pdf')$$,'client writes final/');

-- ===== BDM #2 must not see BDM #1 docs =====
RESET ROLE; SET ROLE authenticated; SET request.jwt.claim.sub='22222222-2222-2222-2222-222222222222';
SELECT pg_temp.expect_rows($$SELECT id FROM public.signudoc_documents$$,0,'other BDM sees nothing');
SELECT pg_temp.expect_rows($$SELECT id FROM public.signudoc_signers$$,0,'other BDM sees no signers');
SELECT pg_temp.expect_rows($$SELECT id FROM public.signudoc_fields$$,0,'other BDM sees no fields');

-- ===== patient (authenticated, no CRM role) =====
RESET ROLE; SET ROLE authenticated; SET request.jwt.claim.sub='44444444-4444-4444-4444-444444444444';
SELECT pg_temp.expect_rows($$SELECT id FROM public.signudoc_documents$$,0,'patient sees nothing');
SELECT pg_temp.expect_fail($$INSERT INTO public.signudoc_documents(title,created_by) VALUES ('x','44444444-4444-4444-4444-444444444444')$$,'patient creates doc');
SELECT pg_temp.expect_fail($$INSERT INTO storage.objects(bucket_id,name) VALUES ('signudoc','originals/44444444-4444-4444-4444-444444444444/a.pdf')$$,'patient uploads');

-- ===== anon =====
RESET ROLE; SET ROLE anon; SET request.jwt.claim.sub='';
SELECT pg_temp.expect_fail($$SELECT id FROM public.signudoc_documents$$,'anon select docs');
SELECT pg_temp.expect_fail($$SELECT id FROM public.signudoc_audit_events$$,'anon select audit');

-- ===== admin sees all (signudoc.manage via admin wildcard) =====
RESET ROLE; SET ROLE authenticated; SET request.jwt.claim.sub='33333333-3333-3333-3333-333333333333';
SELECT pg_temp.expect_rows($$SELECT id FROM public.signudoc_documents$$,1,'admin sees all docs');

-- ===== server side (service_role): send, audit chain =====
RESET ROLE; SET ROLE service_role; SET request.jwt.claim.role='service_role';
UPDATE public.signudoc_documents SET status='sent', sent_at=now() WHERE id='aaaaaaaa-0000-0000-0000-000000000001';
INSERT INTO public.signudoc_audit_events(document_id,event_type,actor_type,actor_label,details) VALUES
 ('aaaaaaaa-0000-0000-0000-000000000001','document_sent','user','bdm1@t','{"signers":1}'),
 ('aaaaaaaa-0000-0000-0000-000000000001','signer_viewed','signer','alice@example.com','{}'),
 ('aaaaaaaa-0000-0000-0000-000000000001','signer_signed','signer','alice@example.com','{"type":"typed"}');
DO $$ DECLARE v record; BEGIN
  SELECT * INTO v FROM public.signudoc_verify_chain('aaaaaaaa-0000-0000-0000-000000000001');
  IF NOT v.valid OR v.events <> 3 THEN RAISE EXCEPTION 'chain should be valid with 3 events, got % / %', v.valid, v.events; END IF;
  IF (SELECT count(DISTINCT seq) FROM public.signudoc_audit_events WHERE document_id='aaaaaaaa-0000-0000-0000-000000000001') <> 3 THEN RAISE EXCEPTION 'seq not unique'; END IF;
END $$;
SELECT pg_temp.expect_fail($$UPDATE public.signudoc_audit_events SET event_type='x'$$,'audit update (even service role)');
SELECT pg_temp.expect_fail($$DELETE FROM public.signudoc_audit_events$$,'audit delete (even service role)');

-- ===== after "sent": owner can no longer edit =====
RESET ROLE; SET ROLE authenticated; SET request.jwt.claim.sub='11111111-1111-1111-1111-111111111111'; SET request.jwt.claim.role='authenticated';
SELECT pg_temp.expect_rows($$UPDATE public.signudoc_documents SET title='tamper' WHERE id='aaaaaaaa-0000-0000-0000-000000000001' RETURNING id$$,0,'edit after sent');
SELECT pg_temp.expect_rows($$DELETE FROM public.signudoc_documents WHERE id='aaaaaaaa-0000-0000-0000-000000000001' RETURNING id$$,0,'delete after sent');
SELECT pg_temp.expect_fail($$INSERT INTO public.signudoc_signers(document_id,name,email) VALUES ('aaaaaaaa-0000-0000-0000-000000000001','Late','late@example.com')$$,'add signer after sent');
SELECT pg_temp.expect_rows($$DELETE FROM public.signudoc_fields RETURNING id$$,0,'delete field after sent');
SELECT pg_temp.expect_rows($$SELECT id FROM public.signudoc_audit_events$$,3,'owner reads own audit trail');

-- ===== tamper detection (superuser edits a row behind the trigger) =====
RESET ROLE;
ALTER TABLE public.signudoc_audit_events DISABLE TRIGGER trg_signudoc_audit_immutable;
UPDATE public.signudoc_audit_events SET details='{"type":"FORGED"}' WHERE document_id='aaaaaaaa-0000-0000-0000-000000000001' AND seq=3;
ALTER TABLE public.signudoc_audit_events ENABLE TRIGGER trg_signudoc_audit_immutable;
DO $$ DECLARE v record; BEGIN
  SELECT * INTO v FROM public.signudoc_verify_chain('aaaaaaaa-0000-0000-0000-000000000001');
  IF v.valid OR v.broken_at <> 3 THEN RAISE EXCEPTION 'tampering NOT detected: %', v; END IF;
END $$;

-- ===== expiry sweep =====
INSERT INTO public.signudoc_documents(id,title,created_by,status,expires_at,sent_at) VALUES
 ('aaaaaaaa-0000-0000-0000-000000000002','Old','11111111-1111-1111-1111-111111111111','sent',now()-interval '1 day',now()-interval '3 day');
DO $$ BEGIN
  IF public.signudoc_expire_due() <> 1 THEN RAISE EXCEPTION 'expected exactly one expired doc'; END IF;
  IF (SELECT status FROM public.signudoc_documents WHERE id='aaaaaaaa-0000-0000-0000-000000000002') <> 'expired' THEN RAISE EXCEPTION 'not expired'; END IF;
END $$;
-- clients cannot run privileged functions
SET ROLE authenticated; SET request.jwt.claim.sub='11111111-1111-1111-1111-111111111111';
SELECT pg_temp.expect_fail($$SELECT public.signudoc_expire_due()$$,'client calls expire_due');
SELECT pg_temp.expect_fail($$SELECT * FROM public.signudoc_verify_chain('aaaaaaaa-0000-0000-0000-000000000001')$$,'client calls verify_chain');
RESET ROLE;
-- bucket is private
DO $$ BEGIN IF (SELECT public FROM storage.buckets WHERE id='signudoc') THEN RAISE EXCEPTION 'bucket must be private'; END IF; END $$;

-- ===== custom roles from the live role system =====
RESET ROLE; SET ROLE authenticated; SET request.jwt.claim.sub='55555555-5555-5555-5555-555555555555'; SET request.jwt.claim.role='authenticated';
INSERT INTO public.signudoc_documents(id,title,created_by) VALUES ('aaaaaaaa-0000-0000-0000-000000000003','Finance doc','55555555-5555-5555-5555-555555555555');
SELECT pg_temp.expect_rows($$SELECT id FROM public.signudoc_documents$$,1,'finance.write role creates and sees only own doc');
RESET ROLE; SET ROLE authenticated; SET request.jwt.claim.sub='66666666-6666-6666-6666-666666666666';
SELECT pg_temp.expect_rows($$SELECT id FROM public.signudoc_documents$$,0,'crm.read-only role sees nothing');
SELECT pg_temp.expect_fail($$INSERT INTO public.signudoc_documents(title,created_by) VALUES ('x','66666666-6666-6666-6666-666666666666')$$,'crm.read-only role creates doc');
SELECT pg_temp.expect_fail($$INSERT INTO storage.objects(bucket_id,name) VALUES ('signudoc','originals/66666666-6666-6666-6666-666666666666/a.pdf')$$,'crm.read-only role uploads');
-- a user cannot probe someone else's permissions
RESET ROLE; SET ROLE authenticated; SET request.jwt.claim.sub='44444444-4444-4444-4444-444444444444';
DO $$ BEGIN
  IF public.signudoc_has_permission('33333333-3333-3333-3333-333333333333','signudoc.manage') THEN RAISE EXCEPTION 'probing another user must return false'; END IF;
  IF public.signudoc_has_permission('44444444-4444-4444-4444-444444444444','signudoc.write') THEN RAISE EXCEPTION 'patient must not have write'; END IF;
END $$;
-- admin gets manage, bdm does not
RESET ROLE; SET ROLE authenticated; SET request.jwt.claim.sub='33333333-3333-3333-3333-333333333333';
DO $$ BEGIN IF NOT public.signudoc_has_permission(auth.uid(),'signudoc.manage') THEN RAISE EXCEPTION 'admin must have manage'; END IF; END $$;
SET request.jwt.claim.sub='11111111-1111-1111-1111-111111111111';
DO $$ BEGIN
  IF public.signudoc_has_permission(auth.uid(),'signudoc.manage') THEN RAISE EXCEPTION 'bdm must not have manage'; END IF;
  IF NOT public.signudoc_has_permission(auth.uid(),'signudoc.write') THEN RAISE EXCEPTION 'bdm must have write'; END IF;
END $$;
-- server (service_role, no uid) may check any user
RESET ROLE; SET ROLE service_role; SET request.jwt.claim.sub=''; SET request.jwt.claim.role='service_role';
DO $$ BEGIN IF NOT public.signudoc_has_permission('11111111-1111-1111-1111-111111111111','signudoc.write') THEN RAISE EXCEPTION 'service role check failed'; END IF; END $$;
RESET ROLE;
\echo ALL SIGNUDOC DB TESTS PASSED

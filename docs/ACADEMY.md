# YDS Academy deployment guide

This deployment adds Academy to the existing YDS website and Express API. Academy records and uploaded files are stored in a dedicated Supabase project. Existing YDS login, identity, and legacy internship records continue to use the existing YDS API/database. Do not apply the Academy migration to the existing production database or any Supabase project used by another service.

## 1. Create the separate Supabase project

1. Sign in to [Supabase](https://supabase.com/dashboard) and choose **New project**.
2. Select or create the organization that should own Academy. Enter a distinct project name such as `yds-academy` and select the appropriate region and plan for your users.
3. Generate a unique database password and save it in your password manager. It is not needed by the YDS API, but Supabase requires it when creating the project.
4. Choose **Create new project** and wait until the project reports that it is ready.
5. Open **Project Settings → API Keys**. Copy the project URL and either the legacy `service_role` JWT key or a current `sb_secret_...` key. Never use a browser `anon`/publishable key. Never put the service credential in `client`, a `VITE_` variable, source control, a ticket, or a browser.
6. Keep this project separate from the existing YDS production database. No existing `DATABASE_URL`, YDS JWT secret, or production Supabase setting is to be changed as part of provisioning Academy.

The server accepts either legacy JWT-shaped `service_role` keys or current opaque `sb_secret_...` keys. It sends legacy keys as `apikey` plus `Authorization: Bearer`; opaque secret keys are sent only as `apikey`. A publishable key, anon key, or JWT whose role is not `service_role` is rejected as an invalid Academy server credential.

## 2. Apply the SQL migration

The base migration for a fresh Academy project is:

```text
server/supabase/migrations/202612290001_academy.sql
```

In the repository checkout, open that exact file, copy its complete contents, then in the Academy project select **SQL Editor → New query**, paste the SQL, and click **Run**. Confirm the editor reports success before continuing. Do not run the file against the YDS production database. Do not run it twice: it creates enum types and tables without `IF NOT EXISTS`, so a partially completed or repeated run needs inspection/reset rather than blind retry.

For an Academy project where the base migration has already been applied but requests report `permission denied` for Academy tables or `academy_completion_eligibility`, apply this targeted grant repair migration:

```text
server/supabase/migrations/202612290002_academy_service_role_grants.sql
```

Run it in the separate Academy project's SQL Editor after confirming the first migration created the Academy objects. It repeats only grants/revokes for the named Academy tables and completion view, re-enables RLS on those tables, and grants schema usage to `service_role`. It does not grant access to unrelated public tables, change storage privacy, or alter YDS data. It is safe to re-run.

The migration requires the standard Supabase `storage` schema and built-in `anon`, `authenticated`, and `service_role` roles. It enables `pgcrypto` (for `gen_random_uuid()`), creates the `academy-private` storage bucket, and defines the tables and indexes listed below. No additional extension or custom database role is required. `service_role` is a Supabase-provided elevated role; the server key has broad access and must remain secret.

RLS is enabled on every Academy base table. The migration revokes table privileges from `anon` and `authenticated`, grants table access to `service_role`, and grants that role read access to the completion view. It intentionally creates **no student RLS policies**. Browser clients must use the existing YDS API, which authenticates with the existing YDS JWT and enforces student/admin access. The Supabase service role bypasses RLS, so correct server authorization and secret handling are essential.

## 3. Verify migration objects and permissions

Run the following read-only queries in the Academy project's SQL Editor after migration. They verify the named tables, every index, the view, RLS flags, policies, and key grants. These queries do not alter data.

```sql
-- Expected Academy base tables: 15.
select tablename
from pg_tables
where schemaname = 'public' and tablename like 'academy_%'
order by tablename;

-- All Academy indexes (including primary-key and unique indexes).
select tablename, indexname, indexdef
from pg_indexes
where schemaname = 'public' and tablename like 'academy_%'
order by tablename, indexname;

-- Expected view: academy_completion_eligibility.
select table_schema, table_name
from information_schema.views
where table_schema = 'public' and table_name like 'academy_%'
order by table_name;

-- Every Academy base table should report rowsecurity = true.
select c.relname as table_name, c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as rls_forced
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'academy_%'
order by c.relname;

-- Expected: no policies for Academy public tables (empty result).
select schemaname, tablename, policyname, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public' and tablename like 'academy_%'
order by tablename, policyname;

-- Check direct table privileges. Browser roles should be false; service_role true.
select table_name,
       has_table_privilege('anon', 'public.' || quote_ident(table_name), 'select') as anon_select,
       has_table_privilege('authenticated', 'public.' || quote_ident(table_name), 'select') as authenticated_select,
       has_table_privilege('service_role', 'public.' || quote_ident(table_name), 'select') as service_role_select
from information_schema.tables
where table_schema = 'public' and table_type = 'BASE TABLE' and table_name like 'academy_%'
order by table_name;

-- Check the completion view grants.
select has_table_privilege('anon', 'public.academy_completion_eligibility', 'select') as anon_select,
       has_table_privilege('authenticated', 'public.academy_completion_eligibility', 'select') as authenticated_select,
       has_table_privilege('service_role', 'public.academy_completion_eligibility', 'select') as service_role_select;

-- Check the private bucket settings.
select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets where id = 'academy-private';

-- Check for storage object policies that could grant browser access to this bucket.
-- Expected: no policy whose USING or WITH CHECK expression mentions academy-private.
select policyname, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'storage' and tablename = 'objects'
  and (coalesce(qual, '') ilike '%academy-private%'
       or coalesce(with_check, '') ilike '%academy-private%');
```

The expected base tables are `academy_settings`, `academy_courses`, `academy_modules`, `academy_lessons`, `academy_enrollments`, `academy_payments`, `academy_internship_batches`, `academy_internship_enrollments`, `academy_internship_tasks`, `academy_submissions`, `academy_progress`, `academy_test_attempts`, `academy_lesson_submissions`, `academy_certificates`, and `academy_student_names`. Index query output includes indexes created implicitly by primary keys, unique constraints, and foreign keys only where the migration explicitly created them; check the migration SQL for the exact expected definitions. The private bucket should have `public = false`, a 20 MiB limit, and MIME types PNG, JPEG, WebP, PDF, MP4, WebM, plain text, and ZIP. Do not add a public storage policy for this bucket.

`relforcerowsecurity` is expected to be false: the API connects with Supabase's privileged service role, which bypasses RLS. RLS is a second barrier against direct browser-role access; it does not replace the YDS API's per-user authorization.

## 4. Configure Render without changing production

`render.yaml` declares both Academy variables on the existing `yds-api` service with `sync: false`. The exact variable names are:

```text
ACADEMY_SUPABASE_URL
ACADEMY_SUPABASE_SERVICE_ROLE_KEY
```

For an isolated pre-production check, create/use a separate Render API service pointed at the feature branch and a non-production YDS database/auth setup. In Render, open that service → **Environment** → **Add Environment Variable**, enter the exact names and values copied from the new Academy project, and save. Keep the service role value secret. Do not add either variable to `yds-web` or to `VITE_*` variables.

If preparing the existing `yds-api` service, only add the variables after the migration is ready and reviewed. Choose **Save only** if Render offers it, so the change does not immediately deploy; do not choose **Save and deploy** during this review. A running service will not use the new values until a later deploy/restart. Go-live requires a separately approved, deliberate deployment of the feature branch after staging checks. This guide does not request or perform a deployment.

Keep the existing `DATABASE_URL`, `JWT_SECRET`, `CLIENT_ORIGIN`, and web `VITE_API_URL` values as they are. Academy data does not use `DATABASE_URL`. After an approved staging deploy, `GET /api/academy/health` should return `{"configured":true}` when both Academy variables are present. This is only a configuration check; it does not prove that SQL migration, object storage, or API permissions work.

## 5. Private payment-proof storage

The migration creates the bucket automatically; there is no separate manual bucket-creation step. Confirm it in **Storage** as `academy-private` with **Public bucket disabled**. Do not change it to public and do not add a broad `storage.objects` policy. The YDS API uploads through the service role. It only returns a short-lived signed URL for proof files to admins; the student dashboard omits proof storage keys. The student can upload their own proof through the authenticated API, but cannot fetch the stored object through a public URL.

The API accepts PNG/JPEG/WebP payment screenshots and limits uploads to 20 MiB. Admin QR and course/batch materials use the same private bucket. Upload only test proof screenshots in staging. To test access, copy an object key from a test payment and try its ordinary non-signed object URL in a logged-out browser; it must not render. Then as an admin open the pending payment proof in the Academy admin area; the signed proof should render. Signed URLs expire, so reload the admin view to request a new URL.

## 6. Configure FamPay QR and amounts

Log in to the YDS site with an existing `ADMIN` account, open **Admin → Academy → Settings**, upload the common FamPay QR image, and set **Payment amount**. The upload is private. The payment-info API supplies a short-lived signed QR URL to the YDS site. Do not put a QR image URL or transaction secret in source code.

Set the common amount to a positive amount before taking payments. Admins can set an individual course's price while creating/editing the course and an individual batch's price while creating the internship batch. For a zero-priced item, the common `payment_amount_fampay_qr` is the fallback. The server calculates and stores the amount when the student submits the payment, and does not accept an amount supplied by the browser. Avoid changing prices while payment requests for that item are pending; the stored pending amount is the amount recorded when submitted.

## 7. Manual end-to-end test procedure

Run these steps only against a staging YDS API/database and the separate Academy Supabase project. Use a low-value or otherwise controlled test payment. A test record must not be treated as a real payment confirmation.

1. **Student registration and existing login:** open the staging site's `/register`, create a test student through the normal YDS registration form, then log out and back in. Confirm existing site pages and `/internships` still load. Use the existing YDS admin account for the admin checks; do not grant admin status to the test student.
2. **Configure payment:** as admin go to **Admin → Academy → Settings**, upload a test FamPay QR image, set a positive common amount, and save. In the student session, open `/academy`; verify a published course is visible and shows the configured item amount/QR.
3. **Create a course:** as admin use **Admin → Academy → Courses** to create a course with a category, description, and positive price (or zero to test the common fallback). Add a module and lessons of the available types (text/video/PDF/quiz/lab/assignment), set a quiz time limit and material where appropriate, and publish it. Verify student can see course details but cannot open lesson content or mark progress before approval.
4. **Course payment submission:** as student open the course and choose **Enroll with payment**. Submit a transaction reference of at least four characters and a PNG/JPEG/WebP screenshot. The student dashboard should show a pending payment and no active course enrollment. Submit the same reference for a second item/student; it must fail as duplicate. A second pending payment for the same student/item must also be refused.
5. **Admin rejection:** in **Admin → Academy → Payments**, open the pending payment and reject it with a reason of at least three characters. Verify rejection without a reason is rejected by the API, and the student sees the rejected status and reason in **Academy student dashboard**. Rejected payment must not activate an enrollment or unlock lessons.
6. **Admin approval:** submit a new payment with a different test reference and approve it in **Admin → Academy → Payments**. Verify the student dashboard now shows an active course and can open lessons/materials. Complete lessons, submit a quiz before its expiry, and submit a lab/assignment; verify progress is recorded. As admin review/evaluate the lesson submission from the submissions area and confirm completion eligibility changes only when all required lessons are complete.
7. **Academy internship batch:** as admin open **Admin → Academy → Internships**, create and publish a batch with duration and price, then add tasks. As student open `/academy` (batch list appears on the student dashboard), submit payment and verify it remains pending with no active batch/task access. Approve it as admin; verify the active batch appears in the student's Academy dashboard. Submit a task file and notes; as admin score/approve or reject the task and provide feedback. Completion eligibility should require all batch tasks to have approved submissions.
8. **Existing YDS internship path:** create or use a published legacy internship in the staging YDS admin. As student use the existing `/internships` application flow and submit the required FamPay reference/screenshot. Confirm the YDS application cannot be approved before a matching Academy payment is approved. Approve the payment through **Admin → Academy → Payments** and verify the existing YDS application/enrollment becomes approved/active and its existing dashboard still works. This flow touches the staging YDS database as designed; never use this test to write to production.
9. **Certificate eligibility and verification:** attempt certificate issuance as admin for an item with incomplete lessons/tasks; it must fail. Finish all course lessons or have every internship task approved, then use **Admin → Academy → Certificates** to issue the certificate with the approval control. Confirm it has a unique `YDSA-<year>-<hex>` number, download its PDF from the student's Academy dashboard, and open `/academy/verify/<certificate-number>` in a logged-out browser. It should display valid certificate details. Test a mistyped number (not found) and revoked/invalid certificate behavior if the UI supports revocation.
10. **Authorization/privacy checks:** while logged in as student A, try to request student B's dashboard/submission/progress by changing IDs in requests; access must be denied or only A's own records returned. Try admin Academy routes as a student and while logged out; expect 401/403. Confirm a raw payment-proof URL does not work anonymously and that the student payment history contains no proof key. Repeat the same checks after logging in as admin to confirm only admin views expose pending proof.
11. **Existing feature regression:** exercise staging login/logout, registration, public pages, `/internships`, admin internship management, existing student portal, and existing certificate verification/PDF endpoints. Compare with the current main branch behavior. Do not run these checks against production if they create applications, enrollments, or other records.

## 8. Rollback and recovery

### Migration fails before the project is in use

Stop and read the SQL Editor error. Do not rerun the entire file blindly: it is a one-time migration and is not fully idempotent. Since the Academy project is separate and fresh, the simplest clean recovery is to delete/recreate only that Academy Supabase project, confirm the project name/URL carefully, and apply the migration once again. Never delete or reset the existing YDS production database. If the project contains any data you need, take a backup and have the failed SQL state reviewed before cleanup.

### Application deploy or Academy checks fail

Do not merge or deploy production as part of troubleshooting. On staging, roll the Render API service back to the last known-good deploy. Keep the separate Academy Supabase project and its data intact while investigating. The feature can be disabled in a staging service by removing/clearing its two Academy environment variables and restarting/redeploying that staging version; Academy routes then report not configured. Do not remove the variables from the live YDS API while the feature version is in use: existing internship approval paths now require verified Academy payment, and disabling the API dependency can block those approvals.

### Undoing an already-used Academy schema

Do not drop Academy tables, bucket contents, or the Supabase project if it contains payments, approvals, submissions, or certificates. First stop new Academy activity and export/backup the separate project. Roll back the YDS API release through the normal deployment process, then separately plan data retention and migration cleanup. Academy approval also creates legacy YDS internship application/enrollment records in the existing YDS database; restoring the prior API does not automatically remove those records. Review them independently and never issue broad deletes against production. Do not apply an improvised reverse migration: this PR has no down migration.

## 9. Repository commands and verification status

From the repository root, the relevant commands are:

```powershell
git switch feature/yds-academy-payment-lms
Get-Content .\server\supabase\migrations\202612290001_academy.sql
cd .\server
npm ci
npm run build
npm test
cd ..\client
npm ci
npm run build
```

These commands verify source builds/tests only. The SQL and manual procedures above have not been executed against a live Supabase or Render project by this guide. Do not describe them as runtime-verified until they are run in a separate staging project. The API health check reports configuration presence, not successful database/storage access.

Official references: [Supabase project creation](https://supabase.com/docs/guides/platform/organizations), [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys), [Supabase Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security), [Supabase Storage access control](https://supabase.com/docs/guides/storage/security/access-control), and [Render environment variables](https://render.com/docs/configure-environment-variables).


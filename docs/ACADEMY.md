# YDS Academy deployment

Academy is part of the existing YDS site and API. Its data and files live in a separate Supabase project. The existing Neon database and YDS JWT authentication remain the identity source and are not migrated.

## Provision a separate Supabase project

1. Create a dedicated Supabase project for Academy. Do not point this migration at the YDS Neon database or a production Supabase project used by another product.
2. In the new project's SQL editor, apply `server/supabase/migrations/202612290001_academy.sql` once.
3. Copy the project URL and `service_role` key into the YDS API's server secret manager as `ACADEMY_SUPABASE_URL` and `ACADEMY_SUPABASE_SERVICE_ROLE_KEY`. Never add either value to the client build or commit actual credentials.
4. Configure the public Academy FamPay QR and default amount in Admin → Academy → Settings. Set per-course and per-batch prices in the course/batch forms. The actual charge is copied into the pending payment at submission time.
5. Publish a course or batch only after its lessons, materials, and payment amount are ready.

The Supabase service role key bypasses RLS and is used only by the existing YDS Express API. RLS is enabled with no anon/authenticated policies, so browsers cannot query Academy tables or private storage directly. The API validates the existing YDS JWT, derives the student ID from that token, validates every write, and signs short-lived private file URLs. Payment-proof signing is restricted to admins, and student payment history does not return storage keys. Keep the service key server-side and rotate it if it is exposed.

## Payment operations

Students pay through the configured common QR, then submit the transaction reference and a PNG/JPEG/WebP screenshot. Transaction references are unique across Academy. Admin approval creates the Academy course/batch enrollment; approval of a legacy YDS internship payment activates the existing internship enrollment. Rejections require an admin reason and remain in student payment history. No payment is confirmed automatically.

## Render deployment

Add `ACADEMY_SUPABASE_URL` and `ACADEMY_SUPABASE_SERVICE_ROLE_KEY` to the existing `yds-api` service's environment. Keep the existing `DATABASE_URL`, `JWT_SECRET`, and `CLIENT_ORIGIN` values unchanged. Deploy the feature branch through the normal review process; this PR does not provision Supabase, alter production secrets, or deploy the site.

Run the migration in the separate Supabase project before enabling Academy routes. Missing Academy configuration returns a service unavailable error and does not fall back to the production Neon database.

## Local checks

```powershell
cd server
npm ci
npm run build
cd ../client
npm ci
npm run build
```

The SQL migration is additive within the separate Academy project and is intended for one initial application. Back up that project before later schema changes. No automated database test suite currently exists in this repository; payment approval and private file access should be verified against a non-production Supabase project before launch.

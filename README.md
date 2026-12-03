# YDS Platform — Phase 1 (backend foundation), v1.0.1

Status: reviewed and patched, but still NOT run against a live Neon DB. Run the steps below and send any errors.

## Roles
- ADMIN: created by seed only. Manages everything, issues certificates, creates payslips.
- INTERN (students): public registration. Applies, tracks progress, sees own certificates.
- EMPLOYEE: created by admin only. Sees own payslips.

## Run locally
```
cd server
cp .env.example .env      # paste your Neon DATABASE_URL + a long JWT_SECRET
npm install               # also runs prisma generate
npx prisma db push        # creates tables (no migrations folder yet)
npm run seed              # creates the admin from ADMIN_EMAIL / ADMIN_PASSWORD
npm run dev               # http://localhost:4000/api/health
```

## Deploy on Render
Use render.yaml (Blueprint), or set manually: Root Directory `server`,
Build `npm install && npm run build`, Start `npm run start:render`, Node 20.
Env vars: DATABASE_URL, JWT_SECRET (32+ chars), CLIENT_ORIGIN, ADMIN_EMAIL, ADMIN_PASSWORD (12+ chars).
Build tools (typescript, prisma, tsx, @types/*) are in `dependencies` on purpose: Render installs with NODE_ENV=production and would skip devDependencies.
Commit `server/package-lock.json` after your first `npm install`.

## Endpoints
POST /api/auth/register (INTERN only) · POST /api/auth/login · GET /api/auth/me
GET  /api/health (no DB) · GET /api/health/db (checks DB)
GET  /api/certificates/verify/:certificateId  (public, limited fields)
POST /api/inquiries · POST /api/contact (public)
POST /api/admin/certificates  (ADMIN; requires COMPLETED enrollment + attendance >= threshold)
POST /api/admin/employees · POST /api/admin/payslips  (ADMIN; amounts as number or "1234.50")
GET  /api/me/payslips · GET /api/me/certificates (own data only)

## Not built yet
React frontend; internship CRUD, apply/approve, enrollment, attendance and progress endpoints (without these, certificates cannot be issued through the API); admin lists for inquiries/contact; payslip publish/edit; password change/reset; remaining tables (services, projects, blog, testimonials, notifications, site_settings); file upload; PDFs; email.

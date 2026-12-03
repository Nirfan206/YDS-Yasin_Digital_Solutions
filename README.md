# YDS Platform — Phase 1 (backend foundation)

Status honesty: written but NOT yet run against your Neon DB. Run the steps below and send me any errors.

## Roles
- ADMIN: created by seed only. Manages everything, issues certificates, creates payslips.
- INTERN (students): public registration. Applies, tracks progress, sees own certificates.
- EMPLOYEE: created by admin only. Sees own payslips.

## Run
```
cd server
cp .env.example .env      # paste your Neon DATABASE_URL + a long JWT_SECRET
npm install
npx prisma migrate dev --name init
npm run seed              # creates the admin from ADMIN_EMAIL / ADMIN_PASSWORD
npm run dev               # http://localhost:4000/api/health
```

## Endpoints built
POST /api/auth/register (INTERN only) · POST /api/auth/login · GET /api/auth/me
GET  /api/certificates/verify/:certificateId  (public, limited fields)
POST /api/admin/certificates  (ADMIN; requires COMPLETED enrollment + attendance >= threshold)
POST /api/admin/employees · POST /api/admin/payslips  (ADMIN)
GET  /api/me/payslips · GET /api/me/certificates (own data only)

## Not built yet (next phases)
React frontend, remaining tables (services, projects, blog, testimonials, notifications, site_settings), internship apply/approve flow, file upload, PDF certificates/payslips, email, deployment config.

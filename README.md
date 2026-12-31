# YDS Platform v1.1

Backend (Express + Prisma + Neon) and frontend (React + Vite). NOT yet run against a live Neon DB by the author; deploy and report any errors.

## Roles
ADMIN (seed only) · INTERN/student (public registration) · EMPLOYEE (created by admin).

## Deploy on Render (no local setup needed)
Provision the database and initial administrator separately. Startup does not apply schema changes or seed records.
1. API: Web Service, root dir `server`, build `npm install && npm run build`, start `npm run start:render`.
   Env: DATABASE_URL, JWT_SECRET (32+), CLIENT_ORIGIN (your site URL(s), comma separated), ADMIN_EMAIL, ADMIN_PASSWORD (12+), MIN_ATTENDANCE_PERCENT=75.
2. Website: Static Site, root dir `client`, build `npm install && npm run build`, publish dir `dist`, rewrite `/*` to `/index.html`.
   Env: VITE_API_URL = your API URL (e.g. https://yds-api.onrender.com). Redeploy after changing it.
3. Set CLIENT_ORIGIN on the API to the website URL, then redeploy the API.
Or use render.yaml as a Blueprint.

## Done
All 21 pages with working navigation · register/login/roles · student portal (applications, enrollments, daily progress, attendance %, certificates, notifications) · employee portal (published payslips) · admin console (stats, applications approve/reject with mentor, enrollments, attendance, completion, certificate issue/revoke, internships CRUD, inquiries + status + notes + quotations, contact inbox, employees, payslips draft/publish, users activate/deactivate, services/projects/testimonials/blog/settings CMS) · public certificate verification · 23-table schema.

## Not done yet
File/resume upload (needs storage provider) · PDF certificates/payslips (print from browser for now) · email sending · password reset by email · custom domain DNS (done in Render/DNS panel) · automated tests · prisma migrations (uses `db push`).

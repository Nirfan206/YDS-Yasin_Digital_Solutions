# YDS Platform — Architecture (Phase 3)

Yasin Digital Solutions: a public website, an internship portal, and a small HR/admin back office on one API.

## 1. System overview

```
 Browser (React + Vite SPA)  ──HTTPS──▶  Render Web Service (Express + TypeScript)  ──▶  Neon Postgres
   public site | intern portal            /api/*  JWT bearer auth, zod validation        (Prisma ORM)
   employee portal | admin console                         │
                                                           └──▶ Object storage (S3-compatible) for files
                                                           └──▶ Email provider (transactional) — later phase
```

- **Client**: one SPA with four areas (public, intern, employee, admin), routed by role.
- **API**: stateless Express app. Auth is a Bearer JWT (8h); the role and `isActive` flag are re-read from the database on every request, so deactivation is immediate.
- **Database**: Postgres via Prisma. Money is `Decimal(12,2)`, IDs are cuid, emails are stored lowercase.
- **Files**: only metadata lives in Postgres (`FileUpload`); the bytes go to object storage.

## 2. Layering (server)

`router` (HTTP + zod parsing) → `service` (business rules, transactions) → `prisma` (data). Routers never touch business rules; services never touch `req`/`res`. Errors are thrown and handled once in `middleware/errors.ts` (Zod → 400, Prisma P2002 → 409, P2003 → 400, P2025 → 404, otherwise 500). Async handlers are wrapped by `asyncHandler`.

## 3. Roles and access

| Area | Public | INTERN | EMPLOYEE | ADMIN |
|---|---|---|---|---|
| Website content, certificate verification, inquiry/contact forms | yes | yes | yes | yes |
| Own profile, applications, enrollment, progress, certificates | | yes | | yes (all) |
| Own published payslips | | | yes | yes (all) |
| Internships, enrollments, attendance, certificates, payslips, employees | | | | yes |
| Inquiries, quotations, contact messages, CMS content, settings | | | | yes |

Registration only ever creates INTERN. ADMIN comes from the seed; EMPLOYEE is created by an admin.

## 4. Data model: 23 tables, 10 enums

Enums: `Role`, `ApplicationStatus`, `EnrollmentStatus`, `InternshipMode`, `InquiryStatus` (NEW, REVIEWING, QUOTATION_SENT, APPROVED, IN_PROGRESS, COMPLETED, CANCELLED, REJECTED), `QuotationStatus`, `PayslipStatus`, `PostStatus`, `NotificationType`, `FileKind`.

| Domain | Tables |
|---|---|
| Identity & platform (6) | User, UserProfile, PasswordResetToken, AuditLog, Notification, FileUpload |
| Internship programme (7) | Mentor, Internship, Application, Enrollment, Attendance, DailyProgress, Certificate |
| HR (2) | Employee, Payslip |
| Sales & enquiries (3) | ServiceInquiry, Quotation, ContactMessage |
| Website CMS (5) | Service, Project, BlogPost, Testimonial, SiteSetting |

Key relations
- User 1–1 UserProfile, 1–1 Employee (employees only); User 1–N Application, Enrollment, Notification, PasswordResetToken.
- Internship 1–N Application, Enrollment. **Application (approved) → Enrollment** is the only path into the programme.
- Enrollment 1–N Attendance, DailyProgress; Enrollment 1–1 Certificate; Certificate N–1 User (issuer, now a real foreign key).
- Employee 1–N Payslip, unique per (employee, month, year).
- ServiceInquiry 1–N Quotation; ServiceInquiry N–1 Service (optional) and N–1 User (assignee).
- Service 1–N Project; Project 1–N Testimonial.
- FileUpload is referenced by Application (resume), Certificate, Payslip and Quotation (PDFs).

Indexing: every foreign key used in a filter has an index; list screens are covered by composite indexes such as `(status, createdAt)` on inquiries and `(isPublished, sortOrder)` on CMS tables. Uniques enforce one application and one enrollment per (user, internship), one attendance and progress row per day, and one certificate per enrollment.

Rules baked into the schema
- Certificates, payslips and quotations are never hard-deleted by cascade from their parents; certificates are revoked (`revoked`, `revokedAt`, `revokedReason`), not deleted.
- Deleting a user cascades profile, applications, enrollments (blocked if a certificate exists), notifications and reset tokens; audit logs, blog posts and inquiry assignments are kept with the user reference set to null.
- No `@@map`: table names stay as `db push` created them, so nothing is renamed or dropped.

## 5. Server folder layout (target)

```
server/
├─ prisma/
│  ├─ schema.prisma
│  ├─ seed.ts
│  └─ migrations/              # added when we move off `db push`
├─ src/
│  ├─ index.ts                 # bootstrap: listen + graceful shutdown
│  ├─ app.ts                   # builds the Express app (testable without listening)
│  ├─ config/env.ts            # zod-validated environment
│  ├─ db.ts                    # shared PrismaClient
│  ├─ http.ts                  # asyncHandler
│  ├─ middleware/
│  │  ├─ auth.ts               # requireAuth, requireRole
│  │  ├─ rateLimit.ts
│  │  └─ errors.ts
│  ├─ modules/
│  │  ├─ auth/                 # register, login, me, password reset
│  │  ├─ internships/          # internships, applications, enrollments, attendance, progress, mentors
│  │  ├─ certificates/         # issue, revoke, public verify
│  │  ├─ hr/                   # employees, payslips
│  │  ├─ inquiries/            # inquiries, quotations, contact messages
│  │  ├─ cms/                  # services, projects, blog, testimonials, settings
│  │  ├─ notifications/
│  │  ├─ files/                # upload/signed-URL handling
│  │  └─ audit/
│  └─ utils/                   # ids, money (Decimal helpers), pagination
└─ tests/
```
Each module holds `router.ts`, `service.ts` and `schemas.ts`.

Today's flat files map onto this as: `auth.ts` → `modules/auth` + `middleware/auth.ts`; `me.ts` → the owning modules; `public.ts` → `modules/certificates` + `modules/inquiries`; `admin.ts` → `modules/certificates` + `modules/hr`.

## 6. Client folder layout (target)

```
client/
├─ index.html · vite.config.ts · package.json
└─ src/
   ├─ main.tsx · App.tsx · routes.tsx
   ├─ api/                     # fetch wrapper, token handling, typed endpoints
   ├─ auth/                    # AuthContext, ProtectedRoute (by role)
   ├─ pages/
   │  ├─ public/               # Home, Services, Projects, Blog, Internships, Verify, Contact
   │  ├─ intern/               # Dashboard, Applications, Progress, Certificates
   │  ├─ employee/             # Payslips
   │  └─ admin/                # Applications, Enrollments, Certificates, Inquiries, Quotations, CMS, HR
   ├─ components/
   └─ lib/
```

## 7. API map by phase

- **Done (Phase 1/2):** register, login, me, health, public certificate verify, inquiries, contact, admin certificate issue, employee create, payslip create, own payslips and certificates.
- **Phase 4 — internship workflow:** internships CRUD, apply, review (approve creates the enrollment), attendance, daily progress, certificate revoke, admin lists.
- **Phase 5 — sales and CMS:** inquiry status workflow and assignment, quotations, contact inbox, services/projects/blog/testimonials/settings, public read endpoints.
- **Phase 6 — platform:** password reset, notifications, file uploads, PDFs (certificates, payslips, quotations), email.

## 8. Cross-cutting rules

- Validation with zod on every input; max body 100 KB; list endpoints are paginated (`take` capped at 100).
- Rate limits: 300 requests / 15 min / IP on `/api`; 20 / 15 min on login and register only.
- Audit every admin write and every login.
- Payslip amounts are accepted as numbers or decimal strings and computed with `Prisma.Decimal`.
- Certificates are issued only by an admin, only for COMPLETED enrollments meeting the attendance threshold.
- Secrets only in environment variables; `JWT_SECRET` at least 32 characters.

## 9. Deployment

Render web service (`render.yaml`, root dir `server`, Node 20) + Neon Postgres + a static site for the client. `start:render` runs `prisma db push`, seeds the admin, then starts the API. Move to `prisma migrate deploy` once the schema stabilises.

## 10. Applying this schema to the existing database

Everything is additive: new tables, new nullable or defaulted columns, one new enum value (`InquiryStatus.REJECTED`) and one new foreign key (`Certificate.issuedById → User.id`). `prisma db push` applies it without data loss. The foreign key fails only if an existing certificate points to a user ID that does not exist.

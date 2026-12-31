# YDS final production audit

31 December 2026 · audit/yds-final-production-readiness

**Release decision — BLOCKED pending operational review.** The audit candidate passes the automated checks below. Main still has unsafe startup behavior and dependency findings. The candidate has not been deployed. Public endpoint responses cannot establish the deployed Git revision.

PASS means verified within the stated scope. FAIL means a confirmed defect. NOT VERIFIED means evidence is incomplete. BLOCKED identifies an access or approval dependency.

## 1. Source and branch inventory — PASS

Fetched all heads. Main was [67660aa7b1f578c318b577020721d377c67c89c0](https://github.com/Nirfan206/YDS-Yasin_Digital_Solutions/commit/67660aa7b1f578c318b577020721d377c67c89c0). GitHub returned 17 merged PRs and zero open. [PR #17](https://github.com/Nirfan206/YDS-Yasin_Digital_Solutions/pull/17) merged at 13:54:30 UTC. The audit branch starts at that commit. No branch was deleted, merged or rewritten.

Of 19 GitHub heads before the audit push, main and the following nine historical heads were reachable from main.

- feature/yds-cinematic-countdown, feature/yds-engineering, feature/yds-global-experience
- feature/yds-motion-experience, feature/yds-newyear-launch-final, feature/yds-premium-motion-system
- feature/yds-prelaunch-admin, revert/yds-prelaunch-admin-access, fix/yds-production-motion-not-playing

Nine other tips were outside main's ancestry. This alone does not indicate outstanding work after squash merges.

- Obsolete testing heads: feature/yds-temporary-launch-testing and feature/yds-render-launch-preview. Do not deploy or remerge. The revert/yds-temporary-launch-testing tip has the same tree as main.
- Historical Academy heads: feature/academy-course-management, feature/academy-payment-lifecycle, feature/yds-academy-p0-security-hardening, feature/yds-academy-payment-lms, fix/academy-fampay-qr-display and fix/academy-supabase-service-access. No changes imported.

## 2. Launch and production observations — PASS

- No temporary flag, preview-testing mode or launch query switch found in main. ExperienceProvider still wraps App. Launch is 2026-12-31T18:30:00.000Z, midnight on 1 January 2027 IST.
- The API supplies Date.now() and no-store. The client uses monotonic elapsed time for display. Crossing zero from an earlier sample requires another server response. Offline and slow-sync tests kept the gate closed until confirmation. A post-launch cold visit preserves the requested URL.
- In Chrome with the device date fixed in 2035, a pre-launch fixture kept gated routes closed. Admin and intern home visits stayed gated. Login, registration, verification and authorized operational routes remain available. The countdown is a presentation gate. Public API content is not confidential. Private data requires backend checks.
- Live read-only observation at API time 2026-12-31T13:59:26.971Z: homepage loaded index-D7BGv7Gf.js, fetched the expected API, showed the clock and 60 active browser animations. The hero was absent as intended. No live midnight test was performed.
- Controlled checks passed for the final second, midnight, gold fireworks, logo, greeting, service sequence, automatic home transition, reduced motion, event scheduling and expiration, refresh, offline recovery and WebGL fallback.

## 3. Browser and motion results — PASS with isolated data

Built the candidate and ran client/routes.test.cjs, experience.test.cjs and motion.test.cjs with Chrome, playwright-core and intercepted API fixtures. No live form writes or production accounts were used.

- Checked 27 public route patterns, six protected patterns and the wildcard before and after launch. Dynamic routes use sample IDs. Checked service aliases, About, Company, Services, Products, Projects, Blog, Internships, Academy, Careers, Contact, Quote, verification, auth and legal pages. Checked unknown-path rendering, not the CDN HTTP status.
- Anonymous /admin, /admin/experience, /ai-workforce, /academy/dashboard, /portal and /apply/:id redirected to login. Student registration, admin denial for students, login/logout, test application, contact acknowledgement, task submission/review, Academy detail, admin event preview/publish and AI visualization passed.
- Checked GSAP registration and scoped cleanup, ScrollTrigger progress, Motion transitions, hover styles, lazy Three.js canvas and mobile SVG fallback. Repeated navigation removed the canvas and restored one instance. No unexpected console errors or missing resources in exercised paths. No confirmed animation defect. The pre-launch screen intentionally prevents homepage mounting.
- Supplemental computed-style samples showed hero opacity 0.32 to 1, navigation underline scale 0 to 1, portfolio mask 100% to 0%, timeline progress 0 to 1, mobile menu opacity 0 to 1 and running AI path offset 0 to -12.8px. Service hover and route transitions passed.
- Layout and reduced-motion checks passed at 320, 390, 768 and 1440 CSS pixels. Keyboard and Escape checks passed. NOT VERIFIED for physical devices, assistive technology, comprehensive WCAG conformance and all possible error responses.

## 4. Server and data

**PASS** — Frontend and backend production builds, Prisma validation and client generation, 57 of 57 backend tests, no skipped tests. Validation used a placeholder local URL. No production migration, reset, seed or schema push was run. Tests cover Academy course content isolation, payment and role checks, task workflows, event scheduling and the three new release regressions.

- Express mounts public, auth, internship, student, admin, Academy, experience and AI routers. JWT verification restricts HS256 and signing uses an eight-hour lifetime. Authentication reloads the active user and role. Registration assigns INTERN. Passwords use bcrypt. Admin and AI routes enforce ADMIN. Student application routes enforce INTERN. These checks are independent of the UI.
- Zod validates inputs. Async handlers forward failures to middleware. Malformed JSON and known database errors have mapped responses. Helmet, explicit comma-separated CORS origins and 15-minute rate limits are configured (300 general, 20 auth, 30 inquiry/contact). JSON limit is 100 KB. Academy upload limit is 20 MB with ownership, size and content-type checks on submissions.
- **PASS** — Public GET /api/health returned 200 with ok true. GET /api/health/db returned 200 with db true, confirming the API's SELECT 1 succeeded at observation time. GET /api/experience returned 200. All three allowed https://yasindigitalsolutions.space as the requesting origin.
- **BLOCKED** — Database schema parity, backups, production user permissions, private storage policies, deployed secrets, worker settings and actual payment/upload workflows require authorized environment access. No versioned Prisma migration files were found. A healthy connection does not prove schema compatibility. Verify existing tables and initial administrator before rollout.

## 5. Confirmed high-priority findings

**FAIL on main → PASS on audit branch**

1. Render startup invoked Prisma schema synchronization and seeding on every restart. The script now runs only node dist/index.js. A regression test checks the command. This does not disable ordinary application or worker activity. Existing services using a dashboard override require separate verification.
2. Initial npm audit reported four client entries (one critical, one high, two moderate) and one high server entry. Patched Vite to 6.4.6, react-router-dom to 7.18.8 and Zod to 4.6.7 with updated lockfiles. Repeat npm audit reported zero known vulnerabilities for both trees. Vite's development-server advisory does not establish compromise of static hosting.
3. Zod 4 compatibility required explicit string keys for price records, pre-transform zero defaults for decimal payslip components and removal of creation defaults for omitted PATCH fields. The first server compile caught the decimal incompatibility. The corrected build and regression tests passed. Stage real Academy, payroll, CMS and internship edits before rollout because these are major dependency changes.

Advisories reviewed include [Vite](https://github.com/advisories/GHSA-p4f5-76q4-ffq7), [launch-editor](https://github.com/advisories/GHSA-587h-7wmj-h5pm), [React Router](https://github.com/advisories/GHSA-x8j4-g9rr-8j87) and [Zod](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5).

**PASS within limited scope** — Only example environment files tracked. Pattern checks found no private-key headers, common GitHub/AWS token patterns or credential-bearing PostgreSQL URLs. This is not a full historical or provider secret scan. Review browser token storage and server log redaction separately. No secrets are included here.

## 6. Render and performance

- **PASS for repository configuration** — render.yaml specifies server and client roots, npm install && npm run build, API npm run start:render, /api/health, static dist and SPA rewrite. Client VITE_API_URL should be https://yasin-digital-solutions-5qr2.onrender.com. Server requires DATABASE_URL, JWT_SECRET and CLIENT_ORIGIN, with PORT supplied by hosting. Review MIN_ATTENDANCE_PERCENT, ACADEMY_SUPABASE_URL and ACADEMY_SUPABASE_SERVICE_ROLE_KEY separately. ADMIN_EMAIL and ADMIN_PASSWORD belong to separate provisioning. Keep privileged values off the client.
- **NOT VERIFIED** — The Blueprint does not pin the production branch. Confirm main, deployed SHA, start override, build logs, actual Node version, complete CORS list and environment settings for both existing services in Render. No dashboard or logs were available. No service, domain, environment or deployment changes were made.
- **NOT VERIFIED for production performance budgets** — Candidate entry 558.88 kB (191.14 gzip), lazy Network chunk 829.65 kB (222.92 gzip), logo 26,204 bytes. Vite warned about chunks over 500 kB. Chrome counted 67 frame callbacks in 1.1 seconds, not a real-device FPS guarantee. Reduced motion and narrow screens avoid large-scene rendering. Clock ticks are scheduled, with hidden-tab suspension. No full React profiler, real-user loading data or CMS image inventory was available.
- Recommendations before further work: profile slow mobile connections, inspect responsive images and split heavy code only after measuring. Review Node runtime support and use lockfile-based installs in staging. The Blueprint specifies Node 20 for the server. Verification used Node 22 for application commands. Dependency installation emitted an engine warning from the host npm runtime on Node 24.

## 7. Files and release conditions

- client/package.json, client/package-lock.json, client/routes.test.cjs
- server/package.json, server/package-lock.json, server/src/patch.ts, server/src/academy.ts, server/src/admin.ts, server/src/cms.ts, server/src/internships.ts, server/test/release.test.ts
- README.md, docs/ARCHITECTURE.md, docs/ENGINEERING.md, docs/EXPERIENCE.md, docs/FINAL-PRODUCTION-AUDIT.md

**BLOCKED for production sign-off.** Review the branch, verify both Render services and schema readiness, exercise authenticated writes only against isolated staging data and confirm rollback readiness before authorizing release. No paid resources were added. No automatic merge or deployment is authorized by this audit.

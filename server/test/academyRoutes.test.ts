import test from "node:test";
import assert from "node:assert/strict";
import express, { RequestHandler } from "express";
import { createAcademyRouters } from "../src/academy";
import { createAdminCertificateHandler } from "../src/admin";
import { createInternshipRouters } from "../src/internships";
import { createPublicRouter } from "../src/public";
import { requireRole } from "../src/auth";
import { createAcademySupabaseClient } from "../src/academySupabase";

const studentId = "student-1";
const otherStudentId = "student-2";
const adminId = "admin-1";
const uuid = "11111111-1111-4111-8111-111111111111";
const course = { id: "course-1", title: "Secure Course", slug: "secure-course", description: "Public course description", category: "Security", price: 500, published: true, created_at: "2026-01-01T00:00:00Z", thumbnail_key: `academy/thumbnail/${adminId}/${uuid}` };
const lesson = {
  id: "lesson-1", title: "Paid lesson", kind: "assignment", body: "PRIVATE LESSON BODY", material_key: `academy/material/${adminId}/${uuid}`,
  video_url: "https://private.example/video.mp4", position: 1, duration_seconds: 60, time_limit_seconds: 0,
  quiz: [{ question: "Protected question", options: ["A", "B"], answer: 1 }], module: { course_id: course.id },
};

type FakeState = {
  activeStudents: Set<string>;
  activeInternshipStudents: Set<string>;
  paymentStatus: "pending" | "rejected" | "approved";
  famPayQrKey: string | null;
  payments: any[];
  rpcFailure: boolean;
  legacyClaimedBy: string | null;
  objectInfo: { contentType: string; size: number } | null;
  enrollmentWrites: number;
  legacyEnrollmentWrites: number;
  notificationWrites: number;
  storageWrites: number;
  objectInfoReads: number;
  payment: any;
  taskSubmissions: any[];
  certificateEligible: boolean;
  certificates: any[];
  courseRecord: any;
  moduleRecord: any;
  lessonRecord: any;
  moduleOrder: string[];
  lessonOrder: string[];
  protectedLearningHistory: boolean;
};

function makeFixture() {
  const initialPayment = { id: "payment-1", student_id: studentId, item_type: "course", item_id: course.id, amount: 500, status: "pending", transaction_reference: "UPI-12345", created_at: "2026-01-01T00:00:00Z", reviewed_at: null };
  const state: FakeState = {
    activeStudents: new Set(), activeInternshipStudents: new Set(), paymentStatus: "pending", enrollmentWrites: 0, legacyEnrollmentWrites: 0, notificationWrites: 0, storageWrites: 0, objectInfoReads: 0,
    payment: initialPayment, payments: [initialPayment], famPayQrKey: null, rpcFailure: false, legacyClaimedBy: null,
    objectInfo: { contentType: "application/pdf", size: 128 },
    taskSubmissions: [], certificateEligible: false, certificates: [],
    courseRecord: { ...course, learning_objectives: [], difficulty: "beginner", estimated_duration_minutes: 0, archived_at: null },
    moduleRecord: { id: "module-1", course_id: course.id, title: "Module title", description: "Module description", position: 0, estimated_duration_minutes: 0, published: true, archived_at: null, lessons: [{ ...lesson, prerequisites: [], is_required: true, published: true, archived_at: null }] },
    lessonRecord: { ...lesson, module_id: "module-1", position: 0, prerequisites: [], description: "Lesson summary", is_required: true, published: true, archived_at: null },
    moduleOrder: [], lessonOrder: [], protectedLearningHistory: false,
  };

  const request: typeof fetch = async (input, init) => {
    const parsed = new URL(String(input));
    const method = String(init?.method || "GET").toUpperCase();
    const path = parsed.pathname;
    const respond = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

    if (path.startsWith("/rest/v1/")) {
      const table = path.slice("/rest/v1/".length);
      const query = parsed.search;
      if (table === "rpc/academy_review_payment" && method === "POST") {
        if (state.rpcFailure) return respond({ message: "review RPC unavailable" }, 500);
        const input = JSON.parse(String(init?.body));
        const payment = state.payments.find((row) => row.id === input.p_payment_id && row.status === "pending");
        if (!payment) return respond([]);
        if (payment.item_type === "internship" && payment.item_id === "legacy-internship-1" && input.p_status === "approved" && state.legacyClaimedBy !== input.p_reviewed_by) return respond([]);
        payment.status = input.p_status;
        payment.reviewed_by = input.p_reviewed_by;
        payment.reviewed_at = "2026-02-01T00:00:00Z";
        payment.rejection_reason = input.p_status === "rejected" ? input.p_rejection_reason : null;
        state.legacyClaimedBy = null;
        state.payment = payment;
        state.paymentStatus = payment.status;
        if (input.p_status === "approved" && payment.item_type === "course") {
          state.enrollmentWrites++;
          state.activeStudents.add(payment.student_id);
        }
        if (input.p_status === "approved" && payment.item_type === "internship" && payment.item_id === "batch-1") state.activeInternshipStudents.add(payment.student_id);
        return respond([payment]);
      }
      if (table === "rpc/academy_claim_legacy_payment_approval" && method === "POST") {
        const input = JSON.parse(String(init?.body));
        const payment = state.payments.find((row) => row.id === input.p_payment_id && row.status === "pending" && row.item_type === "internship" && row.item_id === "legacy-internship-1");
        if (!payment || state.legacyClaimedBy) return respond([]);
        state.legacyClaimedBy = input.p_reviewed_by;
        return respond([payment]);
      }
      if (table === "rpc/academy_release_legacy_payment_claim" && method === "POST") {
        const input = JSON.parse(String(init?.body));
        if (state.legacyClaimedBy === input.p_reviewed_by) state.legacyClaimedBy = null;
        return respond(null);
      }
      if (table === "rpc/academy_reorder_modules" && method === "POST") { state.moduleOrder = JSON.parse(String(init?.body)).p_module_ids; return respond(null); }
      if (table === "rpc/academy_reorder_lessons" && method === "POST") { state.lessonOrder = JSON.parse(String(init?.body)).p_lesson_ids; return respond(null); }
      if (table === "academy_courses" && method === "GET") { const requestedId = new URLSearchParams(query).get("id")?.replace(/^eq\./, ""); if (query.includes("modules:academy_modules")) return respond([{ ...state.courseRecord, modules: [{ id: "module-later", position: 8, lessons: [{ id: "lesson-later", position: 5 }, { id: "lesson-first", position: 1 }] }, { id: "module-first", position: 1, lessons: [{ id: "lesson-first", position: 1 }] }] }]); return respond(!requestedId || requestedId === state.courseRecord.id || requestedId === course.id ? [state.courseRecord] : []); }
      if (table === "academy_courses" && method === "POST") { state.courseRecord = { ...state.courseRecord, ...JSON.parse(String(init?.body)), id: "course-new" }; return respond([state.courseRecord], 201); }
      if (table === "academy_courses" && method === "PATCH") { Object.assign(state.courseRecord, JSON.parse(String(init?.body))); return respond([state.courseRecord]); }
      if (table === "academy_modules" && method === "GET") { const params = new URLSearchParams(query); const requestedId = params.get("id")?.replace(/^eq\./, ""); const requestedCourse = params.get("course_id")?.replace(/^eq\./, ""); return respond((!requestedId || requestedId === state.moduleRecord.id) && (!requestedCourse || requestedCourse === state.courseRecord.id || requestedCourse === course.id) ? [state.moduleRecord] : []); }
      if (table === "academy_modules" && method === "POST") { state.moduleRecord = { ...state.moduleRecord, ...JSON.parse(String(init?.body)), id: "module-new" }; return respond([state.moduleRecord], 201); }
      if (table === "academy_modules" && method === "PATCH") { Object.assign(state.moduleRecord, JSON.parse(String(init?.body))); return respond([state.moduleRecord]); }
      if (table === "academy_lessons" && method === "POST") { state.lessonRecord = { ...state.lessonRecord, ...JSON.parse(String(init?.body)), id: "lesson-new" }; return respond([state.lessonRecord], 201); }
      if (table === "academy_lessons" && method === "PATCH") { Object.assign(state.lessonRecord, JSON.parse(String(init?.body))); return respond([state.lessonRecord]); }
      if (table === "academy_lessons" && method === "GET") {
        if (query.includes("prerequisites=cs.")) return respond([]);
        const params = new URLSearchParams(query); const requestedId = params.get("id")?.replace(/^eq\./, ""); const requestedModule = params.get("module_id")?.replace(/^eq\./, "");
        if (requestedId && requestedId !== state.lessonRecord.id && requestedId !== lesson.id) return respond([]);
        if (requestedModule && requestedModule !== state.moduleRecord.id) return respond([]);
        return respond([{ ...state.lessonRecord, ...lesson, module: { course_id: course.id, published: true, archived_at: null } }]);
      }
      if (table === "academy_progress" && method === "GET") return respond(state.protectedLearningHistory ? [{ id: "progress-1" }] : []);
      if (table === "academy_test_attempts" && method === "GET") return respond([]);
      if (table === "academy_lesson_submissions" && method === "GET") return respond([]);
      if (table === "academy_enrollments" && method === "GET") {
        const owner = /student_id=eq\.([^&]+)/.exec(query)?.[1];
        if (query.includes("course:academy_courses")) return respond(owner && state.activeStudents.has(decodeURIComponent(owner)) ? [{ id: "enrollment-1", student_id: decodeURIComponent(owner), course_id: course.id, status: "active", created_at: "2026-01-01T00:00:00Z", course }] : []);
        return respond(owner && state.paymentStatus === "approved" && state.activeStudents.has(decodeURIComponent(owner)) ? [{ id: "enrollment-1" }] : []);
      }
      if (table === "academy_enrollments" && method === "POST") {
        state.enrollmentWrites++;
        const enrollment = JSON.parse(String(init?.body));
        state.activeStudents.add(enrollment.student_id);
        return respond([]);
      }
      if (table === "academy_payments" && method === "GET") {
        let rows = [...state.payments];
        const params = new URLSearchParams(query);
        const owner = params.get("student_id")?.replace(/^eq\./, "");
        const status = params.get("status");
        if (owner) rows = rows.filter((row) => row.student_id === decodeURIComponent(owner));
        if (status?.startsWith("eq.")) rows = rows.filter((row) => row.status === status.slice(3));
        if (status?.startsWith("in.")) {
          const allowed = status.slice(3).replace(/[()]/g, "").split(",");
          rows = rows.filter((row) => allowed.includes(row.status));
        }
        rows.sort((left, right) => String(right.created_at).localeCompare(String(left.created_at)));
        return respond(rows);
      }
      if (table === "academy_payments" && method === "PATCH") {
        state.payment = { ...state.payment, ...JSON.parse(String(init?.body)) };
        state.paymentStatus = state.payment.status;
        const index = state.payments.findIndex((row) => row.id === state.payment.id);
        if (index >= 0) state.payments[index] = state.payment;
        return respond([state.payment]);
      }
      if (table === "academy_payments" && method === "POST") {
        const body = JSON.parse(String(init?.body));
        if (state.payments.some((row) => row.transaction_reference === body.transaction_reference)) return respond({ message: "duplicate transaction reference" }, 409);
        if (state.payments.some((row) => row.student_id === body.student_id && row.item_type === body.item_type && row.item_id === body.item_id && row.status === "pending")) return respond({ message: "pending payment exists" }, 409);
        const row = { ...body, id: `payment-${state.payments.length + 1}`, created_at: "2026-02-01T00:00:00Z", reviewed_at: null };
        state.payments.push(row);
        state.payment = row;
        return respond([row], 201);
      }
      if (table === "academy_settings" && method === "GET") return respond([{ payment_amount_fampay_qr: 500, fam_pay_qr_key: state.famPayQrKey }]);
      if (table === "academy_lesson_submissions" && method === "POST") return respond([{ id: "submission-1", ...JSON.parse(String(init?.body)) }], 201);
      if (table === "academy_internship_tasks" && method === "GET") {
        const taskId = new URLSearchParams(query).get("id")?.replace(/^eq\./, "");
        return respond(taskId === "task-1" || taskId === "task-2" ? [{ id: taskId, batch_id: "batch-1", title: taskId }] : []);
      }
      if (table === "academy_internship_batches" && method === "GET") {
        const batchId = new URLSearchParams(query).get("id")?.replace(/^eq\./, "");
        return respond(batchId === "batch-1" ? [{ id: "batch-1", title: "Internship Batch", price: 500, published: true, duration_days: 30 }] : []);
      }
      if (table === "academy_internship_enrollments" && method === "GET") {
        const owner = new URLSearchParams(query).get("student_id")?.replace(/^eq\./, "");
        return respond(owner && state.activeInternshipStudents.has(decodeURIComponent(owner)) ? [{ id: "intern-enrollment-1" }] : []);
      }
      if (table === "academy_submissions" && method === "POST") {
        const row = { id: `task-submission-${state.taskSubmissions.length + 1}`, ...JSON.parse(String(init?.body)) };
        state.taskSubmissions.push(row);
        return respond([row], 201);
      }
      if (table === "academy_submissions" && method === "PATCH") {
        const target = new URLSearchParams(query).get("id")?.replace(/^eq\./, "");
        const row = state.taskSubmissions.find((submission) => submission.id === target);
        if (!row) return respond([]);
        Object.assign(row, JSON.parse(String(init?.body)));
        return respond([row]);
      }
      if (table === "academy_completion_eligibility" && method === "GET") {
        const allRequiredApproved = ["task-1", "task-2"].every((taskId) => state.taskSubmissions.some((submission) => submission.task_id === taskId && submission.approved));
        return respond(state.certificateEligible && allRequiredApproved ? [{ student_id: studentId, item_type: "internship", item_id: "batch-1", item_title: "Internship Batch", eligible: true }] : []);
      }
      if (table === "academy_certificates" && method === "GET") {
        const params = new URLSearchParams(query);
        const certificateNumber = params.get("certificate_number")?.replace(/^eq\./, "");
        const owner = params.get("student_id")?.replace(/^eq\./, "");
        const itemType = params.get("item_type")?.replace(/^eq\./, "");
        const itemId = params.get("item_id")?.replace(/^eq\./, "");
        return respond(state.certificates.filter((certificate) => (!certificateNumber || certificate.certificate_number === decodeURIComponent(certificateNumber)) && (!owner || certificate.student_id === decodeURIComponent(owner)) && (!itemType || certificate.item_type === itemType) && (!itemId || certificate.item_id === decodeURIComponent(itemId)) && (!query.includes("revoked=eq.false") || !certificate.revoked)));
      }
      if (table === "academy_certificates" && method === "POST") {
        const row = { id: `certificate-${state.certificates.length + 1}`, issued_at: "2026-01-01T00:00:00Z", revoked: false, ...JSON.parse(String(init?.body)) };
        if (state.certificates.some((certificate) => certificate.student_id === row.student_id && certificate.item_type === row.item_type && certificate.item_id === row.item_id && !certificate.revoked)) return respond({ message: "Duplicate active certificate" }, 409);
        state.certificates.push(row);
        return respond([row], 201);
      }
      return respond([]);
    }

    if (path.includes("/storage/v1/object/info/")) {
      state.objectInfoReads++;
      return state.objectInfo ? respond(state.objectInfo) : respond({ message: "Object not found" }, 404);
    }
    if (path.includes("/storage/v1/object/academy-private/") && method === "HEAD") return new Response(null, { status: 200 });
    if (path.includes("/storage/v1/object/sign/")) return respond({ signedURL: "/object/sign/private-test" });
    if (path.includes("/storage/v1/object/academy-private/") && method === "POST") {
      state.storageWrites++;
      return respond({ Key: parsed.pathname });
    }
    return respond({ message: `Unexpected mocked request: ${method} ${path}` }, 500);
  };

  const supabase = createAcademySupabaseClient("https://academy-test.supabase.co", "sb_secret_integration_test", request);
  const authenticate: RequestHandler = (req: any, res, next) => {
    const token = req.header("authorization")?.replace(/^Bearer\s+/i, "");
    if (!token) return res.status(401).json({ error: "Login required" });
    const [role, id] = token.split(":");
    if (!id || !["INTERN", "ADMIN", "EMPLOYEE"].includes(role)) return res.status(401).json({ error: "Invalid test identity" });
    req.user = { id, role };
    next();
  };
  const legacyEnrollmentIds = new Set<string>();
  const legacyInternship = { id: "legacy-internship-1", title: "Legacy YDS Internship", isPublished: true, seats: 0, durationMonths: 3 };
  const prismaClient: any = {
    userProfile: { findUnique: async () => ({ fullName: "Test Student" }) },
    internship: { findFirst: async ({ where }: any) => where.id === legacyInternship.id && (!where.isPublished || legacyInternship.isPublished) ? legacyInternship : null },
    enrollment: {
      findUnique: async ({ where }: any) => legacyEnrollmentIds.has(`${where.userId_internshipId.userId}:${where.userId_internshipId.internshipId}`) ? { id: "legacy-enrollment-1" } : null,
      count: async () => legacyEnrollmentIds.size,
    },
    $transaction: async (fn: any) => fn({
      application: { upsert: async () => ({ id: "legacy-application-1" }) },
      enrollment: {
        findUnique: async ({ where }: any) => legacyEnrollmentIds.has(`${where.userId_internshipId.userId}:${where.userId_internshipId.internshipId}`) ? { id: "legacy-enrollment-1" } : null,
        count: async () => legacyEnrollmentIds.size,
        create: async ({ data }: any) => { legacyEnrollmentIds.add(`${data.userId}:${data.internshipId}`); state.legacyEnrollmentWrites++; return { id: "legacy-enrollment-1" }; },
      },
      notification: { create: async () => { state.notificationWrites++; return { id: "notification-1" }; } },
    }),
  };
  const routers = createAcademyRouters({ supabase, authenticate: authenticate as any, url: "https://academy-test.supabase.co", prismaClient: prismaClient as any });
  const app = express();
  app.use(express.json());
  app.use("/api/academy/upload", express.raw({ type: ["image/*", "application/pdf", "video/*", "text/plain", "application/zip"], limit: "20mb" }));
  app.use("/api/admin/academy", routers.academyAdminRouter);
  app.use("/api/academy", routers.academyRouter);
  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(err.status || 500).json({ error: err.type === "entity.too.large" ? "Upload too large" : err.message || "Test server error" });
  });

  const server = app.listen(0);
  const ready = new Promise<void>((resolve) => server.once("listening", resolve));
  const base = async () => {
    await ready;
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Test HTTP server did not bind a TCP port");
    return `http://127.0.0.1:${address.port}`;
  };
  const call = async (path: string, options: { role?: string; userId?: string; method?: string; body?: unknown; raw?: Uint8Array; contentType?: string } = {}) => {
    const headers = new Headers();
    if (options.role && options.userId) headers.set("Authorization", `Bearer ${options.role}:${options.userId}`);
    if (options.raw) headers.set("Content-Type", options.contentType || "application/octet-stream");
    else if (options.body !== undefined) headers.set("Content-Type", "application/json");
    return fetch(`${await base()}${path}`, { method: options.method || "GET", headers, body: options.raw || (options.body === undefined ? undefined : JSON.stringify(options.body)) });
  };
  const close = () => new Promise<void>((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
  return { call, close, state };
}

function makeLegacyFixture() {
  const internship = { id: "legacy-internship-1", title: "Legacy YDS Internship", isPublished: true, durationMonths: 3, mode: "ONLINE", seats: 0 };
  const legacyCertificateId = "YDS-2026-ABCD1234";
  const state = { paid: false };
  const enrollment: any = { id: "legacy-enrollment-1", userId: studentId, internshipId: internship.id, status: "COMPLETED", startDate: new Date("2026-01-01T00:00:00Z"), endDate: new Date("2026-03-31T00:00:00Z"), attendance: [{ present: true }, { present: true }], certificate: null, user: { profile: { fullName: "Test Student" } }, internship };
  let certificate: any = { id: "legacy-cert-1", certificateId: legacyCertificateId, issuedAt: new Date("2026-04-01T00:00:00Z"), revoked: false, enrollment };
  const prismaClient: any = {
    internship: {
      findMany: async () => [internship],
      findFirst: async ({ where }: any) => where.id === internship.id && where.isPublished ? internship : null,
    },
    application: { create: async ({ data }: any) => ({ id: "legacy-application-1", status: "PENDING", ...data }) },
    enrollment: { findUnique: async () => enrollment },
    certificate: {
      findUnique: async ({ where }: any) => where.certificateId === certificate.certificateId ? certificate : null,
      create: async ({ data }: any) => {
        const issued = { id: "legacy-cert-1", ...data, issuedAt: new Date("2026-04-01T00:00:00Z"), revoked: false };
        certificate = { ...issued, enrollment: { ...enrollment, certificate: null } };
        enrollment.certificate = issued;
        return issued;
      },
    },
    notification: { create: async ({ data }: any) => ({ id: "notification-1", ...data }) },
    siteSetting: { findMany: async () => [] },
  };
  const routers = createInternshipRouters({ prismaClient, paymentVerified: async () => state.paid, auditWriter: async () => undefined });
  const publicApi = createPublicRouter({ prismaClient, siteUrl: "https://yds-test.example" });
  const auth: RequestHandler = (req: any, res, next) => {
    const token = req.header("authorization")?.replace(/^Bearer\s+/i, "");
    if (!token) return res.status(401).json({ error: "Login required" });
    const [role, id] = token.split(":");
    req.user = { id, role };
    next();
  };
  const issueCertificate = createAdminCertificateHandler({ prismaClient, auditWriter: async () => undefined });
  const app = express();
  app.use(express.json());
  app.use("/api", publicApi);
  app.use("/api", routers.publicInternships);
  app.use("/api/me", auth, routers.internMe);
  app.post("/api/admin/certificates", auth, requireRole("ADMIN"), issueCertificate);
  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => res.status(err.status || 500).json({ error: err.message || "Test server error" }));
  const server = app.listen(0);
  const ready = new Promise<void>((resolve) => server.once("listening", resolve));
  const call = async (path: string, options: { role?: string; userId?: string; method?: string; body?: unknown } = {}) => {
    await ready;
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Legacy test server did not bind a TCP port");
    const headers = new Headers();
    if (options.role && options.userId) headers.set("Authorization", `Bearer ${options.role}:${options.userId}`);
    if (options.body !== undefined) headers.set("Content-Type", "application/json");
    return fetch(`http://127.0.0.1:${address.port}${path}`, { method: options.method || "GET", headers, body: options.body === undefined ? undefined : JSON.stringify(options.body) });
  };
  const close = () => new Promise<void>((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
  return { call, close, enrollment, legacyCertificateId, state };
}

test("HTTP: public course detail omits lesson body, video, private key and quiz data", async (t) => {
  const f = makeFixture(); t.after(f.close);
  const response = await f.call(`/api/academy/courses/${course.id}`);
  assert.equal(response.status, 200);
  const payload = await response.json() as any;
  assert.equal(payload.title, course.title);
  assert.equal(payload.modules[0].lessons[0].title, lesson.title);
  const serialized = JSON.stringify(payload);
  for (const secret of [lesson.body, lesson.video_url, lesson.material_key, "Protected question", '"answer"']) assert.equal(serialized.includes(secret), false, `public response exposed ${secret}`);
});

test("HTTP: payment info returns an absolute Academy Storage QR URL and handles missing configuration", async (t) => {
  const f = makeFixture(); t.after(f.close);
  const missing = await f.call(`/api/academy/payment-info?item_type=course&item_id=${course.id}`);
  assert.equal(missing.status, 200);
  assert.equal((await missing.json() as any).qr_url, null);

  f.state.famPayQrKey = `academy/qr/${adminId}/${uuid}`;
  const configured = await f.call(`/api/academy/payment-info?item_type=course&item_id=${course.id}`);
  assert.equal(configured.status, 200);
  const payload = await configured.json() as any;
  assert.equal(payload.amount, course.price);
  assert.equal(payload.qr_url, "https://academy-test.supabase.co/storage/v1/object/sign/private-test");
});

test("HTTP: payment submission creates pending history without exposing the private proof key", async (t) => {
  const f = makeFixture(); t.after(f.close);
  f.state.payments.length = 0;
  const response = await f.call("/api/academy/payments", { role: "INTERN", userId: studentId, method: "POST", body: { item_type: "course", item_id: course.id, transaction_reference: "UPI-NEW-100", proof_key: `academy/proof/${studentId}/${uuid}` } });
  assert.equal(response.status, 201);
  const submitted = await response.json() as any;
  assert.equal(submitted.status, "pending");
  assert.equal(submitted.amount, course.price);
  assert.equal("proof_key" in submitted, false);

  const dashboard = await f.call("/api/academy/me", { role: "INTERN", userId: studentId });
  const result = await dashboard.json() as any;
  assert.equal(dashboard.status, 200);
  assert.equal(result.payments[0].status, "pending");
  assert.equal(result.payments[0].transaction_reference, "UPI-NEW-100");
  assert.equal(result.payments[0].item_title, course.title);
  assert.equal(result.payment_summary.pending_count, 1);
  assert.equal(result.payment_summary.approved_amount, 0);
  assert.equal("proof_key" in result.payments[0], false);
});

test("HTTP: pending payment blocks another submission, but rejected history allows a new attempt", async (t) => {
  const f = makeFixture(); t.after(f.close);
  const body = { item_type: "course", item_id: course.id, transaction_reference: "UPI-NEW-200", proof_key: `academy/proof/${studentId}/${uuid}` };
  const duplicate = await f.call("/api/academy/payments", { role: "INTERN", userId: studentId, method: "POST", body });
  assert.equal(duplicate.status, 409);

  f.state.payment.status = "rejected";
  f.state.payment.rejection_reason = "Screenshot did not match the transaction";
  f.state.payment.reviewed_at = "2026-02-01T00:00:00Z";
  const retry = await f.call("/api/academy/payments", { role: "INTERN", userId: studentId, method: "POST", body });
  assert.equal(retry.status, 201);
  const history = await f.call("/api/academy/me", { role: "INTERN", userId: studentId });
  const rows = (await history.json() as any).payments;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].status, "pending");
  assert.equal(rows[1].status, "rejected");
  assert.equal(rows[1].rejection_reason, "Screenshot did not match the transaction");
});

test("HTTP: payment history is scoped to the authenticated student and totals only approved amounts", async (t) => {
  const f = makeFixture(); t.after(f.close);
  f.state.payments.push(
    { id: "payment-approved", student_id: studentId, item_type: "course", item_id: course.id, amount: 499, status: "approved", transaction_reference: "UPI-APPROVED-1", created_at: "2026-02-03T00:00:00Z", reviewed_at: "2026-02-04T00:00:00Z" },
    { id: "payment-rejected", student_id: studentId, item_type: "course", item_id: course.id, amount: 300, status: "rejected", transaction_reference: "UPI-REJECTED-1", created_at: "2026-02-02T00:00:00Z", reviewed_at: "2026-02-02T12:00:00Z", rejection_reason: "Invalid reference" },
    { id: "payment-other-student", student_id: otherStudentId, item_type: "course", item_id: course.id, amount: 900, status: "approved", transaction_reference: "UPI-OTHER-1", created_at: "2026-02-05T00:00:00Z", reviewed_at: "2026-02-05T12:00:00Z" },
  );
  const response = await f.call("/api/academy/me", { role: "INTERN", userId: studentId });
  const result = await response.json() as any;
  assert.equal(response.status, 200);
  assert.equal(result.payments.length, 3);
  assert.equal(result.payments.some((payment: any) => payment.student_id === otherStudentId || payment.transaction_reference === "UPI-OTHER-1"), false);
  assert.equal(result.payment_summary.pending_count, 1);
  assert.equal(result.payment_summary.approved_count, 1);
  assert.equal(result.payment_summary.rejected_count, 1);
  assert.equal(result.payment_summary.approved_amount, 499);
  assert.equal(result.payments[0].created_at, "2026-02-03T00:00:00Z");
});

test("HTTP: admin payment history filters statuses and records rejection with a reason", async (t) => {
  const f = makeFixture(); t.after(f.close);
  const denied = await f.call("/api/admin/academy/payments?status=all", { role: "INTERN", userId: studentId });
  assert.equal(denied.status, 403);
  const missingReason = await f.call("/api/admin/academy/payments/payment-1", { role: "ADMIN", userId: adminId, method: "PATCH", body: { status: "rejected" } });
  assert.equal(missingReason.status, 422);
  const rejected = await f.call("/api/admin/academy/payments/payment-1", { role: "ADMIN", userId: adminId, method: "PATCH", body: { status: "rejected", rejection_reason: "Reference not found" } });
  assert.equal(rejected.status, 200);
  assert.equal((await rejected.json() as any).rejection_reason, "Reference not found");
  const all = await f.call("/api/admin/academy/payments?status=all", { role: "ADMIN", userId: adminId });
  assert.equal(all.status, 200);
  assert.equal((await all.json() as any[])[0].status, "rejected");
  assert.equal(f.state.enrollmentWrites, 0);
});

test("HTTP: Academy internship payment approval activates the matching batch enrollment", async (t) => {
  const f = makeFixture(); t.after(f.close);
  f.state.payment.item_type = "internship";
  f.state.payment.item_id = "batch-1";
  const response = await f.call("/api/admin/academy/payments/payment-1", { role: "ADMIN", userId: adminId, method: "PATCH", body: { status: "approved" } });
  assert.equal(response.status, 200);
  assert.equal(f.state.activeInternshipStudents.has(studentId), true);
  assert.equal(f.state.payment.status, "approved");
});

test("HTTP: legacy YDS internship payment sync is transactional and retry-safe", async (t) => {
  const f = makeFixture(); t.after(f.close);
  f.state.payment.item_type = "internship";
  f.state.payment.item_id = "legacy-internship-1";
  const first = await f.call("/api/admin/academy/payments/payment-1", { role: "ADMIN", userId: adminId, method: "PATCH", body: { status: "approved" } });
  assert.equal(first.status, 200);
  assert.equal(f.state.payment.status, "approved");
  assert.equal(f.state.legacyEnrollmentWrites, 1);
  assert.equal(f.state.notificationWrites, 1);
  const repeated = await f.call("/api/admin/academy/payments/payment-1", { role: "ADMIN", userId: adminId, method: "PATCH", body: { status: "approved" } });
  assert.equal(repeated.status, 404);
  assert.equal(f.state.legacyEnrollmentWrites, 1);
  assert.equal(f.state.notificationWrites, 1);
});

test("HTTP: legacy payment approval claim is released after a failed finalization", async (t) => {
  const f = makeFixture(); t.after(f.close);
  f.state.payment.item_type = "internship";
  f.state.payment.item_id = "legacy-internship-1";
  f.state.rpcFailure = true;
  const failed = await f.call("/api/admin/academy/payments/payment-1", { role: "ADMIN", userId: adminId, method: "PATCH", body: { status: "approved" } });
  assert.equal(failed.status, 500);
  assert.equal(f.state.payment.status, "pending");
  assert.equal(f.state.legacyClaimedBy, null);

  f.state.rpcFailure = false;
  const retried = await f.call("/api/admin/academy/payments/payment-1", { role: "ADMIN", userId: adminId, method: "PATCH", body: { status: "approved" } });
  assert.equal(retried.status, 200);
  assert.equal(f.state.payment.status, "approved");
  assert.equal(f.state.legacyEnrollmentWrites, 1);
});

test("HTTP: Academy review failure leaves payment pending and enrollment inactive", async (t) => {
  const f = makeFixture(); t.after(f.close);
  f.state.rpcFailure = true;
  const response = await f.call("/api/admin/academy/payments/payment-1", { role: "ADMIN", userId: adminId, method: "PATCH", body: { status: "approved" } });
  assert.equal(response.status, 500);
  assert.equal(f.state.payment.status, "pending");
  assert.equal(f.state.enrollmentWrites, 0);
  assert.equal(f.state.activeStudents.has(studentId), false);
});

test("HTTP: unauthenticated students and pending/rejected payments cannot read a full lesson", async (t) => {
  const f = makeFixture(); t.after(f.close);
  const unauthenticated = await f.call(`/api/academy/lessons/${lesson.id}`);
  assert.equal(unauthenticated.status, 401);
  for (const status of ["pending", "rejected"] as const) {
    f.state.paymentStatus = status;
    const response = await f.call(`/api/academy/lessons/${lesson.id}`, { role: "INTERN", userId: studentId });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: "Active enrollment required" });
  }
});

test("HTTP: active students read their own lesson with answer keys stripped", async (t) => {
  const f = makeFixture(); t.after(f.close);
  f.state.paymentStatus = "approved";
  f.state.activeStudents.add(studentId);
  const response = await f.call(`/api/academy/lessons/${lesson.id}`, { role: "INTERN", userId: studentId });
  assert.equal(response.status, 200);
  const payload = await response.json() as any;
  assert.equal(payload.body, lesson.body);
  assert.equal(payload.video_url, lesson.video_url);
  assert.equal(payload.material_url, "/object/sign/private-test");
  assert.equal(payload.quiz[0].question, "Protected question");
  assert.equal("answer" in payload.quiz[0], false);
});

test("HTTP: admins can read full course content and create courses; non-admins are denied", async (t) => {
  const f = makeFixture(); t.after(f.close);
  const student = await f.call("/api/admin/academy/courses", { role: "INTERN", userId: studentId });
  assert.equal(student.status, 403);
  const lessonResponse = await f.call(`/api/academy/lessons/${lesson.id}`, { role: "ADMIN", userId: adminId });
  assert.equal(lessonResponse.status, 200);
  assert.equal((await lessonResponse.json() as any).quiz[0].answer, 1);
  const create = await f.call("/api/admin/academy/courses", { role: "ADMIN", userId: adminId, method: "POST", body: { title: "New Course", slug: "new-course", description: "Course description", category: "Security", price: 10, published: false } });
  assert.equal(create.status, 201);
  assert.equal((await create.json() as any).id, "course-new");
  const lessonCreate = await f.call("/api/admin/academy/modules/module-1/lessons", { role: "ADMIN", userId: adminId, method: "POST", body: { title: "New lesson", kind: "text", body: "admin authored content", position: 2 } });
  assert.equal(lessonCreate.status, 201);
  assert.equal((await lessonCreate.json() as any).body, "admin authored content");
});

test("HTTP: students cannot upload QR codes, thumbnails or course materials", async (t) => {
  const f = makeFixture(); t.after(f.close);
  const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);
  for (const kind of ["qr", "thumbnail", "material"]) {
    const response = await f.call(`/api/academy/upload?kind=${kind}`, { role: "INTERN", userId: studentId, method: "POST", raw: png, contentType: "image/png" });
    assert.equal(response.status, 403, `${kind} upload should be admin-only`);
  }
  assert.equal(f.state.storageWrites, 0);
  const admin = await f.call("/api/academy/upload?kind=qr", { role: "ADMIN", userId: adminId, method: "POST", raw: png, contentType: "image/png" });
  assert.equal(admin.status, 201);
  assert.match((await admin.json() as any).key, new RegExp(`^academy/qr/${adminId}/`));
  const thumbnail = await f.call("/api/academy/upload?kind=thumbnail", { role: "ADMIN", userId: adminId, method: "POST", raw: png, contentType: "image/png" });
  assert.equal(thumbnail.status, 201);
  const pdf = await f.call("/api/academy/upload?kind=material", { role: "ADMIN", userId: adminId, method: "POST", raw: new TextEncoder().encode("%PDF-1.7 test"), contentType: "application/pdf" });
  assert.equal(pdf.status, 201);
});

test("HTTP: assignment upload requires an active course enrollment", async (t) => {
  const f = makeFixture(); t.after(f.close);
  const response = await f.call(`/api/academy/upload?kind=submission&lesson_id=${lesson.id}`, { role: "INTERN", userId: studentId, method: "POST", raw: new TextEncoder().encode("assignment"), contentType: "text/plain" });
  assert.equal(response.status, 403);
  assert.equal(f.state.storageWrites, 0);
});

test("HTTP: students cannot reference another student's storage object", async (t) => {
  const f = makeFixture(); t.after(f.close);
  const response = await f.call("/api/academy/lesson-submissions", { role: "INTERN", userId: studentId, method: "POST", body: { lesson_id: lesson.id, submission_key: `academy/submission/${otherStudentId}/${uuid}`, notes: "" } });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "Submission access denied" });
  assert.equal(f.state.objectInfoReads, 0);
});

test("HTTP: submission route checks private object existence, MIME type and size", async (t) => {
  const f = makeFixture(); t.after(f.close);
  f.state.paymentStatus = "approved";
  f.state.activeStudents.add(studentId);
  const ownedKey = `academy/submission/${studentId}/${uuid}`;
  const body = { lesson_id: lesson.id, submission_key: ownedKey, notes: "" };
  const valid = await f.call("/api/academy/lesson-submissions", { role: "INTERN", userId: studentId, method: "POST", body });
  assert.equal(valid.status, 201);
  f.state.objectInfo = null;
  const missing = await f.call("/api/academy/lesson-submissions", { role: "INTERN", userId: studentId, method: "POST", body });
  assert.equal(missing.status, 400);
  f.state.objectInfo = { contentType: "text/html", size: 128 };
  const invalidType = await f.call("/api/academy/lesson-submissions", { role: "INTERN", userId: studentId, method: "POST", body });
  assert.equal(invalidType.status, 415);
  f.state.objectInfo = { contentType: "application/pdf", size: 20 * 1024 * 1024 + 1 };
  const oversized = await f.call("/api/academy/lesson-submissions", { role: "INTERN", userId: studentId, method: "POST", body });
  assert.equal(oversized.status, 413);
  assert.equal(f.state.objectInfoReads, 4);
});

test("HTTP: upload route rejects bad MIME/signature and body parser rejects oversized uploads", async (t) => {
  const f = makeFixture(); t.after(f.close);
  const badSignature = await f.call("/api/academy/upload?kind=proof", { role: "INTERN", userId: studentId, method: "POST", raw: new TextEncoder().encode("not png"), contentType: "image/png" });
  assert.equal(badSignature.status, 415);
  const invalidMime = await f.call("/api/academy/upload?kind=qr", { role: "ADMIN", userId: adminId, method: "POST", raw: Uint8Array.from([80, 75, 3, 4]), contentType: "application/zip" });
  assert.equal(invalidMime.status, 415);
  const oversized = await f.call("/api/academy/upload?kind=proof", { role: "INTERN", userId: studentId, method: "POST", raw: new Uint8Array(20 * 1024 * 1024 + 1), contentType: "image/png" });
  assert.equal(oversized.status, 413);
});

test("HTTP: admin payment approval activates the course enrollment", async (t) => {
  const f = makeFixture(); t.after(f.close);
  const response = await f.call("/api/admin/academy/payments/payment-1", { role: "ADMIN", userId: adminId, method: "PATCH", body: { status: "approved" } });
  assert.equal(response.status, 200);
  assert.equal((await response.json() as any).status, "approved");
  assert.equal(f.state.enrollmentWrites, 1);
  const repeated = await f.call("/api/admin/academy/payments/payment-1", { role: "ADMIN", userId: adminId, method: "PATCH", body: { status: "approved" } });
  assert.equal(repeated.status, 404);
  assert.equal(f.state.enrollmentWrites, 1);
  const dashboard = await f.call("/api/academy/me", { role: "INTERN", userId: studentId });
  const result = await dashboard.json() as any;
  assert.equal(result.courses[0].status, "active");
  assert.equal(result.payments[0].status, "approved");
  assert.equal(result.payment_summary.approved_amount, course.price);
  const lessonResponse = await f.call(`/api/academy/lessons/${lesson.id}`, { role: "INTERN", userId: studentId });
  assert.equal(lessonResponse.status, 200);
});

test("HTTP: internship task submissions require active enrollment and strict owner keys", async (t) => {
  const f = makeFixture(); t.after(f.close);
  const key = `academy/submission/${studentId}/${uuid}`;
  const body = { task_id: "task-1", submission_key: key, notes: "My work" };
  const unpaid = await f.call("/api/academy/internship-submissions", { role: "INTERN", userId: studentId, method: "POST", body });
  assert.equal(unpaid.status, 403);
  f.state.activeInternshipStudents.add(studentId);
  const crossStudent = await f.call("/api/academy/internship-submissions", { role: "INTERN", userId: studentId, method: "POST", body: { ...body, submission_key: `academy/submission/${otherStudentId}/${uuid}` } });
  assert.equal(crossStudent.status, 403);
  const own = await f.call("/api/academy/internship-submissions", { role: "INTERN", userId: studentId, method: "POST", body });
  assert.equal(own.status, 201);
  assert.equal((await own.json() as any).student_id, studentId);
});

test("HTTP: admins can reject and approve internship submissions; only all approved tasks unlock eligibility", async (t) => {
  const f = makeFixture(); t.after(f.close);
  f.state.activeInternshipStudents.add(studentId);
  for (const taskId of ["task-1", "task-2"]) {
    const submitted = await f.call("/api/academy/internship-submissions", { role: "INTERN", userId: studentId, method: "POST", body: { task_id: taskId, submission_key: `academy/submission/${studentId}/${taskId === "task-1" ? uuid : "22222222-2222-4222-8222-222222222222"}`, notes: "Submitted" } });
    assert.equal(submitted.status, 201);
  }
  const reject = await f.call("/api/admin/academy/submissions/task-submission-1", { role: "ADMIN", userId: adminId, method: "PATCH", body: { score: 50, feedback: "Please revise", approved: false } });
  assert.equal(reject.status, 200);
  assert.equal((await reject.json() as any).approved, false);
  const approveOne = await f.call("/api/admin/academy/submissions/task-submission-2", { role: "ADMIN", userId: adminId, method: "PATCH", body: { score: 90, feedback: "Good work", approved: true } });
  assert.equal(approveOne.status, 200);
  f.state.certificateEligible = true;
  const incomplete = await f.call("/api/admin/academy/completion-eligibility", { role: "ADMIN", userId: adminId });
  assert.deepEqual(await incomplete.json(), []);
  const rejectDoesNotCount = await f.call("/api/admin/academy/certificates", { role: "ADMIN", userId: adminId, method: "POST", body: { student_id: studentId, item_type: "internship", item_id: "batch-1", approved: true } });
  assert.equal(rejectDoesNotCount.status, 422);
  const approveAll = await f.call("/api/admin/academy/submissions/task-submission-1", { role: "ADMIN", userId: adminId, method: "PATCH", body: { score: 85, feedback: "Revised and approved", approved: true } });
  assert.equal(approveAll.status, 200);
  const eligible = await f.call("/api/admin/academy/completion-eligibility", { role: "ADMIN", userId: adminId });
  assert.equal((await eligible.json() as any[])[0].eligible, true);
});

test("HTTP: only admins issue eligible certificates and repeat issuance is rejected", async (t) => {
  const f = makeFixture(); t.after(f.close);
  f.state.activeInternshipStudents.add(studentId);
  for (const taskId of ["task-1", "task-2"]) {
    const submitted = await f.call("/api/academy/internship-submissions", { role: "INTERN", userId: studentId, method: "POST", body: { task_id: taskId, submission_key: `academy/submission/${studentId}/${taskId === "task-1" ? uuid : "22222222-2222-4222-8222-222222222222"}`, notes: "Submitted" } });
    assert.equal(submitted.status, 201);
  }
  for (const row of f.state.taskSubmissions) row.approved = true;
  f.state.certificateEligible = true;
  const body = { student_id: studentId, item_type: "internship", item_id: "batch-1", approved: true };
  const unauthorized = await f.call("/api/admin/academy/certificates", { role: "INTERN", userId: studentId, method: "POST", body });
  assert.equal(unauthorized.status, 403);
  const issued = await f.call("/api/admin/academy/certificates", { role: "ADMIN", userId: adminId, method: "POST", body });
  assert.equal(issued.status, 201);
  const certificate = await issued.json() as any;
  assert.equal(certificate.student_id, studentId);
  const duplicate = await f.call("/api/admin/academy/certificates", { role: "ADMIN", userId: adminId, method: "POST", body });
  assert.equal(duplicate.status, 409);
});

test("HTTP: Academy certificate verification and public PDF reflect valid and revoked state", async (t) => {
  const f = makeFixture(); t.after(f.close);
  f.state.certificates.push({ id: "cert-1", certificate_number: "YDSA-2026-ABCDE12345", student_id: studentId, student_name: "Test Student", item_type: "internship", item_id: "batch-1", item_title: "Internship Batch", issued_by: adminId, issued_at: "2026-01-01T00:00:00Z", revoked: false });
  const valid = await f.call("/api/academy/certificates/verify/YDSA-2026-ABCDE12345");
  assert.deepEqual(await valid.json(), { valid: true, certificate_number: "YDSA-2026-ABCDE12345", student_name: "Test Student", item_title: "Internship Batch", issued_at: "2026-01-01T00:00:00Z" });
  const pdf = await f.call("/api/academy/certificates/YDSA-2026-ABCDE12345.pdf");
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers.get("content-type"), "application/pdf");
  assert.equal(Buffer.from(await pdf.arrayBuffer()).toString("ascii", 0, 5), "%PDF-");
  const missing = await f.call("/api/academy/certificates/verify/unknown");
  assert.deepEqual(await missing.json(), { valid: false });
  f.state.certificates[0].revoked = true;
  const revoked = await f.call("/api/academy/certificates/verify/YDSA-2026-ABCDE12345");
  assert.deepEqual(await revoked.json(), { valid: false });
  const revokedPdf = await f.call("/api/academy/certificates/YDSA-2026-ABCDE12345.pdf");
  assert.equal(revokedPdf.status, 404);
});

test("HTTP regression: existing YDS internship listing and paid application routes remain functional", async (t) => {
  const f = makeLegacyFixture(); t.after(f.close);
  const publicList = await f.call("/api/internships");
  assert.equal(publicList.status, 200);
  assert.equal((await publicList.json() as any[])[0].id, "legacy-internship-1");
  const unauthenticated = await f.call("/api/me/applications", { method: "POST", body: { internshipId: "legacy-internship-1" } });
  assert.equal(unauthenticated.status, 401);
  const unpaid = await f.call("/api/me/applications", { role: "INTERN", userId: studentId, method: "POST", body: { internshipId: "legacy-internship-1", message: "Apply" } });
  assert.equal(unpaid.status, 402);
  f.state.paid = true;
  const application = await f.call("/api/me/applications", { role: "INTERN", userId: studentId, method: "POST", body: { internshipId: "legacy-internship-1", message: "Apply" } });
  assert.equal(application.status, 201);
  assert.equal((await application.json() as any).internshipId, "legacy-internship-1");
});

test("HTTP regression: existing YDS admin certificate issue and public verification/PDF routes remain functional", async (t) => {
  const f = makeLegacyFixture(); t.after(f.close);
  const unauthorized = await f.call("/api/admin/certificates", { role: "INTERN", userId: studentId, method: "POST", body: { enrollmentId: "legacy-enrollment-1" } });
  assert.equal(unauthorized.status, 403);
  f.enrollment.certificate = null;
  const issue = await f.call("/api/admin/certificates", { role: "ADMIN", userId: adminId, method: "POST", body: { enrollmentId: "legacy-enrollment-1" } });
  const certificate = await issue.json() as any;
  assert.equal(issue.status, 201, JSON.stringify(certificate));
  assert.match(certificate.certificateId, /^YDS-\d{4}-[A-F0-9]{8}$/);
  const verified = await f.call(`/api/certificates/verify/${certificate.certificateId}`);
  assert.equal((await verified.json() as any).valid, true);
  const pdf = await f.call(`/api/certificates/${certificate.certificateId}/pdf`);
  assert.equal(pdf.status, 200, await pdf.clone().text());
  assert.equal(pdf.headers.get("content-type"), "application/pdf");
  const duplicate = await f.call("/api/admin/certificates", { role: "ADMIN", userId: adminId, method: "POST", body: { enrollmentId: "legacy-enrollment-1" } });
  assert.equal(duplicate.status, 409);
});

test("HTTP: admins can create and edit course metadata; students cannot manage courses", async (t) => {
  const f = makeFixture(); t.after(f.close);
  const body = { title: "New Course", slug: "new-course", description: "Course summary", category: "Engineering", price: 990, learning_objectives: ["Build a service"], difficulty: "intermediate", estimated_duration_minutes: 420 };
  const denied = await f.call("/api/admin/academy/courses", { role: "INTERN", userId: studentId, method: "POST", body });
  assert.equal(denied.status, 403);
  const created = await f.call("/api/admin/academy/courses", { role: "ADMIN", userId: adminId, method: "POST", body });
  assert.equal(created.status, 201);
  const row = await created.json() as any;
  assert.deepEqual(row.learning_objectives, ["Build a service"]);
  const edited = await f.call(`/api/admin/academy/courses/${row.id}`, { role: "ADMIN", userId: adminId, method: "PATCH", body: { title: "Edited Course", published: true } });
  assert.equal(edited.status, 200);
  assert.equal((await edited.json() as any).title, "Edited Course");
  assert.equal(f.state.courseRecord.published, true);
});

test("HTTP: admin course builder returns modules and lessons in persisted position order", async (t) => {
  const f = makeFixture(); t.after(f.close);
  const response = await f.call("/api/admin/academy/courses", { role: "ADMIN", userId: adminId });
  assert.equal(response.status, 200);
  const rows = await response.json() as any[];
  assert.deepEqual(rows[0].modules.map((module: any) => module.id), ["module-first", "module-later"]);
  assert.deepEqual(rows[0].modules[1].lessons.map((lesson: any) => lesson.id), ["lesson-first", "lesson-later"]);
});

test("HTTP: admins can create/edit modules and atomically persist module order", async (t) => {
  const f = makeFixture(); t.after(f.close);
  const created = await f.call(`/api/admin/academy/courses/${course.id}/modules`, { role: "ADMIN", userId: adminId, method: "POST", body: { title: "New module", description: "Intro", estimated_duration_minutes: 30, position: 0 } });
  assert.equal(created.status, 201);
  const moduleRow = await created.json() as any;
  const edited = await f.call(`/api/admin/academy/courses/${course.id}/modules/${moduleRow.id}`, { role: "ADMIN", userId: adminId, method: "PATCH", body: { title: "Updated module", published: false } });
  assert.equal(edited.status, 200);
  const order = await f.call(`/api/admin/academy/courses/${course.id}/modules/order`, { role: "ADMIN", userId: adminId, method: "PUT", body: { module_ids: [uuid] } });
  assert.equal(order.status, 200);
  assert.deepEqual(f.state.moduleOrder, [uuid]);
});

test("HTTP: admins can create/edit lessons and persist lesson order", async (t) => {
  const f = makeFixture(); t.after(f.close);
  const path = `/api/admin/academy/courses/${course.id}/modules/module-1`;
  const created = await f.call(`${path}/lessons`, { role: "ADMIN", userId: adminId, method: "POST", body: { title: "Intro", description: "Summary", kind: "text", body: "Keep existing content", position: 0, duration_seconds: 120, prerequisites: [], is_required: true, published: true, quiz: [] } });
  assert.equal(created.status, 201);
  const lessonRow = await created.json() as any;
  const edited = await f.call(`${path}/lessons/${lessonRow.id}`, { role: "ADMIN", userId: adminId, method: "PATCH", body: { title: "Revised intro", body: "Preserved and edited", is_required: false } });
  assert.equal(edited.status, 200);
  assert.equal((await edited.json() as any).body, "Preserved and edited");
  const order = await f.call(`${path}/lessons/order`, { role: "ADMIN", userId: adminId, method: "PUT", body: { lesson_ids: [uuid] } });
  assert.equal(order.status, 200);
  assert.deepEqual(f.state.lessonOrder, [uuid]);
});

test("HTTP: archive preserves course records and refuses module/lesson archival when student history exists", async (t) => {
  const f = makeFixture(); t.after(f.close);
  const archived = await f.call(`/api/admin/academy/courses/${course.id}/archive`, { role: "ADMIN", userId: adminId, method: "POST", body: {} });
  assert.equal(archived.status, 200);
  assert.ok((await archived.json() as any).archived_at);
  assert.equal(f.state.courseRecord.published, false);
  f.state.protectedLearningHistory = true;
  const module = await f.call(`/api/admin/academy/courses/${course.id}/modules/module-1/archive`, { role: "ADMIN", userId: adminId, method: "POST", body: {} });
  assert.equal(module.status, 409);
  const lesson = await f.call(`/api/admin/academy/courses/${course.id}/modules/module-1/lessons/lesson-1/archive`, { role: "ADMIN", userId: adminId, method: "POST", body: {} });
  assert.equal(lesson.status, 409);
  assert.equal(f.state.lessonRecord.archived_at, null);
});

test("HTTP: unreferenced module and lesson can be archived without deleting their rows", async (t) => {
  const f = makeFixture(); t.after(f.close);
  const module = await f.call(`/api/admin/academy/courses/${course.id}/modules/module-1/archive`, { role: "ADMIN", userId: adminId, method: "POST", body: {} });
  assert.equal(module.status, 200);
  assert.ok((await module.json() as any).archived_at);
  assert.equal(f.state.moduleRecord.title, "Module title");
  f.state.moduleRecord.archived_at = null;
  const lesson = await f.call(`/api/admin/academy/courses/${course.id}/modules/module-1/lessons/lesson-1/archive`, { role: "ADMIN", userId: adminId, method: "POST", body: {} });
  assert.equal(lesson.status, 200);
  assert.ok((await lesson.json() as any).archived_at);
  assert.equal(f.state.lessonRecord.body, "PRIVATE LESSON BODY");
});


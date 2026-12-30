import test from "node:test";
import assert from "node:assert/strict";
import express, { RequestHandler } from "express";
import { createAcademyRouters } from "../src/academy";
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
  paymentStatus: "pending" | "rejected" | "approved";
  objectInfo: { contentType: string; size: number } | null;
  enrollmentWrites: number;
  storageWrites: number;
  objectInfoReads: number;
  payment: any;
};

function makeFixture() {
  const state: FakeState = {
    activeStudents: new Set(), paymentStatus: "pending", enrollmentWrites: 0, storageWrites: 0, objectInfoReads: 0,
    payment: { id: "payment-1", student_id: studentId, item_type: "course", item_id: course.id, amount: 500, status: "pending", transaction_reference: "UPI-12345" },
    objectInfo: { contentType: "application/pdf", size: 128 },
  };

  const request: typeof fetch = async (input, init) => {
    const parsed = new URL(String(input));
    const method = String(init?.method || "GET").toUpperCase();
    const path = parsed.pathname;
    const respond = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

    if (path.startsWith("/rest/v1/")) {
      const table = path.slice("/rest/v1/".length);
      const query = parsed.search;
      if (table === "academy_courses" && method === "GET") return respond([course]);
      if (table === "academy_courses" && method === "POST") return respond([{ ...JSON.parse(String(init?.body)), id: "course-new" }], 201);
      if (table === "academy_lessons" && method === "POST") return respond([{ ...JSON.parse(String(init?.body)), id: "lesson-new" }], 201);
      if (table === "academy_modules" && method === "GET") return respond([{ id: "module-1", title: "Module title", description: "Module description", position: 1, lessons: [lesson] }]);
      if (table === "academy_lessons" && method === "GET") return respond([{ ...lesson }]);
      if (table === "academy_enrollments" && method === "GET") {
        const owner = /student_id=eq\.([^&]+)/.exec(query)?.[1];
        return respond(owner && state.paymentStatus === "approved" && state.activeStudents.has(decodeURIComponent(owner)) ? [{ id: "enrollment-1" }] : []);
      }
      if (table === "academy_enrollments" && method === "POST") {
        state.enrollmentWrites++;
        const enrollment = JSON.parse(String(init?.body));
        state.activeStudents.add(enrollment.student_id);
        return respond([]);
      }
      if (table === "academy_payments" && method === "GET") return respond([state.payment]);
      if (table === "academy_payments" && method === "PATCH") {
        state.payment = { ...state.payment, ...JSON.parse(String(init?.body)) };
        state.paymentStatus = state.payment.status;
        return respond([state.payment]);
      }
      if (table === "academy_settings" && method === "GET") return respond([{ payment_amount_fampay_qr: 500, fam_pay_qr_key: null }]);
      if (table === "academy_lesson_submissions" && method === "POST") return respond([{ id: "submission-1", ...JSON.parse(String(init?.body)) }], 201);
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
  const routers = createAcademyRouters({ supabase, authenticate: authenticate as any, url: "https://academy-test.supabase.co", prismaClient: {} as any });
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
  const lessonResponse = await f.call(`/api/academy/lessons/${lesson.id}`, { role: "INTERN", userId: studentId });
  assert.equal(lessonResponse.status, 200);
});


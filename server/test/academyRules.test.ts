import test from "node:test";
import assert from "node:assert/strict";
import { canAccessEnrolledItem, canAccessStorageKey, canReviewPayment, certificateEligible, ownsStorageKey, resolveChargeAmount, scoreQuiz, shouldActivateEnrollment } from "../src/academyRules";
import { academySupabaseHeaders, createAcademySupabaseClient, isAcademyServiceKey } from "../src/academySupabase";

test("course-specific amount takes precedence over the common FamPay amount", () => {
  assert.equal(resolveChargeAmount(450, 300), 450);
  assert.equal(resolveChargeAmount(0, 300), 300);
  assert.equal(resolveChargeAmount(0, 0), 0);
  assert.throws(() => resolveChargeAmount(-1, 10));
});

test("quiz score is calculated on the server from every submitted answer", () => {
  const questions = [
    { question: "1+1?", options: ["1", "2"], answer: 1 },
    { question: "2+2?", options: ["3", "4"], answer: 1 },
  ];
  assert.equal(scoreQuiz(questions, [1, 0]), 50);
  assert.throws(() => scoreQuiz(questions, [1]));
});

test("private storage key ownership checks a path segment, not a substring", () => {
  assert.equal(ownsStorageKey("academy/proof/student_1/abc", "student_1"), true);
  assert.equal(ownsStorageKey("academy/proof/xstudent_1/abc", "student_1"), false);
  assert.equal(ownsStorageKey("other/student_1/abc", "student_1"), false);
  assert.equal(ownsStorageKey("academy/proof/student_1/../other", "student_1"), false);
});

test("payment proof storage access is restricted to admins", () => {
  assert.equal(canAccessStorageKey("academy/proof/student_1/file-1", "student_1", "INTERN"), false);
  assert.equal(canAccessStorageKey("academy/proof/student_1/file-1", "admin_1", "ADMIN"), true);
  assert.equal(canAccessStorageKey("academy/submission/student_1/file-1", "student_1", "INTERN"), true);
  assert.equal(canAccessStorageKey("academy/submission/student_1/file-1", "student_2", "INTERN"), false);
});

test("payment review is one-way from pending and rejection needs a reason", () => {
  assert.equal(canReviewPayment("pending", "approved"), true);
  assert.equal(canReviewPayment("pending", "rejected"), false);
  assert.equal(canReviewPayment("pending", "rejected", "Screenshot does not show payment"), true);
  assert.equal(canReviewPayment("approved", "rejected", "Reason"), false);
});

test("verified approval is the only payment state that can activate enrollment", () => {
  assert.equal(shouldActivateEnrollment("pending"), false);
  assert.equal(shouldActivateEnrollment("rejected"), false);
  assert.equal(shouldActivateEnrollment("approved"), true);
});

test("only active enrollments grant lesson access", () => {
  assert.equal(canAccessEnrolledItem("active"), true);
  assert.equal(canAccessEnrolledItem("pending"), false);
  assert.equal(canAccessEnrolledItem("dropped"), false);
  assert.equal(canAccessEnrolledItem(undefined), false);
});

test("certificate eligibility requires every lesson or task to be complete and at least one", () => {
  assert.deepEqual(certificateEligible([true, true], [true, false]), { course: true, internship: false });
  assert.deepEqual(certificateEligible([true, false], [true, true]), { course: false, internship: true });
  assert.deepEqual(certificateEligible([], []), { course: false, internship: false });
});

test("legacy service_role JWT uses apikey and Bearer headers", () => {
  const payload = Buffer.from(JSON.stringify({ role: "service_role" })).toString("base64url");
  const jwt = `header.${payload}.signature`;
  assert.equal(isAcademyServiceKey(jwt), true);
  assert.deepEqual(academySupabaseHeaders(jwt, "application/json"), {
    apikey: jwt,
    Authorization: `Bearer ${jwt}`,
    "Content-Type": "application/json",
  });
});

test("new Supabase secret key is sent only as apikey", () => {
  const key = "sb_secret_placeholder";
  assert.equal(isAcademyServiceKey(key), true);
  assert.deepEqual(academySupabaseHeaders(key), { apikey: key });
});

test("publishable and malformed keys are rejected as server service keys", () => {
  const payload = Buffer.from(JSON.stringify({ role: "anon" })).toString("base64url");
  assert.equal(isAcademyServiceKey(`header.${payload}.signature`), false);
  assert.equal(isAcademyServiceKey("sb_publishable_placeholder"), false);
  assert.equal(isAcademyServiceKey("not-a-key"), false);
});

test("Academy REST reads use the configured project and elevated service key", async () => {
  const seen: Array<{ url: string; init?: RequestInit }> = [];
  const client = createAcademySupabaseClient("https://academy-project.supabase.co", "sb_secret_test", async (input, init) => {
    seen.push({ url: String(input), init });
    return new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } });
  });
  const resources = ["academy_courses", "academy_payments", "academy_internship_batches", "academy_submissions", "academy_lesson_submissions", "academy_completion_eligibility", "academy_settings"];
  for (const resource of resources) await client.db(resource, "select=id&limit=0");
  assert.equal(seen.length, resources.length);
  for (const [index, resource] of resources.entries()) {
    assert.equal(seen[index].url, `https://academy-project.supabase.co/rest/v1/${resource}?select=id&limit=0`);
    const headers = new Headers(seen[index].init?.headers);
    assert.equal(headers.get("apikey"), "sb_secret_test");
    assert.equal(headers.has("authorization"), false);
  }
});

test("Academy REST calls preserve permission status and reject non-service credentials", async () => {
  const deniedClient = createAcademySupabaseClient("https://academy-project.supabase.co", "sb_secret_test", async () =>
    new Response(JSON.stringify({ message: "permission denied for table academy_courses" }), { status: 403 }),
  );
  await assert.rejects(deniedClient.db("academy_courses"), (error: any) => error.status === 403 && /permission denied/.test(error.message));

  let requested = false;
  const invalidClient = createAcademySupabaseClient("https://academy-project.supabase.co", "sb_publishable_wrong", async () => {
    requested = true;
    return new Response("[]", { status: 200 });
  });
  assert.equal(invalidClient.configured, false);
  await assert.rejects(invalidClient.db("academy_courses"), (error: any) => error.status === 503);
  assert.equal(requested, false);
});

test("private proof storage uses the service key and keeps proof objects server-controlled", async () => {
  const seen: Array<{ url: string; init?: RequestInit }> = [];
  const client = createAcademySupabaseClient("https://academy-project.supabase.co", "sb_secret_test", async (input, init) => {
    seen.push({ url: String(input), init });
    return init?.method === "HEAD" ? new Response(null, { status: 200 }) : new Response(JSON.stringify({ signedURL: "/object/sign/test" }), { status: 200 });
  });
  await client.storageObjectExists("academy/proof/student-id/file-id");
  await client.storage("/object/sign/academy-private/academy/proof/student-id/file-id", { method: "POST" });
  assert.equal(seen[0].init?.method, "HEAD");
  assert.equal(seen[0].url, "https://academy-project.supabase.co/storage/v1/object/academy-private/academy/proof/student-id/file-id");
  for (const call of seen) {
    const headers = new Headers(call.init?.headers);
    assert.equal(headers.get("apikey"), "sb_secret_test");
    assert.equal(headers.has("authorization"), false);
  }
});


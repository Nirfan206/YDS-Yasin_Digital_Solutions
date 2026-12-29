import test from "node:test";
import assert from "node:assert/strict";
import { canAccessEnrolledItem, canAccessStorageKey, canReviewPayment, certificateEligible, ownsStorageKey, resolveChargeAmount, scoreQuiz, shouldActivateEnrollment } from "../src/academyRules";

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

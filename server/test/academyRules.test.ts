import test from "node:test";
import assert from "node:assert/strict";
import { ownsStorageKey, resolveChargeAmount, scoreQuiz } from "../src/academyRules";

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
});

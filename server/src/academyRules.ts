export type AcademyQuestion = { question: string; options: string[]; answer: number };

export function resolveChargeAmount(itemPrice: number | string | null | undefined, defaultAmount: number | string | null | undefined) {
  const item = Number(itemPrice || 0);
  const fallback = Number(defaultAmount || 0);
  if (!Number.isFinite(item) || !Number.isFinite(fallback) || item < 0 || fallback < 0) throw new Error("Payment amount must be a finite non-negative number");
  return item > 0 ? item : fallback;
}

export function scoreQuiz(questions: AcademyQuestion[], answers: number[]) {
  if (!questions.length || answers.length !== questions.length) throw new Error("Submit one answer for every test question");
  const correct = questions.reduce((n, q, i) => n + (q.answer === answers[i] ? 1 : 0), 0);
  return Math.round((correct / questions.length) * 100);
}

export function ownsStorageKey(key: string, userId: string) {
  const parts=key.split("/");
  return parts.length===4 && parts[0]==="academy" && ["proof","material","submission","thumbnail","qr"].includes(parts[1]) && parts[2]===userId && /^[A-Za-z0-9-]+$/.test(parts[3]);
}

export function canAccessStorageKey(key: string, userId: string, role: string) {
  const parts=key.split("/");
  if(parts.length!==4||parts[0]!=="academy"||!["proof","material","submission","thumbnail","qr"].includes(parts[1])||!/^[A-Za-z0-9_-]+$/.test(parts[2])||!/^[A-Za-z0-9-]+$/.test(parts[3]))return false;
  if(parts[1]==="proof")return role==="ADMIN";
  return role==="ADMIN"||(role==="INTERN"&&parts[2]===userId);
}

export function canAccessEnrolledItem(enrollmentStatus: string | undefined) {
  return enrollmentStatus === "active";
}

export function canReviewPayment(status: string, decision: "approved" | "rejected", reason?: string) {
  return status === "pending" && (decision === "approved" || !!reason?.trim());
}

export function shouldActivateEnrollment(paymentStatus: string) {
  return paymentStatus === "approved";
}

export function certificateEligible(lessonCompleted: boolean[], internshipTasksApproved: boolean[]) {
  const course = lessonCompleted.length > 0 && lessonCompleted.every(Boolean);
  const internship = internshipTasksApproved.length > 0 && internshipTasksApproved.every(Boolean);
  return { course, internship };
}

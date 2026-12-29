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
  return key.startsWith("academy/") && key.split("/").includes(userId);
}

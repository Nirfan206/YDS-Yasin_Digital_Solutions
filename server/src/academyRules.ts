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

const academyStorageKinds = ["proof", "material", "submission", "thumbnail", "qr"] as const;
const storageObjectId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Keys are academy/<kind>/<YDS user id>/<server-generated UUID>. */
export function ownsStorageKey(key: string, userId: string, expectedKind?: typeof academyStorageKinds[number]) {
  const parts = key.split("/");
  return parts.length === 4 && parts[0] === "academy" && academyStorageKinds.includes(parts[1] as any) &&
    (!expectedKind || parts[1] === expectedKind) && parts[2] === userId &&
    /^[A-Za-z0-9_-]{1,100}$/.test(parts[2]) && storageObjectId.test(parts[3]);
}

function isAcademyStorageKey(key: string) {
  const parts = key.split("/");
  return parts.length === 4 && parts[0] === "academy" && academyStorageKinds.includes(parts[1] as any) &&
    /^[A-Za-z0-9_-]{1,100}$/.test(parts[2]) && storageObjectId.test(parts[3]);
}

export function canUploadAcademyKind(kind: string, role: string) {
  if (!academyStorageKinds.includes(kind as any)) return false;
  if (role === "ADMIN") return true;
  return role === "INTERN" && (kind === "proof" || kind === "submission");
}

export function isAllowedAcademyMime(kind: string, mime: string) {
  const allowed: Record<string, string[]> = {
    proof: ["image/png", "image/jpeg", "image/webp"],
    thumbnail: ["image/png", "image/jpeg", "image/webp"],
    qr: ["image/png", "image/jpeg", "image/webp"],
    material: ["application/pdf", "video/mp4", "video/webm"],
    submission: ["application/pdf", "text/plain", "application/zip", "image/png", "image/jpeg"],
  };
  return allowed[kind]?.includes(mime) === true;
}

/** Check file signatures so a caller cannot pick an allowed MIME for arbitrary bytes. */
export function isValidAcademyFile(kind: string, mime: string, data: Uint8Array) {
  if (!isAllowedAcademyMime(kind, mime) || data.byteLength === 0) return false;
  const starts = (...bytes: number[]) => bytes.every((byte, i) => data[i] === byte);
  if (mime === "image/png") return starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
  if (mime === "image/jpeg") return starts(0xff, 0xd8, 0xff);
  if (mime === "image/webp") return data.length >= 12 && String.fromCharCode(...data.subarray(0, 4)) === "RIFF" && String.fromCharCode(...data.subarray(8, 12)) === "WEBP";
  if (mime === "application/pdf") return String.fromCharCode(...data.subarray(0, 5)) === "%PDF-";
  if (mime === "video/mp4") return data.length >= 12 && String.fromCharCode(...data.subarray(4, 8)) === "ftyp";
  if (mime === "video/webm") return starts(0x1a, 0x45, 0xdf, 0xa3);
  if (mime === "application/zip") return starts(0x50, 0x4b, 0x03, 0x04);
  if (mime === "text/plain") {
    try { return !new TextDecoder("utf-8", { fatal: true }).decode(data).includes("\0"); } catch { return false; }
  }
  return false;
}

export function canAccessStorageKey(key: string, userId: string, role: string) {
  const parts=key.split("/");
  if (!isAcademyStorageKey(key)) return false;
  if(parts[1]==="proof")return role==="ADMIN";
  return role==="ADMIN"||(role==="INTERN"&&parts[2]===userId);
}

export function canAccessEnrolledItem(enrollmentStatus: string | undefined) {
  return enrollmentStatus === "active";
}

export function canAccessLessonContent(role: string | undefined, enrollmentStatus?: string) {
  return role === "ADMIN" || canAccessEnrolledItem(enrollmentStatus);
}

export function publicLessonCurriculum(lesson: Record<string, any>) {
  return {
    id: lesson.id,
    title: lesson.title,
    description: lesson.description || "",
    kind: lesson.kind,
    position: lesson.position,
    duration_seconds: lesson.duration_seconds,
    prerequisites: Array.isArray(lesson.prerequisites) ? lesson.prerequisites : [],
    is_required: lesson.is_required !== false,
  };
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


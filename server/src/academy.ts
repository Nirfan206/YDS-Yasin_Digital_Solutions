import { parsePatch } from "./patch";
import { Router } from "express";
import crypto from "crypto";
import PDFDocument from "pdfkit";
import { z } from "zod";
import { asyncHandler } from "./http";
import { AuthedRequest, requireAuth, requireRole } from "./auth";
import { prisma } from "./db";
import { createAcademySupabaseClient } from "./academySupabase";
import { canAccessLessonContent, canAccessStorageKey, canReviewPayment, canUploadAcademyKind, isValidAcademyFile, ownsStorageKey, publicLessonCurriculum, resolveChargeAmount, scoreQuiz } from "./academyRules";

const text = (max = 10000) => z.string().trim().min(1).max(max);
const courseSchema = z.object({ title: text(160), slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(180), description: text(10000), category: text(100), price: z.number().finite().min(0).max(1000000), published: z.boolean().default(false), thumbnail_key: z.string().max(500).nullable().optional(), learning_objectives: z.array(text(500)).max(30).default([]), difficulty: z.enum(["beginner", "intermediate", "advanced"]).default("beginner"), estimated_duration_minutes: z.number().int().min(0).max(100000).default(0) });
const paymentSchema = z.object({ item_type: z.enum(["course", "internship"]), item_id: text(100), transaction_reference: z.string().trim().min(4).max(120), proof_key: z.string().min(3).max(500) });
const moduleSchema = z.object({ title: text(180), description: z.string().max(3000).default(""), position: z.number().int().min(0).max(10000).default(0), estimated_duration_minutes: z.number().int().min(0).max(100000).default(0), published: z.boolean().default(true) });
const lessonSchema = z.object({ title: text(180), description: z.string().max(5000).default(""), kind: z.enum(["video", "pdf", "text", "quiz", "lab", "assignment"]), body: z.string().max(20000).default(""), material_key: z.string().max(500).nullable().optional(), video_url: z.string().url().max(2000).nullable().optional(), position: z.number().int().min(0).max(10000).default(0), duration_seconds: z.number().int().min(0).max(86400).default(0), time_limit_seconds: z.number().int().min(0).max(86400).default(0), prerequisites: z.array(z.string().uuid()).max(100).default([]), is_required: z.boolean().default(true), published: z.boolean().default(true), quiz: z.array(z.object({ question: text(2000), options: z.array(text(500)).min(2).max(8), answer: z.number().int().min(0).max(7) })).max(100).default([]) });

export function createAcademyRouters(deps: {
  supabase?: ReturnType<typeof createAcademySupabaseClient>;
  authenticate?: typeof requireAuth;
  prismaClient?: typeof prisma;
  url?: string;
  key?: string;
} = {}) {
const url = deps.url ?? process.env.ACADEMY_SUPABASE_URL;
const key = deps.key ?? process.env.ACADEMY_SUPABASE_SERVICE_ROLE_KEY;
const academySupabase = deps.supabase ?? createAcademySupabaseClient(url, key);
const prismaClient = deps.prismaClient ?? prisma;
const authenticate = deps.authenticate ?? requireAuth;
const configured = academySupabase.configured;
const db = academySupabase.db;
const storage = academySupabase.storage;
const storageObjectExists = academySupabase.storageObjectExists;
const storageObjectInfo = academySupabase.storageObjectInfo;
const id = (s: string) => encodeURIComponent(s);
const absoluteAcademyStorageUrl = (signedUrl: string) => {
  if (/^https?:\/\//i.test(signedUrl)) return signedUrl;
  const path = signedUrl.startsWith("/storage/v1/")
    ? signedUrl
    : `/storage/v1${signedUrl.startsWith("/") ? signedUrl : `/${signedUrl}`}`;
  return `${url!.replace(/\/+$/, "")}${path}`;
};
const hasVerifiedInternshipPayment = async (studentId: string, internshipId: string) => (await db<any[]>("academy_payments", `select=id&student_id=eq.${id(studentId)}&item_type=eq.internship&item_id=eq.${id(internshipId)}&status=eq.approved&limit=1`)).length > 0;
const academyRouter = Router();
academyRouter.get("/health", (_req, res) => res.json({ configured }));
academyRouter.get("/courses", asyncHandler(async (_req, res) => {const rows=await db<any[]>("academy_courses", "select=id,title,slug,description,category,price,learning_objectives,difficulty,estimated_duration_minutes,thumbnail_key,published,created_at&published=eq.true&archived_at=is.null&order=created_at.desc");for(const c of rows)if(c.thumbnail_key)c.thumbnail_url=(await storage(`/object/sign/academy-private/${c.thumbnail_key}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({expiresIn:300})})).signedURL;res.json(rows.map(({thumbnail_key: _key,...course}:any)=>course));}));
academyRouter.get("/payment-info", asyncHandler(async (req, res) => {
  const s = (await db<any[]>("academy_settings", "select=payment_amount_fampay_qr,fam_pay_qr_key&limit=1"))[0] || {};
  const kind=z.enum(["course","internship"]).optional().parse(req.query.item_type);const itemId=typeof req.query.item_id==="string"?req.query.item_id:"";
  let amount=Number(s.payment_amount_fampay_qr||0);
  if(kind&&itemId){let item:any=kind==="course"?(await db<any[]>("academy_courses",`select=id,price,published&id=eq.${id(itemId)}`))[0]:(await db<any[]>("academy_internship_batches",`select=id,price,published&id=eq.${id(itemId)}`).catch(()=>[]))[0];if(!item&&kind==="internship"){const legacy=await prismaClient.internship.findFirst({where:{id:itemId,isPublished:true},select:{id:true}});if(legacy)item={price:0,published:true};}if(!item?.published)return res.status(404).json({error:"Published item not found"});amount=resolveChargeAmount(item.price,s.payment_amount_fampay_qr);}
  let qrUrl = null;
  if (s.fam_pay_qr_key) {
    const result = await storage(`/object/sign/academy-private/${s.fam_pay_qr_key}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ expiresIn: 300 }) });
    qrUrl = absoluteAcademyStorageUrl(result.signedURL);
  }
  res.json({ amount: amount || null, qr_url: qrUrl });
}));
academyRouter.get("/certificates/verify/:number", asyncHandler(async (req,res)=>{const c=(await db<any[]>("academy_certificates",`select=certificate_number,student_name,item_title,issued_at,revoked&certificate_number=eq.${id(String(req.params.number))}&limit=1`))[0];if(!c||c.revoked)return res.json({valid:false});res.json({valid:true,certificate_number:c.certificate_number,student_name:c.student_name,item_title:c.item_title,issued_at:c.issued_at});}));
academyRouter.get("/certificates/:number.pdf", asyncHandler(async(req,res)=>{const c=(await db<any[]>("academy_certificates",`select=*&certificate_number=eq.${id(String(req.params.number))}&limit=1`))[0];if(!c||c.revoked)return res.status(404).json({error:"Valid certificate not found"});res.setHeader("Content-Type","application/pdf");res.setHeader("Content-Disposition",`attachment; filename=${c.certificate_number}.pdf`);const pdf=new PDFDocument({size:"A4",layout:"landscape",margin:50});pdf.pipe(res);pdf.fontSize(30).text("YASIN DIGITAL SOLUTIONS",{align:"center"});pdf.moveDown(1.2).fontSize(20).text("Certificate of Completion",{align:"center"});pdf.moveDown().fontSize(14).text("This certifies that",{align:"center"});pdf.moveDown().fontSize(27).text(c.student_name,{align:"center"});pdf.moveDown().fontSize(14).text(`has successfully completed ${c.item_title}`,{align:"center"});pdf.moveDown(2).fontSize(12).text(`Certificate ${c.certificate_number} · Issued ${new Date(c.issued_at).toISOString().slice(0,10)}`,{align:"center"});pdf.end();}));
academyRouter.get("/courses/:id", asyncHandler(async (req, res) => {
  const rows = await db<any[]>("academy_courses", `select=id,title,slug,description,category,price,learning_objectives,difficulty,estimated_duration_minutes,published,created_at,thumbnail_key&id=eq.${id(String(req.params.id))}&published=eq.true&archived_at=is.null`);
  if (!rows[0]) return res.status(404).json({ error: "Course not found" });
  const modules = await db<any[]>("academy_modules", `select=id,title,description,position,estimated_duration_minutes,lessons:academy_lessons(id,title,description,kind,position,duration_seconds,prerequisites,is_required,published,archived_at)&course_id=eq.${id(rows[0].id)}&published=eq.true&archived_at=is.null&lessons.published=eq.true&lessons.archived_at=is.null&order=position.asc`);
  if(rows[0].thumbnail_key)rows[0].thumbnail_url=(await storage(`/object/sign/academy-private/${rows[0].thumbnail_key}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({expiresIn:300})})).signedURL;
  const { thumbnail_key: _key, ...course } = rows[0];
  res.json({ ...course, modules: modules.map(m => ({ ...m, lessons: m.lessons.sort((a: any,b: any)=>a.position-b.position).map(publicLessonCurriculum) })) });
}));

// All Academy operations use the existing YDS identity. The service key is server-only;
// student ownership is always derived from the verified YDS JWT, never request input.
academyRouter.use(authenticate);
academyRouter.get("/me", asyncHandler<AuthedRequest>(async (req, res) => {
  const [payments, courses, internshipApps, certificates] = await Promise.all([
    db<any[]>("academy_payments", `select=*&student_id=eq.${id(req.user!.id)}&order=created_at.desc`),
    db<any[]>("academy_enrollments", `select=*,course:academy_courses(id,title,slug,category)&student_id=eq.${id(req.user!.id)}&order=created_at.desc`),
    db<any[]>("academy_internship_enrollments", `select=*,batch:academy_internship_batches(id,title,duration_days)&student_id=eq.${id(req.user!.id)}&order=created_at.desc`),
    db<any[]>("academy_certificates", `select=*&student_id=eq.${id(req.user!.id)}&order=issued_at.desc`),
  ]);
  for (const e of courses) { e.modules = await db<any[]>("academy_modules", `select=*,lessons:academy_lessons(id,title,description,kind,position,duration_seconds,prerequisites,is_required,published,archived_at)&course_id=eq.${id(e.course_id)}&published=eq.true&archived_at=is.null&lessons.published=eq.true&lessons.archived_at=is.null&order=position.asc`); for (const m of e.modules) m.lessons.sort((a:any,b:any)=>a.position-b.position); e.progress = await db<any[]>("academy_progress", `select=lesson_id,completed,score&student_id=eq.${id(req.user!.id)}&course_id=eq.${id(e.course_id)}`); }
  for(const e of internshipApps){e.tasks=await db<any[]>("academy_internship_tasks",`select=*&batch_id=eq.${id(e.batch_id)}&order=position.asc`);e.submissions=await db<any[]>("academy_submissions",`select=*&student_id=eq.${id(req.user!.id)}`);}
  const paymentHistory = await Promise.all(payments.map(async (payment: any) => {
    let itemTitle = "Unknown item";
    let enrollmentStatus = "not_enrolled";
    if (payment.item_type === "course") {
      const enrolled = courses.find((course: any) => course.course_id === payment.item_id);
      const item = enrolled?.course || (await db<any[]>("academy_courses", `select=id,title&id=eq.${id(payment.item_id)}&limit=1`))[0];
      itemTitle = item?.title || itemTitle;
      enrollmentStatus = enrolled?.status || enrollmentStatus;
    } else {
      const enrolled = internshipApps.find((entry: any) => entry.batch_id === payment.item_id);
      const batch = enrolled?.batch || (await db<any[]>("academy_internship_batches", `select=id,title&id=eq.${id(payment.item_id)}&limit=1`))[0];
      if (batch) {
        itemTitle = batch.title;
        enrollmentStatus = enrolled?.status || enrollmentStatus;
      } else {
        const legacy = await prismaClient.internship.findFirst({ where: { id: payment.item_id }, select: { title: true } });
        itemTitle = legacy?.title || itemTitle;
        const legacyEnrollment = await prismaClient.enrollment.findUnique({ where: { userId_internshipId: { userId: req.user!.id, internshipId: payment.item_id } }, select: { id: true } });
        if (legacyEnrollment) enrollmentStatus = "active";
      }
    }
    const { proof_key: _proof, review_claimed_by: _claimedBy, review_claimed_at: _claimedAt, ...safePayment } = payment;
    return { ...safePayment, item_title: itemTitle, enrollment_status: enrollmentStatus };
  }));
  const paymentSummary = {
    pending_count: payments.filter((payment: any) => payment.status === "pending").length,
    approved_count: payments.filter((payment: any) => payment.status === "approved").length,
    rejected_count: payments.filter((payment: any) => payment.status === "rejected").length,
    approved_amount: payments.filter((payment: any) => payment.status === "approved").reduce((total: number, payment: any) => total + Math.round(Number(payment.amount || 0) * 100), 0) / 100,
  };
  res.json({ payments: paymentHistory, payment_summary: paymentSummary, courses, internships: internshipApps, certificates });
}));
academyRouter.post("/payments", asyncHandler<AuthedRequest>(async (req, res) => {
  const b = paymentSchema.parse(req.body);
  if (!ownsStorageKey(b.proof_key,req.user!.id,"proof")) return res.status(400).json({ error: "Invalid payment proof storage key" });
  if(!(await storageObjectExists(b.proof_key)))return res.status(400).json({error:"Payment proof file was not found in private storage"});
  const cfg = await db<any[]>("academy_settings", "select=payment_amount_fampay_qr,course_prices,internship_prices&limit=1");
  let item: any = b.item_type === "course" ? (await db<any[]>("academy_courses", `select=id,price,published&id=eq.${id(b.item_id)}`))[0] : (await db<any[]>("academy_internship_batches", `select=id,price,published&id=eq.${id(b.item_id)}`).catch(()=>[]))[0];
  if (!item && b.item_type === "internship") { const legacy=await prismaClient.internship.findFirst({where:{id:b.item_id,isPublished:true},select:{id:true}}); if(legacy)item={id:legacy.id,price:0,published:true,legacy:true}; }
  if (!item?.published) return res.status(404).json({ error: "Published item not found" });
  const amount = resolveChargeAmount(item.price, cfg[0]?.payment_amount_fampay_qr);
  if (amount <= 0) return res.status(422).json({ error: "Payment amount has not been configured by an administrator" });
  const existing = await db<any[]>("academy_payments", `select=id&student_id=eq.${id(req.user!.id)}&item_type=eq.${b.item_type}&item_id=eq.${id(b.item_id)}&status=in.(pending,approved)&limit=1`);
  if (existing.length) return res.status(409).json({ error: "A payment request already exists for this item" });
  try {
    const row = await db<any[]>("academy_payments", "select=*", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ ...b, student_id: req.user!.id, amount, status: "pending" }) });
    const { proof_key: _proof, ...safePayment } = row[0];
    res.status(201).json(safePayment);
  } catch (error: any) {
    if (error?.status === 409) return res.status(409).json({ error: "This transaction reference or payment request has already been submitted" });
    throw error;
  }
}));
academyRouter.post("/upload", asyncHandler<AuthedRequest>(async (req, res) => {
  const kind = String(req.query.kind || "");
  if (!new Set(["proof", "material", "submission", "thumbnail", "qr"]).has(kind)) return res.status(400).json({ error: "Invalid upload kind" });
  if (!canUploadAcademyKind(kind, req.user!.role)) return res.status(403).json({ error: "This account cannot upload that file type" });
  if (kind === "submission" && req.user!.role === "INTERN") {
    const lessonId = typeof req.query.lesson_id === "string" ? req.query.lesson_id : "";
    const taskId = typeof req.query.task_id === "string" ? req.query.task_id : "";
    if (!!lessonId === !!taskId) return res.status(400).json({ error: "A lesson_id or task_id is required for student submissions" });
    if (lessonId) {
      const lesson = (await db<any[]>("academy_lessons", `select=id,kind,module:academy_modules(course_id)&id=eq.${id(lessonId)}`))[0];
      if (!lesson || !["lab", "assignment"].includes(lesson.kind)) return res.status(404).json({ error: "Lab or assignment not found" });
      const enrollment = await db<any[]>("academy_enrollments", `select=id&course_id=eq.${id(lesson.module?.course_id)}&student_id=eq.${id(req.user!.id)}&status=eq.active&limit=1`);
      if (!enrollment.length) return res.status(403).json({ error: "Active enrollment required" });
    } else {
      const task = (await db<any[]>("academy_internship_tasks", `select=id,batch_id&id=eq.${id(taskId)}`))[0];
      if (!task) return res.status(404).json({ error: "Internship task not found" });
      const enrollment = await db<any[]>("academy_internship_enrollments", `select=id&batch_id=eq.${id(task.batch_id)}&student_id=eq.${id(req.user!.id)}&status=eq.active&limit=1`);
      if (!enrollment.length) return res.status(403).json({ error: "Active internship enrollment required" });
    }
  }
  if (!Buffer.isBuffer(req.body) || req.body.length < 1 || req.body.length > 20 * 1024 * 1024) return res.status(413).json({ error: "Upload must be 1 byte to 20 MB" });
  const mime = String(req.headers["content-type"] || "application/octet-stream");
  if (!isValidAcademyFile(kind, mime, req.body)) return res.status(415).json({ error: "File type or file signature is not allowed" });
  const keyPath = `academy/${kind}/${req.user!.id}/${crypto.randomUUID()}`;
  await storage(`/object/academy-private/${keyPath}`, { method: "POST", headers: { "Content-Type": mime, "x-upsert": "false" }, body: new Uint8Array(req.body) });
  res.status(201).json({ key: keyPath });
}));
academyRouter.post("/files/sign", asyncHandler<AuthedRequest>(async (req, res) => {
  const b = z.object({ key: z.string().regex(/^academy\/(proof|material|submission|thumbnail|qr)\/[A-Za-z0-9_-]+\/[A-Za-z0-9-]+$/).max(500) }).parse(req.body);
  // Upload layout is academy/<kind>/<user>/<uuid>; admins may review all proofs.
  if (!canAccessStorageKey(b.key, req.user!.id, req.user!.role)) return res.status(403).json({ error: "File access denied" });
  const result = await storage(`/object/sign/academy-private/${b.key}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ expiresIn: 120 }) });
  res.json({ url: `${url}/storage/v1${result.signedURL}` });
}));

academyRouter.get("/internship-batches", asyncHandler(async (_req, res) => res.json(await db("academy_internship_batches", "select=id,title,description,duration_days,price,starts_at,ends_at,published&published=eq.true&order=starts_at.desc"))));
academyRouter.post("/internship-applications", asyncHandler<AuthedRequest>(async (req, res) => {
  const b = z.object({ batch_id: text(100), transaction_reference: z.string().trim().min(4).max(120), proof_key: text(500) }).parse(req.body);
  if (!ownsStorageKey(b.proof_key,req.user!.id,"proof")) return res.status(400).json({ error: "Invalid payment proof storage key" });
  if(!(await storageObjectExists(b.proof_key)))return res.status(400).json({error:"Payment proof file was not found in private storage"});
  const batch=(await db<any[]>("academy_internship_batches",`select=id,price,published&id=eq.${id(b.batch_id)}`))[0];
  if(!batch?.published)return res.status(404).json({error:"Published internship batch not found"});
  const cfg=(await db<any[]>("academy_settings","select=payment_amount_fampay_qr&limit=1"))[0];const amount=Number(batch.price||cfg?.payment_amount_fampay_qr||0);if(amount<=0)return res.status(422).json({error:"Payment amount has not been configured"});
  const r = await db<any[]>("academy_payments", "select=*", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ item_type: "internship", item_id: b.batch_id, student_id: req.user!.id, transaction_reference: b.transaction_reference, proof_key: b.proof_key, amount, status: "pending" }) });
  res.status(201).json(r[0]);
}));
academyRouter.post("/internship-submissions",asyncHandler<AuthedRequest>(async(req,res)=>{
 const b=z.object({task_id:text(100),submission_key:text(500),notes:z.string().max(10000).default("")}).parse(req.body);if(!ownsStorageKey(b.submission_key,req.user!.id,"submission"))return res.status(403).json({error:"Submission access denied"});const file=await storageObjectInfo(b.submission_key);if(!file)return res.status(400).json({error:"Submission file was not found in private storage"});if(file.size===null||file.size<1||file.size>20*1024*1024)return res.status(413).json({error:"Submission file must be 1 byte to 20 MB"});if(!file.contentType||!["application/pdf","text/plain","application/zip","image/png","image/jpeg"].includes(file.contentType))return res.status(415).json({error:"Submission file type is not allowed"});
 const task=(await db<any[]>("academy_internship_tasks",`select=id,batch_id&id=eq.${id(b.task_id)}`))[0];if(!task)return res.status(404).json({error:"Task not found"});const enrolled=await db<any[]>("academy_internship_enrollments",`select=id&batch_id=eq.${id(task.batch_id)}&student_id=eq.${id(req.user!.id)}&status=eq.active&limit=1`);if(!enrolled.length)return res.status(403).json({error:"Active internship enrollment required"});
 const r=await db<any[]>("academy_submissions","on_conflict=student_id,task_id",{method:"POST",headers:{Prefer:"resolution=merge-duplicates,return=representation"},body:JSON.stringify({student_id:req.user!.id,task_id:b.task_id,submission_key:b.submission_key,notes:b.notes,score:null,approved:false})});res.status(201).json(r[0]);
}));
academyRouter.get("/lessons/:id", asyncHandler<AuthedRequest>(async (req, res) => {
  const l = (await db<any[]>("academy_lessons", `select=*,module:academy_modules(course_id,published,archived_at)&id=eq.${id(String(req.params.id))}`))[0];
  if (!l) return res.status(404).json({ error: "Lesson not found" });
  if (req.user!.role !== "ADMIN" && (!l.published || l.archived_at || !l.module?.published || l.module?.archived_at)) return res.status(404).json({ error: "Lesson not found" });
  const courseId=l.module?.course_id;
  const access = await db<any[]>("academy_enrollments", `select=id&course_id=eq.${id(courseId)}&student_id=eq.${id(req.user!.id)}&status=eq.active&limit=1`);
  if (!canAccessLessonContent(req.user!.role, access.length ? "active" : undefined)) return res.status(403).json({ error: "Active enrollment required" });
  if (req.user!.role !== "ADMIN" && Array.isArray(l.prerequisites) && l.prerequisites.length) {
    const completed = await db<any[]>("academy_progress", `select=lesson_id&student_id=eq.${id(req.user!.id)}&course_id=eq.${id(courseId)}&completed=eq.true&lesson_id=in.(${l.prerequisites.map(id).join(",")})`);
    if (completed.length !== l.prerequisites.length) return res.status(403).json({ error: "Complete the prerequisite lessons first" });
  }
  if (l.material_key) l.material_url = (await storage(`/object/sign/academy-private/${l.material_key}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ expiresIn: 120 }) })).signedURL;
  if (req.user!.role !== "ADMIN") l.quiz = (l.quiz || []).map(({ answer, ...q }: any) => q);
  res.json(l);
}));
academyRouter.post("/lessons/:id/start", asyncHandler<AuthedRequest>(async (req,res)=>{
  const lesson=(await db<any[]>("academy_lessons",`select=id,kind,time_limit_seconds,prerequisites,published,archived_at,module:academy_modules(course_id,published,archived_at)&id=eq.${id(String(req.params.id))}`))[0];
  if(!lesson||lesson.kind!=="quiz")return res.status(404).json({error:"Timed test not found"});
  if(!lesson.published||lesson.archived_at||!lesson.module?.published||lesson.module?.archived_at)return res.status(404).json({error:"Timed test not found"});
  const courseId=lesson.module?.course_id;const enrolled=await db<any[]>("academy_enrollments",`select=id&course_id=eq.${id(courseId)}&student_id=eq.${id(req.user!.id)}&status=eq.active&limit=1`);if(!enrolled.length)return res.status(403).json({error:"Active enrollment required"});
  if(Array.isArray(lesson.prerequisites)&&lesson.prerequisites.length){const completed=await db<any[]>("academy_progress",`select=lesson_id&student_id=eq.${id(req.user!.id)}&course_id=eq.${id(courseId)}&completed=eq.true&lesson_id=in.(${lesson.prerequisites.map(id).join(",")})`);if(completed.length!==lesson.prerequisites.length)return res.status(403).json({error:"Complete the prerequisite lessons first"});}
  const prior=(await db<any[]>("academy_test_attempts",`select=id,expires_at,submitted_at&student_id=eq.${id(req.user!.id)}&lesson_id=eq.${id(lesson.id)}&limit=1`))[0];if(prior){if(prior.submitted_at||Date.now()>new Date(prior.expires_at).getTime())return res.status(409).json({error:"This timed test attempt has already ended"});return res.json(prior);}
  const started=new Date();const seconds=Math.max(60,Number(lesson.time_limit_seconds)||1800);const r=await db<any[]>("academy_test_attempts","select=*",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify({student_id:req.user!.id,lesson_id:lesson.id,started_at:started.toISOString(),expires_at:new Date(started.getTime()+seconds*1000).toISOString()})});res.status(201).json(r[0]);
}));
academyRouter.post("/lesson-submissions", asyncHandler<AuthedRequest>(async(req,res)=>{
  const b=z.object({lesson_id:text(100),submission_key:text(500),notes:z.string().max(10000).default("")}).parse(req.body);if(!ownsStorageKey(b.submission_key,req.user!.id,"submission"))return res.status(403).json({error:"Submission access denied"});const file=await storageObjectInfo(b.submission_key);if(!file)return res.status(400).json({error:"Submission file was not found in private storage"});if(file.size===null||file.size<1||file.size>20*1024*1024)return res.status(413).json({error:"Submission file must be 1 byte to 20 MB"});if(!file.contentType||!["application/pdf","text/plain","application/zip","image/png","image/jpeg"].includes(file.contentType))return res.status(415).json({error:"Submission file type is not allowed"});
  const lesson=(await db<any[]>("academy_lessons",`select=id,kind,published,archived_at,module:academy_modules(course_id,published,archived_at)&id=eq.${id(b.lesson_id)}`))[0];if(!lesson||!["lab","assignment"].includes(lesson.kind)||!lesson.published||lesson.archived_at||!lesson.module?.published||lesson.module?.archived_at)return res.status(404).json({error:"Lab or assignment not found"});const courseId=lesson.module?.course_id;
  const enrolled=await db<any[]>("academy_enrollments",`select=id&course_id=eq.${id(courseId)}&student_id=eq.${id(req.user!.id)}&status=eq.active&limit=1`);if(!enrolled.length)return res.status(403).json({error:"Active enrollment required"});
  const r=await db<any[]>("academy_lesson_submissions","on_conflict=student_id,lesson_id",{method:"POST",headers:{Prefer:"resolution=merge-duplicates,return=representation"},body:JSON.stringify({student_id:req.user!.id,course_id:courseId,lesson_id:b.lesson_id,submission_key:b.submission_key,notes:b.notes,score:null,approved:false})});res.status(201).json(r[0]);
}));
academyRouter.post("/progress", asyncHandler<AuthedRequest>(async (req, res) => {
  const b = z.object({ lesson_id: text(100), completed: z.boolean().default(true), answer: z.array(z.number().int().min(0)).max(200).optional(), duration_seconds: z.number().int().min(0).max(86400).optional() }).parse(req.body);
  const lesson = (await db<any[]>("academy_lessons", `select=id,kind,quiz,prerequisites,published,archived_at,module:academy_modules(course_id,published,archived_at)&id=eq.${id(b.lesson_id)}`))[0];
  if (!lesson) return res.status(404).json({ error: "Lesson not found" });
  if (!lesson.published || lesson.archived_at || !lesson.module?.published || lesson.module?.archived_at) return res.status(404).json({ error: "Lesson not found" });
  const courseId=lesson.module?.course_id;
  const enrollment = await db<any[]>("academy_enrollments", `select=id&course_id=eq.${id(courseId)}&student_id=eq.${id(req.user!.id)}&status=eq.active&limit=1`);
  if (!enrollment.length) return res.status(403).json({ error: "Active enrollment required" });
  if (Array.isArray(lesson.prerequisites) && lesson.prerequisites.length) {
    const completed = await db<any[]>("academy_progress", `select=lesson_id&student_id=eq.${id(req.user!.id)}&course_id=eq.${id(courseId)}&completed=eq.true&lesson_id=in.(${lesson.prerequisites.map(id).join(",")})`);
    if (completed.length !== lesson.prerequisites.length) return res.status(403).json({ error: "Complete the prerequisite lessons first" });
  }
  if(["lab","assignment"].includes(lesson.kind)){const reviewed=await db<any[]>("academy_lesson_submissions",`select=id&student_id=eq.${id(req.user!.id)}&lesson_id=eq.${id(b.lesson_id)}&approved=eq.true&limit=1`);if(!reviewed.length)return res.status(422).json({error:"A mentor must approve this submission before completion"});}
  let score: number | undefined;
  if (lesson.kind === "quiz") {
    if (!b.answer) return res.status(400).json({ error: "Quiz answers are required" });
    if (b.answer.length !== (lesson.quiz || []).length) return res.status(400).json({ error: "Submit one answer for each question" });
    const attempt=(await db<any[]>("academy_test_attempts",`select=id,expires_at&student_id=eq.${id(req.user!.id)}&lesson_id=eq.${id(b.lesson_id)}&submitted_at=is.null&order=started_at.desc&limit=1`))[0];if(!attempt)return res.status(422).json({error:"Start the timed test before submitting"});if(Date.now()>new Date(attempt.expires_at).getTime())return res.status(422).json({error:"Test time expired"});
    score = scoreQuiz(lesson.quiz || [], b.answer);
    await db("academy_test_attempts",`id=eq.${id(attempt.id)}`,{method:"PATCH",body:JSON.stringify({submitted_at:new Date().toISOString(),score})});
  }
  const payload = { student_id: req.user!.id, course_id: courseId, lesson_id: b.lesson_id, completed: lesson.kind === "quiz" ? Number(score) >= 70 : b.completed, score: score ?? null, duration_seconds: b.duration_seconds ?? 0 };
  const result = await db<any[]>("academy_progress", "on_conflict=student_id,lesson_id", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=representation" }, body: JSON.stringify(payload) });
  res.json(result[0]);
}));


const academyAdminRouter = Router();
academyAdminRouter.use(authenticate, requireRole("ADMIN"));
const validAdminStorageKey = (key: string, kind: "thumbnail" | "material") => new RegExp(`^academy/${kind}/[A-Za-z0-9_-]{1,100}/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`, "i").test(key);
const validateAdminStorageObject = async (key: string | null | undefined, kind: "thumbnail" | "material") => {
  if (!key) return;
  if (!validAdminStorageKey(key, kind)) throw Object.assign(new Error(`Invalid ${kind} storage key`), { status: 400 });
  const info = await storageObjectInfo(key);
  const allowed = kind === "thumbnail" ? ["image/png", "image/jpeg", "image/webp"] : ["application/pdf", "video/mp4", "video/webm"];
  if (!info || info.size === null || info.size < 1 || info.size > 20 * 1024 * 1024) throw Object.assign(new Error(`${kind} file was not found or exceeds 20 MB`), { status: 400 });
  if (!info.contentType || !allowed.includes(info.contentType)) throw Object.assign(new Error(`Invalid ${kind} file type`), { status: 415 });
};
const getModule = async (courseId: string, moduleId: string) => (await db<any[]>("academy_modules", `select=id,course_id,position,archived_at&id=eq.${id(moduleId)}&course_id=eq.${id(courseId)}&limit=1`))[0];
const getLesson = async (moduleId: string, lessonId: string) => (await db<any[]>("academy_lessons", `select=id,module_id,position,prerequisites,archived_at&id=eq.${id(lessonId)}&module_id=eq.${id(moduleId)}&limit=1`))[0];
const validatePrerequisites = async (moduleId: string, lessonId: string | undefined, position: number, prerequisites: string[]) => {
  const module = (await db<any[]>("academy_modules", `select=id,course_id,position,archived_at&id=eq.${id(moduleId)}&limit=1`))[0];
  if (!module || module.archived_at) throw Object.assign(new Error("Active module not found"), { status: 404 });
  if (new Set(prerequisites).size !== prerequisites.length || prerequisites.includes(lessonId || "")) throw Object.assign(new Error("Prerequisites must be unique and cannot include this lesson"), { status: 400 });
  for (const prerequisiteId of prerequisites) {
    const prerequisite = (await db<any[]>("academy_lessons", `select=id,module_id,position,module:academy_modules(course_id,position,archived_at)&id=eq.${id(prerequisiteId)}&limit=1`))[0];
    if (!prerequisite || prerequisite.module?.course_id !== module.course_id || prerequisite.module?.archived_at || prerequisite.archived_at || prerequisite.module_id !== moduleId || Number(prerequisite.position) >= position) {
      throw Object.assign(new Error("Prerequisites must be earlier active lessons in the same module"), { status: 400 });
    }
  }
};
academyAdminRouter.get("/settings", asyncHandler(async (_req, res) => res.json((await db<any[]>("academy_settings", "select=*&limit=1"))[0] || {})));
academyAdminRouter.patch("/settings", asyncHandler(async (req, res) => {
  const b = z.object({ payment_amount_fampay_qr: z.number().finite().min(0).max(1000000), fam_pay_qr_key: z.string().max(500).nullable(), course_prices: z.record(z.string(), z.number().min(0)).optional(), internship_prices: z.record(z.string(), z.number().min(0)).optional() }).partial().refine(x => Object.keys(x).length > 0).parse(req.body);
  const row = (await db<any[]>("academy_settings", "id=eq.1", { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(b) }))[0]; res.json(row);
}));
academyAdminRouter.get("/courses", asyncHandler(async (_req, res) => {
  const courses = await db<any[]>("academy_courses", "select=*,modules:academy_modules(*,lessons:academy_lessons(*))&order=created_at.desc");
  res.json(courses.map((course: any) => ({
    ...course,
    modules: (course.modules || []).sort((a: any, b: any) => Number(a.position) - Number(b.position)).map((module: any) => ({
      ...module,
      lessons: (module.lessons || []).sort((a: any, b: any) => Number(a.position) - Number(b.position)),
    })),
  })));
}));
academyAdminRouter.get("/courses/:id/preview", asyncHandler(async (req, res) => {
  const course = (await db<any[]>("academy_courses", `select=id,title,slug,description,category,price,learning_objectives,difficulty,estimated_duration_minutes,published,archived_at,thumbnail_key&id=eq.${id(String(req.params.id))}&limit=1`))[0];
  if (!course) return res.status(404).json({ error: "Course not found" });
  if (course.thumbnail_key) course.thumbnail_url = (await storage(`/object/sign/academy-private/${course.thumbnail_key}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ expiresIn: 300 }) })).signedURL;
  const modules = await db<any[]>("academy_modules", `select=id,title,description,position,estimated_duration_minutes,published,archived_at,lessons:academy_lessons(id,title,description,kind,position,duration_seconds,prerequisites,is_required,published,archived_at)&course_id=eq.${id(course.id)}&order=position.asc`);
  const { thumbnail_key: _key, ...safeCourse } = course;
  res.json({ ...safeCourse, modules: modules.map((module: any) => ({ ...module, lessons: (module.lessons || []).sort((a: any, b: any) => a.position - b.position).map(publicLessonCurriculum) })) });
}));
academyAdminRouter.post("/courses", asyncHandler(async (req, res) => { const b = courseSchema.parse(req.body); await validateAdminStorageObject(b.thumbnail_key, "thumbnail"); const r = await db<any[]>("academy_courses", "select=*", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify(b) }); res.status(201).json(r[0]); }));
academyAdminRouter.patch("/courses/:id", asyncHandler(async (req, res) => { const b = parsePatch(courseSchema.partial(), req.body); if (!Object.keys(b).length) return res.status(400).json({ error: "No course changes supplied" }); if (b.thumbnail_key !== undefined) await validateAdminStorageObject(b.thumbnail_key, "thumbnail"); const r = await db<any[]>("academy_courses", `id=eq.${id(String(req.params.id))}`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(b) }); if (!r[0]) return res.status(404).json({ error: "Course not found" }); res.json(r[0]); }));
academyAdminRouter.post("/courses/:id/archive", asyncHandler(async (req, res) => { const existing = (await db<any[]>("academy_courses", `select=id,archived_at&id=eq.${id(String(req.params.id))}&limit=1`))[0]; if (!existing) return res.status(404).json({ error: "Course not found" }); if (existing.archived_at) return res.json(existing); const active = await db<any[]>("academy_enrollments", `select=id&course_id=eq.${id(existing.id)}&status=eq.active`); const row = (await db<any[]>("academy_courses", `id=eq.${id(existing.id)}`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ published: false, archived_at: new Date().toISOString() }) }))[0]; res.json({ ...row, active_enrollment_count: active.length }); }));
academyAdminRouter.post("/courses/:id/restore", asyncHandler(async (req, res) => { const row = (await db<any[]>("academy_courses", `id=eq.${id(String(req.params.id))}`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ archived_at: null, published: false }) }))[0]; if (!row) return res.status(404).json({ error: "Course not found" }); res.json(row); }));
academyAdminRouter.post("/courses/:id/modules", asyncHandler(async (req, res) => { const course = (await db<any[]>("academy_courses", `select=id,archived_at&id=eq.${id(String(req.params.id))}&limit=1`))[0]; if (!course || course.archived_at) return res.status(404).json({ error: "Active course not found" }); const b = moduleSchema.parse(req.body); const r=await db<any[]>("academy_modules","select=*",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify({...b,course_id:course.id})});res.status(201).json(r[0]); }));
academyAdminRouter.patch("/courses/:courseId/modules/:moduleId", asyncHandler(async (req, res) => { const module = await getModule(String(req.params.courseId), String(req.params.moduleId)); if (!module || module.archived_at) return res.status(404).json({ error: "Active module not found in this course" }); const b = parsePatch(moduleSchema.partial(), req.body); if (!Object.keys(b).length) return res.status(400).json({ error: "No module changes supplied" }); const row = (await db<any[]>("academy_modules", `id=eq.${id(module.id)}&course_id=eq.${id(module.course_id)}`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(b) }))[0]; res.json(row); }));
academyAdminRouter.put("/courses/:courseId/modules/order", asyncHandler(async (req, res) => { const b = z.object({ module_ids: z.array(z.string().uuid()).max(500) }).parse(req.body); await db("rpc/academy_reorder_modules", "", { method: "POST", body: JSON.stringify({ p_course_id: req.params.courseId, p_module_ids: b.module_ids }) }); res.json({ ok: true }); }));
academyAdminRouter.post("/courses/:courseId/modules/:moduleId/archive", asyncHandler(async (req, res) => { const module = await getModule(String(req.params.courseId), String(req.params.moduleId)); if (!module) return res.status(404).json({ error: "Module not found in this course" }); if (module.archived_at) return res.json(module); const lessons = await db<any[]>("academy_lessons", `select=id&module_id=eq.${id(module.id)}`); const lessonIds = lessons.map((lesson: any) => lesson.id); if (lessonIds.length) { const filter = `in.(${lessonIds.map(id).join(",")})`; const checks = await Promise.all([db<any[]>("academy_progress", `select=id&lesson_id=${filter}&limit=1`), db<any[]>("academy_test_attempts", `select=id&lesson_id=${filter}&limit=1`), db<any[]>("academy_lesson_submissions", `select=id&lesson_id=${filter}&limit=1`)]); if (checks.some((rows: any[]) => rows.length)) return res.status(409).json({ error: "This module has student progress, assessment attempts or submissions. It cannot be archived." }); } const row = (await db<any[]>("academy_modules", `id=eq.${id(module.id)}`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ archived_at: new Date().toISOString(), published: false }) }))[0]; res.json(row); }));
academyAdminRouter.post("/courses/:courseId/modules/:moduleId/restore", asyncHandler(async (req, res) => { const module = await getModule(String(req.params.courseId), String(req.params.moduleId)); if (!module) return res.status(404).json({ error: "Module not found in this course" }); const row = (await db<any[]>("academy_modules", `id=eq.${id(module.id)}`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ archived_at: null, published: false }) }))[0]; res.json(row); }));
academyAdminRouter.post("/courses/:courseId/modules/:moduleId/lessons", asyncHandler(async (req, res) => { const module = await getModule(String(req.params.courseId), String(req.params.moduleId)); if (!module || module.archived_at) return res.status(404).json({ error: "Active module not found in this course" }); const b=lessonSchema.parse(req.body); await validateAdminStorageObject(b.material_key, "material"); await validatePrerequisites(module.id, undefined, b.position, b.prerequisites); const row=await db<any[]>("academy_lessons","select=*",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify({...b,module_id:module.id})});res.status(201).json(row[0]); }));
academyAdminRouter.patch("/courses/:courseId/modules/:moduleId/lessons/:lessonId", asyncHandler(async (req, res) => { const module = await getModule(String(req.params.courseId), String(req.params.moduleId)); const lesson = await getLesson(String(req.params.moduleId), String(req.params.lessonId)); if (!module || module.archived_at || !lesson || lesson.archived_at) return res.status(404).json({ error: "Active lesson not found in this course module" }); const b=parsePatch(lessonSchema.partial(), req.body); if (!Object.keys(b).length) return res.status(400).json({ error: "No lesson changes supplied" }); if (b.material_key !== undefined) await validateAdminStorageObject(b.material_key, "material"); if (b.position !== undefined || b.prerequisites !== undefined) await validatePrerequisites(module.id, lesson.id, b.position ?? lesson.position, b.prerequisites ?? lesson.prerequisites ?? []); const row=(await db<any[]>("academy_lessons",`id=eq.${id(lesson.id)}&module_id=eq.${id(module.id)}`,{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify(b)}))[0];res.json(row); }));
academyAdminRouter.put("/courses/:courseId/modules/:moduleId/lessons/order", asyncHandler(async (req, res) => { const module = await getModule(String(req.params.courseId), String(req.params.moduleId)); if (!module || module.archived_at) return res.status(404).json({ error: "Active module not found in this course" }); const b=z.object({lesson_ids:z.array(z.string().uuid()).max(1000)}).parse(req.body); await db("rpc/academy_reorder_lessons","",{method:"POST",body:JSON.stringify({p_module_id:module.id,p_lesson_ids:b.lesson_ids})});res.json({ok:true}); }));
academyAdminRouter.post("/courses/:courseId/modules/:moduleId/lessons/:lessonId/archive", asyncHandler(async (req, res) => { const module=await getModule(String(req.params.courseId),String(req.params.moduleId)); const lesson=await getLesson(String(req.params.moduleId),String(req.params.lessonId)); if(!module||!lesson||module.archived_at)return res.status(404).json({error:"Lesson not found in this course module"}); const dependents=await db<any[]>("academy_lessons",`select=id&module_id=eq.${id(module.id)}&archived_at=is.null&prerequisites=cs.{${id(lesson.id)}}&limit=1`);if(dependents.length)return res.status(409).json({error:"An active lesson depends on this lesson. Update that prerequisite before archiving."});const checks=await Promise.all([db<any[]>("academy_progress",`select=id&lesson_id=eq.${id(lesson.id)}&limit=1`),db<any[]>("academy_test_attempts",`select=id&lesson_id=eq.${id(lesson.id)}&limit=1`),db<any[]>("academy_lesson_submissions",`select=id&lesson_id=eq.${id(lesson.id)}&limit=1`)]);if(checks.some((rows:any[])=>rows.length))return res.status(409).json({error:"This lesson has student progress, assessment attempts or submissions. It cannot be archived."});const row=(await db<any[]>("academy_lessons",`id=eq.${id(lesson.id)}`,{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({archived_at:new Date().toISOString(),published:false})}))[0];res.json(row);}));
academyAdminRouter.post("/courses/:courseId/modules/:moduleId/lessons/:lessonId/restore", asyncHandler(async (req, res) => { const module=await getModule(String(req.params.courseId),String(req.params.moduleId)); const lesson=await getLesson(String(req.params.moduleId),String(req.params.lessonId)); if(!module||!lesson)return res.status(404).json({error:"Lesson not found in this course module"});const row=(await db<any[]>("academy_lessons",`id=eq.${id(lesson.id)}`,{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({archived_at:null,published:false})}))[0];res.json(row);}));
// Backward-compatible module lesson creation endpoint.
academyAdminRouter.post("/modules/:id/lessons", asyncHandler(async (req, res) => { const module = (await db<any[]>("academy_modules",`select=id,position,archived_at&id=eq.${id(String(req.params.id))}&limit=1`))[0]; if(!module||module.archived_at)return res.status(404).json({error:"Active module not found"}); const b=lessonSchema.parse(req.body);await validateAdminStorageObject(b.material_key,"material");await validatePrerequisites(module.id,undefined,b.position,b.prerequisites);const row=await db<any[]>("academy_lessons","select=*",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify({...b,module_id:module.id})});res.status(201).json(row[0]); }));
academyAdminRouter.get("/payments", asyncHandler(async (req,res)=>{
  const status=z.enum(["pending","approved","rejected","all"]).default("pending").parse(req.query.status);
  const statusFilter=status==="all"?"":`&status=eq.${status}`;
  const payments=await db<any[]>("academy_payments",`select=*&order=created_at.desc${statusFilter}`);
  const enriched=await Promise.all(payments.map(async(payment:any)=>{
    const profile=await prismaClient.userProfile.findUnique({where:{userId:payment.student_id},select:{fullName:true}});
    let itemTitle="Unknown item";
    if(payment.item_type==="course")itemTitle=(await db<any[]>("academy_courses",`select=title&id=eq.${id(payment.item_id)}&limit=1`))[0]?.title||itemTitle;
    else {
      const batch=(await db<any[]>("academy_internship_batches",`select=title&id=eq.${id(payment.item_id)}&limit=1`))[0];
      if(batch)itemTitle=batch.title;
      else itemTitle=(await prismaClient.internship.findFirst({where:{id:payment.item_id},select:{title:true}}))?.title||itemTitle;
    }
    return {...payment,student_name:profile?.fullName||"Student",item_title:itemTitle};
  }));
  res.json(enriched);
}));
academyAdminRouter.patch("/payments/:id", asyncHandler<AuthedRequest>(async (req,res)=>{
  const b=z.object({status:z.enum(["approved","rejected"]),rejection_reason:z.string().trim().min(3).max(1000).optional()}).parse(req.body);
  const payment=(await db<any[]>("academy_payments",`select=*&id=eq.${id(String(req.params.id))}&status=eq.pending`))[0];
  if(!payment)return res.status(404).json({error:"Pending payment not found"});
  if(!canReviewPayment(payment.status,b.status,b.rejection_reason))return res.status(422).json({error:"A rejection reason is required"});

  // Legacy YDS internships live in the existing YDS database. Activate that enrollment
  // transactionally first; only then finalize the Academy payment. Retrying is idempotent.
  if(b.status==="approved"&&payment.item_type==="internship"){
    const batch=(await db<any[]>("academy_internship_batches",`select=id&id=eq.${id(payment.item_id)}&limit=1`))[0];
    if(!batch){
      const claimed=await db<any[]>("rpc/academy_claim_legacy_payment_approval","",{method:"POST",body:JSON.stringify({p_payment_id:payment.id,p_reviewed_by:req.user!.id})});
      if(!claimed[0])return res.status(409).json({error:"This legacy internship payment is already being reviewed"});
      try {
        const internship=await prismaClient.internship.findFirst({where:{id:payment.item_id,isPublished:true}});
        if(!internship)throw Object.assign(new Error("Internship is no longer published"),{status:409});
        const existing=await prismaClient.enrollment.findUnique({where:{userId_internshipId:{userId:payment.student_id,internshipId:internship.id}}});
        if(!existing&&internship.seats>0&&await prismaClient.enrollment.count({where:{internshipId:internship.id}})>=internship.seats)throw Object.assign(new Error("No internship seats are available"),{status:409});
        await prismaClient.$transaction(async tx=>{
          const app=await tx.application.upsert({where:{userId_internshipId:{userId:payment.student_id,internshipId:internship.id}},create:{userId:payment.student_id,internshipId:internship.id,status:"APPROVED"},update:{status:"APPROVED"}});
          const enrolled=await tx.enrollment.findUnique({where:{userId_internshipId:{userId:payment.student_id,internshipId:internship.id}}});
          if(!enrolled){
            if(internship.seats>0&&await tx.enrollment.count({where:{internshipId:internship.id}})>=internship.seats)throw Object.assign(new Error("No internship seats are available"),{status:409});
            await tx.enrollment.create({data:{userId:payment.student_id,internshipId:internship.id,startDate:new Date(),endDate:new Date(Date.now()+internship.durationMonths*30*86400000)}});
            await tx.notification.create({data:{userId:payment.student_id,type:"APPLICATION",title:"Internship enrollment activated",body:`Payment verified for ${internship.title}. Your enrollment is active.`}});
          }
          void app;
        });
        const updated=await db<any[]>("rpc/academy_review_payment","",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify({p_payment_id:payment.id,p_status:b.status,p_reviewed_by:req.user!.id,p_rejection_reason:b.rejection_reason||null})});
        if(!updated[0])throw Object.assign(new Error("Payment review did not complete; retry the review"),{status:409});
        return res.json(updated[0]);
      } catch(error) {
        await db("rpc/academy_release_legacy_payment_claim","",{method:"POST",body:JSON.stringify({p_payment_id:payment.id,p_reviewed_by:req.user!.id})});
        throw error;
      }
    }
  }

  // The Academy RPC locks the pending payment and commits its review plus Academy
  // enrollment in one database transaction. Any database error is returned upstream.
  const updated=await db<any[]>("rpc/academy_review_payment","",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify({p_payment_id:payment.id,p_status:b.status,p_reviewed_by:req.user!.id,p_rejection_reason:b.rejection_reason||null})});
  if(!updated[0])return res.status(409).json({error:"Payment was already reviewed"});
  res.json(updated[0]);
}));
academyAdminRouter.get("/internship-batches",asyncHandler(async(_req,res)=>res.json(await db("academy_internship_batches","select=*&order=created_at.desc"))));
academyAdminRouter.post("/internship-batches",asyncHandler(async(req,res)=>{const b=z.object({title:text(180),description:text(10000),duration_days:z.number().int().min(1).max(730),price:z.number().min(0),starts_at:z.string().datetime().nullable().optional(),ends_at:z.string().datetime().nullable().optional(),published:z.boolean().default(false)}).parse(req.body);const r=await db<any[]>("academy_internship_batches","select=*",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify(b)});res.status(201).json(r[0]);}));
academyAdminRouter.post("/internship-batches/:id/tasks",asyncHandler(async(req,res)=>{const b=z.object({title:text(180),description:text(10000),due_at:z.string().datetime().nullable().optional(),position:z.number().int().min(0).default(0)}).parse(req.body);const r=await db<any[]>("academy_internship_tasks","select=*",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify({...b,batch_id:String(req.params.id)})});res.status(201).json(r[0]);}));
academyAdminRouter.get("/submissions",asyncHandler(async(_req,res)=>res.json(await db("academy_submissions","select=*&order=created_at.desc"))));
academyAdminRouter.get("/lesson-submissions",asyncHandler(async(_req,res)=>res.json(await db("academy_lesson_submissions","select=*&order=created_at.desc"))));
academyAdminRouter.get("/completion-eligibility",asyncHandler(async(_req,res)=>res.json(await db("academy_completion_eligibility","select=*&eligible=eq.true"))));
academyAdminRouter.patch("/lesson-submissions/:id",asyncHandler<AuthedRequest>(async(req,res)=>{const b=z.object({score:z.number().int().min(0).max(100),feedback:text(4000),approved:z.boolean()}).parse(req.body);const r=await db<any[]>("academy_lesson_submissions",`id=eq.${id(String(req.params.id))}`,{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({...b,evaluated_by:req.user!.id,evaluated_at:new Date().toISOString()})});res.json(r[0]);}));
academyAdminRouter.patch("/submissions/:id",asyncHandler<AuthedRequest>(async(req,res)=>{const b=z.object({score:z.number().int().min(0).max(100),feedback:text(4000),approved:z.boolean()}).parse(req.body);const r=await db<any[]>("academy_submissions",`id=eq.${id(String(req.params.id))}`,{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({...b,evaluated_by:req.user!.id,evaluated_at:new Date().toISOString()})});res.json(r[0]);}));
academyAdminRouter.post("/certificates",asyncHandler<AuthedRequest>(async(req,res)=>{const b=z.object({student_id:text(100),item_type:z.enum(["course","internship"]),item_id:text(100),approved:z.literal(true)}).parse(req.body);const complete=await db<any[]>("academy_completion_eligibility",`select=*&student_id=eq.${id(b.student_id)}&item_type=eq.${b.item_type}&item_id=eq.${id(b.item_id)}&eligible=eq.true&limit=1`);if(!complete.length)return res.status(422).json({error:"Successful completion is not established"});const existing=await db<any[]>("academy_certificates",`select=id&student_id=eq.${id(b.student_id)}&item_type=eq.${b.item_type}&item_id=eq.${id(b.item_id)}&revoked=eq.false&limit=1`);if(existing.length)return res.status(409).json({error:"An active certificate has already been issued for this item"});const itemTitle=complete[0].item_title;const profile=await prismaClient.userProfile.findUnique({where:{userId:b.student_id},select:{fullName:true}});const r=await db<any[]>("academy_certificates","select=*",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify({certificate_number:`YDSA-${new Date().getUTCFullYear()}-${crypto.randomBytes(5).toString("hex").toUpperCase()}`,student_id:b.student_id,student_name:profile?.fullName||"Student",item_type:b.item_type,item_id:b.item_id,item_title:itemTitle,issued_by:req.user!.id})});res.status(201).json(r[0]);}));
return { academyRouter, academyAdminRouter, hasVerifiedInternshipPayment };
}

const defaultAcademyRouters = createAcademyRouters();
export const academyRouter = defaultAcademyRouters.academyRouter;
export const academyAdminRouter = defaultAcademyRouters.academyAdminRouter;
export const hasVerifiedInternshipPayment = defaultAcademyRouters.hasVerifiedInternshipPayment;


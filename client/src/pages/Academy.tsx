import { FormEvent, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, fmtDate, getToken, apiUrl } from "../api";
import { useAuth } from "../auth";
import { Empty, ErrorBox, Loading, useLoad, useToast, Badge, tone } from "../ui";

async function upload(file: File, kind: string, context = "") {
  const token = getToken();
  const response = await fetch(`${apiUrl(`/academy/upload?kind=${kind}${context ? `&${context}` : ""}`)}`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": file.type }, body: file });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Upload failed");
  return data.key as string;
}

export function PaymentForm({ itemType, itemId, done }: { itemType: "course" | "internship"; itemId: string; done?: () => void }) {
  const toast = useToast(); const info = useLoad(() => api<any>(`/academy/payment-info?item_type=${itemType}&item_id=${encodeURIComponent(itemId)}`), [itemType,itemId]); const [busy, setBusy] = useState(false);
  const [qrImageFailed, setQrImageFailed] = useState(false);
  const qrUrl = info.data?.qr_url;
  useEffect(() => setQrImageFailed(false), [qrUrl]);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f=e.currentTarget; const data=new FormData(f); const file=data.get("proof") as File;
    if (!file?.size) { toast("Choose a payment screenshot", "err"); return; }
    setBusy(true);
    try { const proof_key=await upload(file,"proof"); await api("/academy/payments",{method:"POST",body:{item_type:itemType,item_id:itemId,transaction_reference:String(data.get("reference")),proof_key}}); toast("Payment submitted for manual verification"); f.reset(); done?.(); }
    catch(err:any){toast(err.message,"err");} finally{setBusy(false);}
  }
  return <div className="card" style={{marginTop:16}}><h3>Pay by FamPay QR</h3>
    {info.loading ? <Loading/> : info.error ? <ErrorBox text={info.error}/> : <>
      {qrUrl && !qrImageFailed ? <img key={qrUrl} src={qrUrl} alt="YDS Academy FamPay payment QR" onError={() => setQrImageFailed(true)} style={{width:"min(100%, 320px)",maxWidth:"100%",height:"auto",aspectRatio:"1 / 1",objectFit:"contain",boxSizing:"border-box",padding:8,background:"#fff",borderRadius:12}}/> : <p className="muted" role="status">{qrImageFailed ? "The configured FamPay QR could not be loaded. Please contact the Academy administrator before making a payment." : "Payment QR has not been configured by the Academy administrator yet."}</p>}
      <p className="muted">Pay the amount shown for this item: {info.data?.amount ? `₹${info.data.amount}` : "not configured"}. The server checks the configured amount again when you submit.</p>
      <form className="f" onSubmit={submit}><label className="l">Transaction reference<input name="reference" required minLength={4} maxLength={120}/></label><label className="l">Payment screenshot<input name="proof" type="file" accept="image/png,image/jpeg,image/webp" required/></label><button className="btn primary" disabled={busy}>{busy?"Submitting…":"Submit payment for review"}</button></form>
    </>}
  </div>;
}

export function Academy() {
  const { data,loading,error }=useLoad(()=>api<any[]>("/academy/courses"));
  return <section className="block"><div className="container"><h1>YDS Academy</h1><p className="sub">Technical courses, guided lessons and practical learning from Yasin Digital Solutions.</p><p><Link className="btn" to="/academy/dashboard">Student dashboard</Link></p>
    {loading?<Loading/>:error?<ErrorBox text={error}/>:!data?.length?<Empty text="No courses are published yet."/>:<div className="grid">{data.map(c=><Link className="card" key={c.id} to={`/academy/courses/${c.id}`}>{c.thumbnail_key&&<div className="tag">Course thumbnail</div>}<h3>{c.title}</h3><p className="muted">{c.category} · ₹{c.price}</p><p>{c.description.slice(0,180)}</p></Link>)}</div>}</div></section>;
}

export function AcademyCourse() {
  const { id }=useParams();const {me}=useAuth();const [showPay,setShowPay]=useState(false);const {data,loading,error}=useLoad(()=>api<any>(`/academy/courses/${id}`),[id]);
  if(loading)return <div className="container" style={{padding:40}}><Loading/></div>;if(error||!data)return <div className="container" style={{padding:40}}><ErrorBox text={error||"Course not found"}/></div>;
  return <section className="block"><div className="container" style={{maxWidth:850}}><Link to="/academy">← Academy</Link><h1>{data.title}</h1><div className="tags"><span className="tag">{data.category}</span><span className="tag">₹{data.price}</span></div><p>{data.description}</p>
    <h2>Course curriculum</h2>{data.modules.map((m:any)=><div className="card" key={m.id}><h3>{m.title}</h3>{m.description&&<p>{m.description}</p>}{m.lessons.map((l:any)=><div key={l.id} className="row" style={{justifyContent:"space-between",borderTop:"1px solid var(--border)",padding:"10px 0"}}><span>{l.title} <Badge>{l.kind}</Badge></span><span className="muted">{Math.ceil(l.duration_seconds/60)} min</span></div>)}</div>)}
    {!me?<p><Link className="btn primary" to="/login">Login to enroll</Link></p>:<button className="btn primary" onClick={()=>setShowPay(!showPay)}>{showPay?"Close enrollment":"Enroll with payment"}</button>}{showPay&&<PaymentForm itemType="course" itemId={data.id}/>}
    <p className="muted">Access activates after an administrator verifies the payment. Uploaded proof stays private.</p></div></section>;
}

export function AcademyDashboard() {
  const {me}=useAuth();const {data,loading,error,reload}=useLoad(()=>api<any>("/academy/me"));const [lesson,setLesson]=useState<any>(null);const [answers,setAnswers]=useState<number[]>([]);const [attempt,setAttempt]=useState<any>(null);
  async function open(id:string){try{const x=await api<any>(`/academy/lessons/${id}`);const test=x.kind==="quiz"?await api<any>(`/academy/lessons/${id}/start`,{method:"POST"}):null;setLesson(x);setAttempt(test);setAnswers([]);}catch(e:any){setLesson({error:e.message});}}
  async function finish(){try{await api("/academy/progress",{method:"POST",body:{lesson_id:lesson.id,completed:true,...(lesson.kind==="quiz"?{answer:answers}:{})}});reload();setLesson(null);}catch(e:any){setLesson({...lesson,error:e.message});}}
  async function submitLesson(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=e.currentTarget,d=new FormData(f);try{const file=d.get("file") as File;if(!file?.size)throw new Error("Choose a submission file");const submission_key=await upload(file,"submission",`lesson_id=${encodeURIComponent(lesson.id)}`);await api("/academy/lesson-submissions",{method:"POST",body:{lesson_id:lesson.id,submission_key,notes:String(d.get("notes")||"")}});setLesson({...lesson,submitted:true});f.reset();}catch(e:any){setLesson({...lesson,error:e.message});}}
  if(loading)return <div className="container" style={{padding:40}}><Loading/></div>;if(error)return <div className="container" style={{padding:40}}><ErrorBox text={error}/></div>;
  return <section className="block"><div className="container"><h1>Academy student dashboard</h1><p className="muted">{me?.profile?.fullName||me?.email}</p><h2>My courses</h2>{!data?.courses?.length?<Empty text="No active course enrollments. Submit payment and wait for admin verification."/>:data.courses.map((e:any)=><div className="card" key={e.id}><h3>{e.course.title}</h3><Badge tone={tone(e.status)}>{e.status}</Badge><p className="muted">Started {fmtDate(e.created_at)}</p>{e.modules?.map((m:any)=><div key={m.id}><h4>{m.title}</h4>{m.lessons?.map((l:any)=>{const p=e.progress?.find((x:any)=>x.lesson_id===l.id);return <div key={l.id} className="row" style={{justifyContent:"space-between",padding:"7px 0"}}><span>{l.title} · {l.kind} {p?.completed&&<Badge tone="good">Complete</Badge>}</span><button className="btn sm" onClick={()=>open(l.id)}>Open</button></div>})}</div>)}</div>)}
  <h2>My payments</h2>{!data?.payments?.length?<Empty text="No payment submissions yet."/>:data.payments.map((p:any)=><div className="card" key={p.id}><b>{p.item_type} payment · ₹{p.amount}</b> <Badge tone={tone(p.status)}>{p.status}</Badge><p className="muted">Reference {p.transaction_reference} · {fmtDate(p.created_at)}</p>{p.rejection_reason&&<p className="alert err">Reason: {p.rejection_reason}</p>}</div>)}
  <h2>Internship batches</h2>{data?.internships?.filter((e:any)=>e.batch).map((e:any)=><div className="card" key={e.id}><h3>{e.batch.title}</h3><p>{e.batch.duration_days} day programme · {e.status}</p>{e.tasks?.map((t:any)=><form className="f" key={t.id} onSubmit={async(ev)=>{ev.preventDefault();const f=ev.currentTarget,d=new FormData(f);try{const file=d.get("file") as File;const submission_key=await upload(file,"submission",`task_id=${encodeURIComponent(t.id)}`);await api("/academy/internship-submissions",{method:"POST",body:{task_id:t.id,submission_key,notes:String(d.get("notes")||"")}});f.reset();reload()}catch(x:any){window.alert(x.message)}}}><b>{t.title}</b><p>{t.description}</p><label className="l">Project file<input name="file" type="file" required/></label><label className="l">Notes<textarea name="notes"/></label><button className="btn sm primary">Submit task</button></form>)}</div>)}<BatchList/>
  {data?.certificates?.length>0&&<><h2>Certificates</h2>{data.certificates.map((c:any)=><p key={c.id}>{c.item_title} · {c.certificate_number} <a className="btn sm" href={apiUrl(`/academy/certificates/${c.certificate_number}.pdf`)}>Download PDF</a></p>)}</>}
  {lesson&&<div className="card" style={{marginTop:20}}><button className="btn sm" onClick={()=>setLesson(null)}>Close lesson</button>{lesson.error?<ErrorBox text={lesson.error}/>:<><h2>{lesson.title}</h2><p>{lesson.body}</p>{lesson.kind==="quiz"&&<p className="muted">Timed assessment · deadline {attempt?.expires_at?new Date(attempt.expires_at).toLocaleTimeString():"starting"}</p>}{lesson.video_url&&<video controls src={lesson.video_url} style={{width:"100%"}}/>}{lesson.material_url&&<p><a href={lesson.material_url} target="_blank" rel="noreferrer">Open private material</a></p>}{lesson.kind==="quiz"&&lesson.quiz.map((q:any,i:number)=><fieldset key={i}><legend>{q.question}</legend>{q.options.map((o:string,j:number)=><label key={j} style={{display:"block"}}><input type="radio" name={`q${i}`} checked={answers[i]===j} onChange={()=>setAnswers(a=>{const n=[...a];n[i]=j;return n})}/>{o}</label>)}</fieldset>)}{["lab","assignment"].includes(lesson.kind)?lesson.submitted?<p className="alert ok">Submission received. A mentor will evaluate it.</p>:<form className="f" onSubmit={submitLesson}><label className="l">Your code, file or project submission<input name="file" type="file" required/></label><label className="l">Notes<textarea name="notes" maxLength={10000}/></label><button className="btn primary">Submit for mentor review</button></form>:<button className="btn primary" onClick={finish}>{lesson.kind==="quiz"?"Submit timed test":"Mark lesson complete"}</button>}</>}</div>}
  </div></section>;
}
function BatchList(){const {data,loading,error,reload}=useLoad(()=>api<any[]>("/academy/internship-batches"));return <>{loading?<Loading/>:error?<ErrorBox text={error}/>:!data?.length?<Empty text="No internship batches are open."/>:<div className="grid">{data.map(b=><div className="card" key={b.id}><h3>{b.title}</h3><p>{b.description}</p><p className="muted">{b.duration_days} days · ₹{b.price}</p><PaymentForm itemType="internship" itemId={b.id} done={reload}/></div>)}</div>}</>;}


import { Meter } from "../Presentation";
import { Tasks } from "./Tasks";
import { FormEvent, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { api, apiUrl, fmtDate, monthName } from "../api";
import { useAuth } from "../auth";
import { Badge, Empty, ErrorBox, Loading, tone, useLoad, useToast } from "../ui";

function ChangePassword() {
  const toast = useToast(); const [err, setErr] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = e.currentTarget; const d = new FormData(f); setErr("");
    try { await api("/auth/change-password", { method: "POST", body: { currentPassword: d.get("c"), newPassword: d.get("n") } }); toast("Password changed"); f.reset(); }
    catch (x: any) { setErr(x.message); }
  }
  return (
    <details style={{ marginTop: 30 }}><summary style={{ cursor: "pointer", fontWeight: 600 }}>Change password</summary>
      <form className="f" onSubmit={submit} style={{ marginTop: 10 }}>
        <label className="l">Current password<input name="c" type="password" required autoComplete="current-password" /></label>
        <label className="l">New password (8+ characters)<input name="n" type="password" required minLength={8} maxLength={72} autoComplete="new-password" /></label>
        {err && <ErrorBox text={err} />}<button className="btn">Update password</button>
      </form>
    </details>
  );
}

function Notifications() {
  const { data, reload } = useLoad(() => api<any[]>("/me/notifications"));
  if (!data?.length) return null;
  const unread = data.filter((n) => !n.readAt).length;
  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <div className="row" style={{ justifyContent: "space-between" }}><b>Notifications {unread > 0 && <Badge tone="good">{unread} new</Badge>}</b>
        {unread > 0 && <button className="btn sm" onClick={async () => { await api("/me/notifications/read", { method: "POST" }); reload(); }}>Mark all read</button>}</div>
      {data.slice(0, 5).map((n) => <p key={n.id} style={{ margin: "8px 0 0", opacity: n.readAt ? 0.6 : 1 }}><b>{n.title}</b> <span className="muted">{n.body} · {fmtDate(n.createdAt)}</span></p>)}
    </div>
  );
}

function Intern() {
  const toast = useToast();
  const apps = useLoad(() => api<any[]>("/me/applications"));
  const enr = useLoad(() => api<any[]>("/me/enrollments"));
  const certs = useLoad(() => api<any[]>("/me/certificates"));
  const [open, setOpen] = useState<string | null>(null);
  const prog = useLoad(() => (open ? api<any[]>(`/me/progress/${open}`) : Promise.resolve([])), [open]);
  async function submit(e: FormEvent<HTMLFormElement>, enrollmentId: string) {
    e.preventDefault(); const f = e.currentTarget; const d = new FormData(f);
    try { await api("/me/progress", { method: "POST", body: { enrollmentId, summary: d.get("summary") } }); toast("Progress saved"); f.reset(); prog.reload(); }
    catch (x: any) { toast(x.message, "err"); }
  }
  return (
    <>
      <h2>Project work</h2><Tasks/><h2>My internships</h2>
      {enr.loading ? <Loading /> : !enr.data?.length ? <Empty text="You are not enrolled in an internship yet. Approved applications appear here." /> :
        enr.data.map((e) => (
          <div className="card" key={e.id} style={{ marginBottom: 14 }}>
            <div className="row" style={{ justifyContent: "space-between" }}><h3 style={{ margin: 0 }}>{e.internship.title}</h3><Badge tone={tone(e.status)}>{e.status}</Badge></div>
            <p className="muted">{fmtDate(e.startDate)} to {fmtDate(e.endDate)} · Mentor: {e.mentor?.name || "to be assigned"} · Attendance: {e.attendance.present}/{e.attendance.total} ({e.attendance.percent}%)</p><Meter label="Attendance" value={e.attendance.present} max={e.attendance.total}/>
            {e.certificate && !e.certificate.revoked && <p>Certificate: <Link to={`/verify/${e.certificate.certificateId}`}>{e.certificate.certificateId}</Link> <a className="btn sm primary" href={apiUrl(`/certificates/${e.certificate.certificateId}/pdf`)} target="_blank" rel="noopener noreferrer">Download certificate (PDF)</a></p>}
            {e.status === "ACTIVE" && <form className="f" onSubmit={(ev) => submit(ev, e.id)}><label className="l">Today’s progress<textarea name="summary" required minLength={5} maxLength={3000} /></label><button className="btn primary sm">Submit progress</button></form>}
            <button className="btn sm" style={{ marginTop: 10 }} onClick={() => setOpen(open === e.id ? null : e.id)}>{open === e.id ? "Hide history" : "Progress history"}</button>
            {open === e.id && (prog.loading ? <Loading /> : !prog.data?.length ? <p className="muted">No entries yet.</p> : <div className="tablewrap" style={{ marginTop: 10 }}><table><tbody>{prog.data.map((p) => <tr key={p.id}><td style={{ whiteSpace: "nowrap" }}>{fmtDate(p.date)}</td><td>{p.summary}</td></tr>)}</tbody></table></div>)}
          </div>
        ))}
      <h2>My applications</h2>
      {apps.loading ? <Loading /> : !apps.data?.length ? <Empty text="No applications yet." /> :
        <div className="tablewrap"><table><thead><tr><th>Internship</th><th>Applied</th><th>Status</th></tr></thead><tbody>{apps.data.map((a) => <tr key={a.id}><td>{a.internship.title}</td><td>{fmtDate(a.createdAt)}</td><td><Badge key={a.status} tone={tone(a.status)}>{a.status}</Badge></td></tr>)}</tbody></table></div>}
      <p><Link className="btn" to="/internships">Browse internships</Link></p>
      <h2>My certificates</h2>
      {!certs.data?.length ? <Empty text="No certificates issued yet." /> : certs.data.map((c) => <div className="card" key={c.certificateId} style={{ marginBottom: 10 }}><b>{c.enrollment.internship.title}</b><br />ID: <Link to={`/verify/${c.certificateId}`}>{c.certificateId}</Link> · Issued {fmtDate(c.issuedAt)}<br /><a className="btn sm primary" style={{ marginTop: 8 }} href={apiUrl(`/certificates/${c.certificateId}/pdf`)} target="_blank" rel="noopener noreferrer">Download certificate (PDF)</a></div>)}
    </>
  );
}

function Employee() {
  const { data, loading, error } = useLoad(() => api<any[]>("/me/payslips"));
  const { me } = useAuth();
  return (
    <>
      <h2>My payslips</h2>
      {loading ? <Loading /> : error ? <ErrorBox text={error} /> : !data?.length ? <Empty text="No published payslips yet." /> :
        data.map((p) => (
          <div className="card" key={p.id} style={{ marginBottom: 12 }}>
            <h3>{monthName(p.month)} {p.year}</h3>
            <table><tbody><tr><th>Employee</th><td>{me?.profile?.fullName} ({me?.email})</td></tr><tr><th>Basic</th><td>₹{p.basic}</td></tr><tr><th>Allowances</th><td>₹{p.allowances}</td></tr><tr><th>Deductions</th><td>₹{p.deductions}</td></tr><tr><th>Net pay</th><td><b>₹{p.net}</b></td></tr></tbody></table>
            <button className="btn sm" style={{ marginTop: 8 }} onClick={() => window.print()}>Print</button>
          </div>
        ))}
    </>
  );
}

export function Portal() {
  const { me, loading } = useAuth();
  if (loading) return <div className="container" style={{ padding: 40 }}><Loading /></div>;
  if (!me) return <Navigate to="/login" replace />;
  if (me.role === "ADMIN") return <Navigate to="/admin" replace />;
  return (
    <section className="block"><div className="container">
      <h1>{me.role === "INTERN" ? "Student Portal" : "Employee Portal"}</h1>
      <p className="muted">Signed in as {me.profile?.fullName || me.email}</p>
      <Notifications />
      {me.role === "INTERN" ? <Intern /> : <Employee />}
      <ChangePassword />
    </div></section>
  );
}

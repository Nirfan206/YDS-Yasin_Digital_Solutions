import { Link } from "react-router-dom";
import {Counter,Reveal} from "../Motion";
import { Tasks } from "./Tasks";
import { useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { api, apiUrl, fmtDate, monthName, getToken } from "../api";
import { Badge, Empty, ErrorBox, Loading, Pager, tone, useLoad, useToast, confirmDo } from "../ui";
import { AcademyAdmin } from "./AcademyAdmin";

const TABS = ["Overview", "Student Email Directory", "Tasks", "Applications", "Enrollments", "Certificates", "Internships", "Academy", "Inquiries", "Messages", "Employees & Payslips", "Users", "Content"] as const;
type Tab = (typeof TABS)[number];
const nm = (u: any) => u?.profile?.fullName || u?.email || "";

export function Admin() {
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<Tab>("Overview");
  return (
    <section className="block"><div className="container">
      <h1>Admin Console</h1>
      <div className="console"><nav className="tabs" aria-label="Administration"><Link className="btn" to="/admin/experience">Global Experience</Link><input type="search" aria-label="Find admin section" placeholder="Find section" value={query} onChange={e=>setQuery(e.target.value)}/>{TABS.filter(t=>t.toLowerCase().includes(query.trim().toLowerCase())).map((t) => <button key={t} aria-pressed={tab===t} className={t === tab ? "on" : ""} onClick={() => setTab(t)}>{t}</button>)}</nav><div><Reveal key={tab}><h2>{tab}</h2></Reveal>{tab==="Tasks" && <Tasks admin/>}
      {tab==="Student Email Directory"&&<StudentEmailDirectory/>}{tab === "Overview" && <Overview />}{tab === "Applications" && <Applications />}{tab === "Enrollments" && <Enrollments />}
      {tab === "Certificates" && <Certificates />}{tab === "Internships" && <InternshipsAdmin />}{tab === "Inquiries" && <Inquiries />}
      {tab === "Academy" && <AcademyAdmin />}
      {tab === "Messages" && <Messages />}{tab === "Employees & Payslips" && <Hr />}{tab === "Users" && <Users />}{tab === "Content" && <Content />}
    </div></div></div></section>
  );
}

function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return <div className="tablewrap"><table><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
}
function Paged<T>({ path, render, head, empty, extra = "" }: { path: string; head: string[]; empty: string; extra?: string; render: (row: T, reload: () => void) => React.ReactNode }) {
  const [page, setPage] = useState(1);
  const { data, loading, error, reload } = useLoad(() => api<{ items: T[]; total: number }>(`${path}?page=${page}${extra}`), [page, extra, path]);
  if (loading) return <Loading />;
  if (error) return <ErrorBox text={error} />;
  if (!data?.items.length) return <Empty text={empty} />;
  return <><Table head={head}>{data.items.map((r) => render(r, reload))}</Table><Pager page={page} total={data.total} onPage={setPage} /></>;
}

function useAct() {
  const toast = useToast();
  return async (fn: () => Promise<unknown>, ok: string, done?: () => void) => {
    try { await fn(); toast(ok); done?.(); } catch (e: any) { toast(e.message, "err"); }
  };
}

function Overview() {
  const { data, loading, error } = useLoad(() => api<any>("/admin/stats"));
  if (loading) return <Loading />; if (error || !data) return <ErrorBox text={error} />;
  const cards: [string, number][] = [["Registered users", data.users], ["Internship applications", data.applications], ["Pending applications", data.pending], ["Approved applications", data.approved],
    ["Active internships", data.activeInternships], ["Completed internships", data.completedInternships], ["Service inquiries", data.inquiries], ["Quotations", data.quotations], ["Certificates issued", data.certificates]];
  return (
    <>
      <div className="grid">{cards.map(([k, v]) => <div className="card" key={k}><div className="stat"><Counter value={v}/></div><div className="muted">{k}</div></div>)}</div>
      <h3>Recent activity</h3>
      {!data.recent.length ? <Empty text="No activity yet." /> : <Table head={["When", "Action", "Detail"]}>{data.recent.map((r: any) => <tr key={r.id}><td>{new Date(r.createdAt).toLocaleString()}</td><td>{r.action}</td><td>{r.detail}</td></tr>)}</Table>}
    </>
  );
}

function Applications() {
  const act = useAct();
  const [status, setStatus] = useState("PENDING");
  const mentors = useLoad(() => api<any[]>("/admin/mentors"));
  const [mentorId, setMentorId] = useState("");
  return (
    <>
      <div className="row" style={{ marginBottom: 12 }}>
        <select value={status} onChange={(e) => setStatus(e.target.value)} style={{ maxWidth: 180 }} aria-label="Status filter"><option value="PENDING">Pending</option><option value="APPROVED">Approved</option><option value="REJECTED">Rejected</option><option value="">All</option></select>
        <select value={mentorId} onChange={(e) => setMentorId(e.target.value)} style={{ maxWidth: 220 }} aria-label="Mentor for approvals"><option value="">Assign mentor on approve (optional)</option>{mentors.data?.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
      </div>
      <Paged<any> path="/admin/applications" extra={status ? `&status=${status}` : ""} head={["Student", "Internship", "Applied", "Status", ""]} empty="No applications."
        render={(a, reload) => <tr key={a.id}><td>{nm(a.user)}<br /><small className="muted">{a.user.email} {a.user.profile?.phone}</small></td><td>{a.internship.title}</td><td>{fmtDate(a.createdAt)}</td><td><Badge tone={tone(a.status)}>{a.status}</Badge></td>
          <td><div className="row">{a.status === "PENDING" && <>
            <button className="btn sm primary" onClick={() => confirmDo("Approve this application without sending an email?") && act(() => api(`/admin/applications/${a.id}`, { method: "PATCH", body: { status: "APPROVED", mentorId: mentorId || undefined } }), "Application approved; student can see the in-app notification.", reload)}>Approve</button>
            <button className="btn sm danger" onClick={() => confirmDo("Reject this application without sending an email?") && act(() => api(`/admin/applications/${a.id}`, { method: "PATCH", body: { status: "REJECTED" } }), "Application rejected.", reload)}>Reject</button>
          </>}</div></td></tr>} />
      <h3 style={{ marginTop: 26 }}>Mentors</h3>
      <MentorForm onDone={mentors.reload} />
      {!!mentors.data?.length && <p className="muted">{mentors.data.map((m) => `${m.name} (${m.email})`).join(" · ")}</p>}
    </>
  );
}
function MentorForm({ onDone }: { onDone: () => void }) {
  const act = useAct();
  return <form className="row" onSubmit={(e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = e.currentTarget; const d = new FormData(f); act(() => api("/admin/mentors", { method: "POST", body: { name: d.get("name"), email: d.get("email") } }), "Mentor added", () => { f.reset(); onDone(); }); }}>
    <input name="name" placeholder="Mentor name" required style={{ maxWidth: 200 }} /><input name="email" type="email" placeholder="Mentor email" required style={{ maxWidth: 240 }} /><button className="btn sm">Add mentor</button></form>;
}

function Enrollments() {
  const act = useAct(); const [sel, setSel] = useState<any>(null);
  return (
    <>
      <Paged<any> path="/admin/enrollments" head={["Student", "Internship", "Period", "Status", "Attendance", "Progress", ""]} empty="No enrollments yet. Approve an application first."
        render={(e, reload) => <tr key={e.id}><td>{nm(e.user)}</td><td>{e.internship.title}<br /><small className="muted">Mentor: {e.mentor?.name || "none"}</small></td><td>{fmtDate(e.startDate)} to {fmtDate(e.endDate)}</td>
          <td><Badge tone={tone(e.status)}>{e.status}</Badge></td><td>{e.attendancePresent}/{e.attendanceTotal} ({e.attendancePercent}%)</td><td>{e.progressCount}</td>
          <td><div className="row"><button className="btn sm" onClick={() => setSel(e)}>Attendance / progress</button>
            {e.status === "ACTIVE" && <button className="btn sm" onClick={() => confirmDo("Mark as COMPLETED?") && act(() => api(`/admin/enrollments/${e.id}`, { method: "PATCH", body: { status: "COMPLETED" } }), "Marked completed", reload)}>Mark completed</button>}
            {e.status === "ACTIVE" && <button className="btn sm danger" onClick={() => confirmDo("Mark as DROPPED?") && act(() => api(`/admin/enrollments/${e.id}`, { method: "PATCH", body: { status: "DROPPED" } }), "Marked dropped", reload)}>Drop</button>}
            {e.status === "COMPLETED" && !e.certificate && <button className="btn sm primary" onClick={() => confirmDo("Issue certificate? Attendance requirement is verified by the server.") && act(() => api("/admin/certificates", { method: "POST", body: { enrollmentId: e.id } }), "Certificate issued", reload)}>Issue certificate</button>}
            {e.certificate && <Badge tone={e.certificate.revoked ? "bad" : "good"}>{e.certificate.certificateId}</Badge>}</div></td></tr>} />
      {sel && <AttendancePanel e={sel} onClose={() => setSel(null)} />}
    </>
  );
}
function AttendancePanel({ e, onClose }: { e: any; onClose: () => void }) {
  const act = useAct();
  const att = useLoad(() => api<any[]>(`/admin/enrollments/${e.id}/attendance`), [e.id]);
  const prog = useLoad(() => api<any[]>(`/admin/enrollments/${e.id}/progress`), [e.id]);
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="card" style={{ marginTop: 20 }}>
      <div className="row" style={{ justifyContent: "space-between" }}><h3 style={{ margin: 0 }}>{nm(e.user)}: {e.internship.title}</h3><button className="btn sm" onClick={onClose}>Close</button></div>
      <form className="row" style={{ margin: "12px 0" }} onSubmit={(ev: FormEvent<HTMLFormElement>) => { ev.preventDefault(); const d = new FormData(ev.currentTarget); act(() => api(`/admin/enrollments/${e.id}/attendance`, { method: "POST", body: { date: d.get("date"), present: d.get("present") === "yes" } }), "Attendance saved", att.reload); }}>
        <input type="date" name="date" defaultValue={today} required style={{ maxWidth: 170 }} /><select name="present" style={{ maxWidth: 140 }}><option value="yes">Present</option><option value="no">Absent</option></select><button className="btn sm primary">Save attendance</button></form>
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))" }}>
        <div><b>Attendance</b>{!att.data?.length ? <p className="muted">None recorded.</p> : <Table head={["Date", "Present"]}>{att.data.slice(0, 30).map((a) => <tr key={a.id}><td>{fmtDate(a.date)}</td><td>{a.present ? "Yes" : "No"}</td></tr>)}</Table>}</div>
        <div><b>Daily progress</b>{!prog.data?.length ? <p className="muted">None submitted.</p> : <Table head={["Date", "Summary"]}>{prog.data.slice(0, 30).map((p) => <tr key={p.id}><td style={{ whiteSpace: "nowrap" }}>{fmtDate(p.date)}</td><td>{p.summary}</td></tr>)}</Table>}</div>
      </div>
    </div>
  );
}

function Certificates() {
  const act = useAct();
  return <Paged<any> path="/admin/certificates" head={["Certificate ID", "Student", "Programme", "Issued", "Status", ""]} empty="No certificates issued yet."
    render={(c, reload) => <tr key={c.id}><td>{c.certificateId}</td><td>{nm(c.enrollment.user)}</td><td>{c.enrollment.internship.title}</td><td>{fmtDate(c.issuedAt)}</td><td>{c.revoked ? <Badge tone="bad">Revoked: {c.revokedReason}</Badge> : <Badge tone="good">Valid</Badge>}</td>
      <td><div className="row">{!c.revoked && <a className="btn sm" href={apiUrl(`/certificates/${c.certificateId}/pdf`)} target="_blank" rel="noopener noreferrer">PDF</a>}{!c.revoked && <button className="btn sm danger" onClick={() => { const reason = window.prompt("Reason for revoking?"); if (reason && reason.length >= 3) act(() => api(`/admin/certificates/${c.id}/revoke`, { method: "POST", body: { reason } }), "Revoked", reload); }}>Revoke</button>}</div></td></tr>} />;
}

function InternshipsAdmin() {
  const act = useAct();
  const { data, loading, error, reload } = useLoad(() => api<any[]>("/admin/internships"));
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = e.currentTarget; const d = new FormData(f);
    act(() => api("/admin/internships", { method: "POST", body: { title: d.get("title"), category: d.get("category"), mode: d.get("mode"), durationMonths: Number(d.get("durationMonths")), eligibility: d.get("eligibility"), seats: Number(d.get("seats") || 0), isPublished: d.get("pub") === "on" } }), "Internship created", () => { f.reset(); reload(); });
  }
  return (
    <>
      <form className="f" onSubmit={create} style={{ maxWidth: 700, gridTemplateColumns: "1fr 1fr" }}>
        <label className="l">Title<input name="title" required minLength={3} /></label><label className="l">Category<input name="category" required /></label>
        <label className="l">Mode<select name="mode"><option value="ONLINE">Online</option><option value="OFFLINE">Offline</option><option value="PROJECT_BASED">Project based</option></select></label>
        <label className="l">Duration<select name="durationMonths"><option value="1">1 month</option><option value="3">3 months</option><option value="6">6 months</option></select></label>
        <label className="l">Seats (0 = unlimited)<input name="seats" type="number" min={0} defaultValue={0} /></label><label className="l">Published<input name="pub" type="checkbox" style={{ width: 20 }} /></label>
        <label className="l" style={{ gridColumn: "1 / -1" }}>Eligibility<textarea name="eligibility" required /></label><button className="btn primary" style={{ gridColumn: "1 / -1" }}>Create internship</button>
      </form>
      <h3>All internships</h3>
      {loading ? <Loading /> : error ? <ErrorBox text={error} /> : !data?.length ? <Empty text="None yet." /> :
        <Table head={["Title", "Mode", "Months", "Seats", "Applications", "Enrolled", "Published", ""]}>{data.map((i) => <tr key={i.id}><td>{i.title}</td><td>{i.mode}</td><td>{i.durationMonths}</td><td>{i.seats || "∞"}</td><td>{i._count.applications}</td><td>{i._count.enrollments}</td><td>{i.isPublished ? "Yes" : "No"}</td>
          <td><div className="row"><button className="btn sm" onClick={() => act(() => api(`/admin/internships/${i.id}`, { method: "PATCH", body: { isPublished: !i.isPublished } }), i.isPublished ? "Unpublished" : "Published", reload)}>{i.isPublished ? "Unpublish" : "Publish"}</button>
            <button className="btn sm danger" onClick={() => confirmDo("Delete this internship?") && act(() => api(`/admin/internships/${i.id}`, { method: "DELETE" }), "Deleted", reload)}>Delete</button></div></td></tr>)}</Table>}
    </>
  );
}

const INQ = ["NEW", "REVIEWING", "QUOTATION_SENT", "APPROVED", "IN_PROGRESS", "COMPLETED", "CANCELLED", "REJECTED"];
function Inquiries() {
  const act = useAct(); const [status, setStatus] = useState("");
  return (
    <>
      <select value={status} onChange={(e) => setStatus(e.target.value)} style={{ maxWidth: 220, marginBottom: 12 }} aria-label="Status filter"><option value="">All statuses</option>{INQ.map((s) => <option key={s}>{s}</option>)}</select>
      <Paged<any> path="/admin/inquiries" extra={status ? `&status=${status}` : ""} head={["Received", "From", "Service / details", "Status", "Notes", "Quotations"]} empty="No inquiries."
        render={(q, reload) => <tr key={q.id}><td>{fmtDate(q.createdAt)}</td><td>{q.name}<br /><small className="muted">{q.email} {q.phone} <a className="btn sm" href={`mailto:${q.email}`}>Email</a></small></td><td><b>{q.service}</b> {q.budget && <Badge>{q.budget}</Badge>}<br />{q.details}</td>
          <td><select value={q.status} onChange={(e) => act(() => api(`/admin/inquiries/${q.id}`, { method: "PATCH", body: { status: e.target.value } }), "Status updated", reload)}>{INQ.map((s) => <option key={s}>{s}</option>)}</select></td>
          <td><button className="btn sm" onClick={() => { const n = window.prompt("Internal notes", q.notes || ""); if (n !== null) act(() => api(`/admin/inquiries/${q.id}`, { method: "PATCH", body: { notes: n } }), "Notes saved", reload); }}>{q.notes ? "Edit notes" : "Add notes"}</button>{q.notes && <p className="muted">{q.notes}</p>}</td>
          <td>{q.quotations.map((x: any) => <div key={x.id}>₹{x.amount} <Badge tone={tone(x.status)}>{x.status}</Badge></div>)}
            <button className="btn sm" onClick={() => { const amount = window.prompt("Quotation amount (₹)"); if (!amount) return; const description = window.prompt("Quotation description"); if (!description) return; act(() => api(`/admin/inquiries/${q.id}/quotations`, { method: "POST", body: { amount, description } }), "Quotation recorded", reload); }}>New quotation</button></td></tr>} />
    </>
  );
}

function Messages() {
  const act = useAct();
  return <Paged<any> path="/admin/messages" head={["Received", "From", "Message", ""]} empty="No messages."
    render={(m, reload) => <tr key={m.id}><td>{fmtDate(m.createdAt)}</td><td>{m.name}<br /><small className="muted">{m.email}</small></td><td>{m.message}</td>
      <td><button className="btn sm" onClick={() => act(() => api(`/admin/messages/${m.id}`, { method: "PATCH", body: { handled: !m.handled } }), "Updated", reload)}>{m.handled ? "Handled ✓" : "Mark handled"}</button> <a className="btn sm" href={`mailto:${m.email}`}>Reply</a></td></tr>} />;
}

function Hr() {
  const act = useAct();
  const emps = useLoad(() => api<any[]>("/admin/employees"));
  const [tick, setTick] = useState(0);
  async function addEmp(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = e.currentTarget; const d = new FormData(f);
    act(() => api("/admin/employees", { method: "POST", body: { fullName: d.get("fullName"), email: d.get("email"), password: d.get("password"), employeeCode: d.get("code"), designation: d.get("designation"), joiningDate: d.get("joining") } }), "Employee created", () => { f.reset(); emps.reload(); });
  }
  async function addSlip(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = e.currentTarget; const d = new FormData(f);
    act(() => api("/admin/payslips", { method: "POST", body: { employeeId: d.get("employeeId"), month: Number(d.get("month")), year: Number(d.get("year")), basic: String(d.get("basic")), allowances: String(d.get("allowances") || "0"), deductions: String(d.get("deductions") || "0"), status: d.get("status") } }), "Payslip created", () => { f.reset(); setTick((x) => x + 1); });
  }
  return (
    <>
      <h3>Add employee</h3>
      <form className="f" onSubmit={addEmp} style={{ maxWidth: 700, gridTemplateColumns: "1fr 1fr" }}>
        <label className="l">Full name<input name="fullName" required /></label><label className="l">Email<input name="email" type="email" required /></label>
        <label className="l">Temporary password (12+)<input name="password" type="password" required minLength={12} maxLength={72} /></label><label className="l">Employee code<input name="code" required minLength={2} /></label>
        <label className="l">Designation<input name="designation" required /></label><label className="l">Joining date<input name="joining" type="date" required /></label>
        <button className="btn primary" style={{ gridColumn: "1 / -1" }}>Create employee</button>
      </form>
      <h3>Employees</h3>
      {emps.loading ? <Loading /> : !emps.data?.length ? <Empty text="No employees yet." /> : <Table head={["Code", "Name", "Designation", "Joined", "Active"]}>{emps.data.map((e) => <tr key={e.id}><td>{e.employeeCode}</td><td>{nm(e.user)}</td><td>{e.designation}</td><td>{fmtDate(e.joiningDate)}</td><td>{e.user.isActive ? "Yes" : "No"}</td></tr>)}</Table>}
      <h3>Create payslip</h3>
      <form className="f" onSubmit={addSlip} style={{ maxWidth: 700, gridTemplateColumns: "1fr 1fr" }}>
        <label className="l">Employee<select name="employeeId" required defaultValue=""><option value="" disabled>Select</option>{emps.data?.map((e) => <option key={e.id} value={e.id}>{e.employeeCode} · {nm(e.user)}</option>)}</select></label>
        <label className="l">Status<select name="status"><option value="DRAFT">Draft (hidden)</option><option value="PUBLISHED">Published (employee can see)</option></select></label>
        <label className="l">Month<select name="month" defaultValue={new Date().getMonth() + 1}>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{monthName(i + 1)}</option>)}</select></label><label className="l">Year<input name="year" type="number" defaultValue={new Date().getFullYear()} min={2025} max={2100} required /></label>
        <label className="l">Basic (₹)<input name="basic" required pattern="\d{1,10}(\.\d{1,2})?" /></label><label className="l">Allowances (₹)<input name="allowances" pattern="\d{1,10}(\.\d{1,2})?" /></label>
        <label className="l">Deductions (₹)<input name="deductions" pattern="\d{1,10}(\.\d{1,2})?" /></label><span />
        <button className="btn primary" style={{ gridColumn: "1 / -1" }}>Create payslip</button>
      </form>
      <h3>Payslips</h3>
      <Paged<any> path="/admin/payslips" head={["Employee", "Period", "Basic", "Allow.", "Deduct.", "Net", "Status", ""]} empty="No payslips yet." key={tick}
        render={(p, reload) => <tr key={p.id}><td>{p.employee.employeeCode} · {nm(p.employee.user)}</td><td>{monthName(p.month)} {p.year}</td><td>₹{p.basic}</td><td>₹{p.allowances}</td><td>₹{p.deductions}</td><td><b>₹{p.net}</b></td><td><Badge tone={tone(p.status)}>{p.status}</Badge></td>
          <td><div className="row"><button className="btn sm" onClick={() => act(() => api(`/admin/payslips/${p.id}`, { method: "PATCH", body: { status: p.status === "DRAFT" ? "PUBLISHED" : "DRAFT" } }), "Updated", reload)}>{p.status === "DRAFT" ? "Publish" : "Unpublish"}</button>
            {p.status === "DRAFT" && <button className="btn sm danger" onClick={() => confirmDo("Delete draft?") && act(() => api(`/admin/payslips/${p.id}`, { method: "DELETE" }), "Deleted", reload)}>Delete</button>}</div></td></tr>} />
    </>
  );
}

function Users() {
  const act = useAct(); const [q, setQ] = useState(""); const [role, setRole] = useState("");
  return (
    <>
      <div className="row" style={{ marginBottom: 12 }}><input placeholder="Search email" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 240 }} aria-label="Search email" />
        <select value={role} onChange={(e) => setRole(e.target.value)} style={{ maxWidth: 160 }} aria-label="Role"><option value="">All roles</option><option value="ADMIN">Admin</option><option value="EMPLOYEE">Employee</option><option value="INTERN">Student</option></select></div>
      <Paged<any> path="/admin/users" extra={`${role ? `&role=${role}` : ""}${q ? `&q=${encodeURIComponent(q)}` : ""}`} head={["Name", "Email", "Role", "Joined", "Active", ""]} empty="No users match."
        render={(u, reload) => <tr key={u.id}><td>{u.profile?.fullName}</td><td>{u.email}</td><td>{u.role}</td><td>{fmtDate(u.createdAt)}</td><td>{u.isActive ? "Yes" : "No"}</td>
          <td><button className="btn sm" onClick={() => confirmDo(u.isActive ? "Deactivate this account?" : "Activate this account?") && act(() => api(`/admin/users/${u.id}`, { method: "PATCH", body: { isActive: !u.isActive } }), "Updated", reload)}>{u.isActive ? "Deactivate" : "Activate"}</button></td></tr>} />
    </>
  );
}

type StudentDirectoryRow = {
  id: string;
  email: string;
  emailDomain: string;
  fullName: string;
  college: string;
  isActive: boolean;
  createdAt: string;
};
type StudentDirectoryData = {
  items: StudentDirectoryRow[];
  total: number;
  page: number;
  limit: number;
  pages: number;
  summary: { total: number; active: number; inactive: number };
  domains: { domain: string; count: number }[];
};

function StudentEmailDirectory() {
  const [q, setQ] = useState("");
  const [domain, setDomain] = useState("");
  const [status, setStatus] = useState("ALL");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const toast = useToast();
  const query = new URLSearchParams({ page: String(page), limit: "20" });
  if (q.trim()) query.set("q", q.trim());
  if (domain) query.set("domain", domain);
  if (status !== "ALL") query.set("status", status);
  const { data, loading, error, reload } = useLoad(
    () => api<StudentDirectoryData>("/admin/student-emails?" + query.toString()),
    [page, q, domain, status],
  );
  const rows = data?.items || [];
  const selectedRows = rows.filter((row) => selected.includes(row.id));
  const allVisibleSelected = rows.length > 0 && rows.every((row) => selected.includes(row.id));

  function resetFilters(change: () => void) {
    change();
    setPage(1);
    setSelected([]);
  }
  function togglePage() {
    if (allVisibleSelected) setSelected((current) => current.filter((id) => !rows.some((row) => row.id === id)));
    else setSelected((current) => Array.from(new Set([...current, ...rows.map((row) => row.id)])));
  }
  async function copyEmails(emails: string[]) {
    if (!emails.length) return toast("Select at least one student.", "err");
    try {
      await navigator.clipboard.writeText(emails.join(", "));
      toast(`Copied ${emails.length} email address(es). Paste into BCC in your mailbox.`);
    } catch {
      toast("Clipboard access was blocked by the browser.", "err");
    }
  }
  async function copyAllFiltered() {
    try {
      const addresses = await api<{ emails: string[] }>("/admin/student-emails/addresses?" + query.toString());
      await copyEmails(addresses.emails);
    } catch (e: any) {
      toast(e.message || "Could not load student addresses.", "err");
    }
  }
  async function exportCsv() {
    try {
      const token = getToken();
      const response = await fetch(apiUrl("/admin/student-emails/export?" + query.toString()), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!response.ok) throw new Error("Could not export the student directory.");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "yds-student-email-directory.csv";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast("Student directory exported.");
    } catch (e: any) {
      toast(e.message || "Export failed.", "err");
    }
  }

  return (
    <>
      <p className="muted">Registered student accounts only. Copy selected addresses into the BCC field of your existing mailbox so students cannot see one another's addresses. This page does not send emails.</p>
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", marginBottom: 16 }}>
        <div className="card"><div className="stat"><Counter value={data?.summary.total || 0}/></div><div className="muted">Students</div></div>
        <div className="card"><div className="stat"><Counter value={data?.summary.active || 0}/></div><div className="muted">Active accounts</div></div>
        <div className="card"><div className="stat"><Counter value={data?.domains.length || 0}/></div><div className="muted">Email domains</div></div>
      </div>
      <div className="row" style={{ marginBottom: 12 }}>
        <input aria-label="Search students" placeholder="Search name, email or college" value={q} onChange={(e) => resetFilters(() => setQ(e.target.value))} style={{ minWidth: 220, flex: "1 1 250px" }}/>
        <select aria-label="Filter email domain" value={domain} onChange={(e) => resetFilters(() => setDomain(e.target.value))} style={{ maxWidth: 220 }}>
          <option value="">All email domains</option>
          {data?.domains.map((item) => <option key={item.domain} value={item.domain}>{item.domain} ({item.count})</option>)}
        </select>
        <select aria-label="Filter account status" value={status} onChange={(e) => resetFilters(() => setStatus(e.target.value))} style={{ maxWidth: 160 }}>
          <option value="ALL">All accounts</option><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option>
        </select>
        <button className="btn sm" onClick={reload}>Refresh</button>
      </div>
      <div className="row" style={{ marginBottom: 12 }}>
        <button className="btn sm" disabled={!rows.length} onClick={togglePage}>{allVisibleSelected ? "Clear page selection" : "Select this page"}</button>
        <button className="btn sm primary" disabled={!selectedRows.length} onClick={() => copyEmails(selectedRows.map((row) => row.email))}>Copy selected BCC ({selectedRows.length})</button>
        <button className="btn sm" disabled={!rows.length} onClick={() => copyEmails(rows.map((row) => row.email))}>Copy visible emails</button>
        <button className="btn sm" disabled={!data?.total} onClick={copyAllFiltered}>Copy all filtered ({data?.total || 0})</button>
        <button className="btn sm" onClick={exportCsv}>Export filtered CSV</button>
        <a className="btn sm" href="https://mail.hostinger.com/" target="_blank" rel="noopener noreferrer">Open Hostinger Webmail</a>
      </div>
      {loading ? <Loading/> : error ? <ErrorBox text={error}/> : !rows.length ? <Empty text="No student accounts match these filters."/> :
        <>
          <Table head={["", "Student name", "Email address", "Email domain", "College", "Account", "Registered"]}>
            {rows.map((row) => <tr key={row.id}>
              <td><input aria-label={`Select ${row.fullName || row.email}`} type="checkbox" checked={selected.includes(row.id)} onChange={(e) => setSelected((current) => e.target.checked ? [...current, row.id] : current.filter((id) => id !== row.id))}/></td>
              <td>{row.fullName || "—"}</td>
              <td><a href={`mailto:${row.email}`}>{row.email}</a></td>
              <td><Badge>{row.emailDomain}</Badge></td>
              <td>{row.college || "—"}</td>
              <td><Badge tone={row.isActive ? "good" : "bad"}>{row.isActive ? "Active" : "Inactive"}</Badge></td>
              <td>{fmtDate(row.createdAt)}</td>
            </tr>)}
          </Table>
          <p className="muted">Showing {rows.length} of {data?.total || 0} matching students. Selection applies to the visible page only.</p>
          <Pager page={page} total={data?.total || 0} onPage={(next) => { setPage(next); setSelected([]); }}/>
        </>
      }
    </>
  );
}

type Field = { name: string; label: string; type?: "text" | "textarea" | "list" | "number" | "url" | "select"; opts?: string[]; req?: boolean };
const CMS: Record<string, { path: string; fields: Field[]; pubField: string | null; title: string }> = {
  Services: { path: "services", pubField: "isPublished", title: "title", fields: [{ name: "slug", label: "Slug (e.g. web-development)", req: true }, { name: "title", label: "Title", req: true }, { name: "summary", label: "Summary", req: true }, { name: "description", label: "Description", type: "textarea", req: true }, { name: "features", label: "Features (comma separated)", type: "list" }, { name: "technologies", label: "Technologies (comma separated)", type: "list" }, { name: "sortOrder", label: "Sort order", type: "number" }] },
  Projects: { path: "projects", pubField: "isPublished", title: "title", fields: [{ name: "slug", label: "Slug", req: true }, { name: "title", label: "Title", req: true }, { name: "summary", label: "Summary", req: true }, { name: "description", label: "Description", type: "textarea" }, { name: "liveUrl", label: "Live URL", type: "url" }, { name: "imageUrl", label: "Image URL", type: "url" }, { name: "techStack", label: "Tech stack (comma separated)", type: "list" }] },
  Testimonials: { path: "testimonials", pubField: "isPublished", title: "authorName", fields: [{ name: "authorName", label: "Author name", req: true }, { name: "authorRole", label: "Author role" }, { name: "quote", label: "Quote", type: "textarea", req: true }] },
  Blog: { path: "blog", pubField: null, title: "title", fields: [{ name: "slug", label: "Slug", req: true }, { name: "title", label: "Title", req: true }, { name: "excerpt", label: "Excerpt" }, { name: "content", label: "Content", type: "textarea", req: true }, { name: "status", label: "Status", type: "select", opts: ["DRAFT", "PUBLISHED"] }] },
};
function Content() {
  const [kind, setKind] = useState("Services");
  return (
    <>
      <div className="tabs">{[...Object.keys(CMS), "Settings"].map((k) => <button key={k} className={k === kind ? "on" : ""} onClick={() => setKind(k)}>{k}</button>)}</div>
      {kind === "Settings" ? <Settings /> : <Cms key={kind} kind={kind} />}
    </>
  );
}
function Cms({ kind }: { kind: string }) {
  const c = CMS[kind]; const act = useAct();
  const { data, loading, error, reload } = useLoad(() => api<{ items: any[] }>(`/admin/${c.path}`));
  function body(d: FormData) {
    const o: any = {};
    for (const f of c.fields) {
      const v = String(d.get(f.name) ?? "").trim();
      if (f.type === "list") o[f.name] = v ? v.split(",").map((s) => s.trim()).filter(Boolean) : [];
      else if (f.type === "number") o[f.name] = Number(v || 0);
      else if (v || f.req) o[f.name] = v;
    }
    if (c.pubField) { o[c.pubField] = d.get("pub") === "on"; if (!("sortOrder" in o)) o.sortOrder = 0; }
    return o;
  }
  return (
    <>
      <form className="f" style={{ maxWidth: 700 }} onSubmit={(e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = e.currentTarget; act(() => api(`/admin/${c.path}`, { method: "POST", body: body(new FormData(f)) }), `${kind} item created`, () => { f.reset(); reload(); }); }}>
        {c.fields.map((f) => <label className="l" key={f.name}>{f.label}{f.type === "textarea" ? <textarea name={f.name} required={f.req} /> : f.type === "select" ? <select name={f.name}>{f.opts!.map((o) => <option key={o}>{o}</option>)}</select> : <input name={f.name} type={f.type === "number" ? "number" : f.type === "url" ? "url" : "text"} required={f.req} />}</label>)}
        {c.pubField && <label className="l">Published<input name="pub" type="checkbox" style={{ width: 20 }} /></label>}
        <button className="btn primary">Create</button>
      </form>
      <h3>Existing</h3>
      {loading ? <Loading /> : error ? <ErrorBox text={error} /> : !data?.items.length ? <Empty text="Nothing yet." /> :
        <Table head={["Title", "State", ""]}>{data.items.map((i) => <tr key={i.id}><td>{i[c.title]}</td><td>{c.pubField ? (i[c.pubField] ? "Published" : "Hidden") : i.status}</td>
          <td><div className="row">{c.pubField && <button className="btn sm" onClick={() => act(() => api(`/admin/${c.path}/${i.id}`, { method: "PATCH", body: { [c.pubField!]: !i[c.pubField!] } }), "Updated", reload)}>{i[c.pubField] ? "Unpublish" : "Publish"}</button>}
            {!c.pubField && <button className="btn sm" onClick={() => act(() => api(`/admin/${c.path}/${i.id}`, { method: "PATCH", body: { status: i.status === "DRAFT" ? "PUBLISHED" : "DRAFT" } }), "Updated", reload)}>{i.status === "DRAFT" ? "Publish" : "Unpublish"}</button>}
            <button className="btn sm danger" onClick={() => confirmDo("Delete permanently?") && act(() => api(`/admin/${c.path}/${i.id}`, { method: "DELETE" }), "Deleted", reload)}>Delete</button></div></td></tr>)}</Table>}
    </>
  );
}
function Settings() {
  const act = useAct();
  const { data, loading, reload } = useLoad(() => api<any[]>("/admin/settings"));
  if (loading) return <Loading />;
  return (
    <>
      <p className="muted">Company information shown on the Our Company page. Set certificate.signatoryName and certificate.signatoryTitle to print a name and title above the signature line on certificates.</p>
      <Table head={["Key", "Value", ""]}>{data?.map((s) => <tr key={s.id}><td>{s.key}</td><td>{JSON.stringify(s.value)}</td>
        <td><button className="btn sm" onClick={() => { const v = window.prompt(`New value for ${s.key}`, typeof s.value === "string" ? s.value : JSON.stringify(s.value)); if (v !== null) act(() => api(`/admin/settings/${s.key}`, { method: "PUT", body: { value: v } }), "Saved", reload); }}>Edit</button></td></tr>)}</Table>
    </>
  );
}

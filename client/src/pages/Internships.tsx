import { Reveal } from "../Motion";
import { FormEvent, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth";
import { Empty, ErrorBox, Loading, useLoad, useToast } from "../ui";

const seatsLeft = (i: any) => (i.seats === 0 ? "Open seats" : `${Math.max(0, i.seats - i._count.enrollments)} of ${i.seats} seats left`);

export function Internships() {
  const { data, loading, error } = useLoad(() => api<any[]>("/internships"));
  const [q, setQ] = useState(""), [mode, setMode] = useState(""), [dur, setDur] = useState("");
  const rows = (data || []).filter((i) => (!q || (i.title + i.category).toLowerCase().includes(q.toLowerCase())) && (!mode || i.mode === mode) && (!dur || String(i.durationMonths) === dur));
  return (
    <section className="block"><div className="container">
      <h1>Internships</h1><p className="sub">Online, offline and project-based programmes of 1, 3 or 6 months.</p>
      <div className="row" style={{ marginBottom: 16 }}>
        <input placeholder="Search internships" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 260 }} aria-label="Search" />
        <select value={mode} onChange={(e) => setMode(e.target.value)} style={{ maxWidth: 180 }} aria-label="Mode"><option value="">All modes</option><option value="ONLINE">Online</option><option value="OFFLINE">Offline</option><option value="PROJECT_BASED">Project based</option></select>
        <select value={dur} onChange={(e) => setDur(e.target.value)} style={{ maxWidth: 160 }} aria-label="Duration"><option value="">Any duration</option><option value="1">1 month</option><option value="3">3 months</option><option value="6">6 months</option></select>
      </div>
      {loading ? <Loading /> : error ? <ErrorBox text={error} /> : !rows.length ? <Empty text="No internships match." /> :
        <div className="grid">{rows.map((i,index) => <Reveal key={i.id} index={index}><Link className="card learning" to={`/internships/${i.id}`}><h3>{i.title}</h3><p className="muted">{i.durationMonths} month(s) · {i.mode.replace("_", " ").toLowerCase()}</p><span className="tag">{seatsLeft(i)}</span><p className="tag" style={{ marginTop: 10 }}>Free internship</p></Link></Reveal>)}</div>}
    </div></section>
  );
}

export function InternshipDetail() {
  const { id } = useParams();
  const { me } = useAuth();
  const { data, loading, error } = useLoad(() => api<any>(`/internships/${id}`), [id]);
  if (loading) return <div className="container" style={{ padding: 40 }}><Loading /></div>;
  if (error || !data) return <div className="container" style={{ padding: 40 }}><ErrorBox text={error || "Not found"} /><Link to="/internships">Back</Link></div>;
  return (
    <section className="block"><div className="container" style={{ maxWidth: 820 }}>
      <h1>{data.title}</h1>
      <div className="tags"><span className="tag">{data.category}</span><span className="tag">{data.durationMonths} month(s)</span><span className="tag">{data.mode.replace("_", " ").toLowerCase()}</span><span className="tag">{seatsLeft(data)}</span><span className="tag">Free</span></div>
      {data.description && <p>{data.description}</p>}
      <h3>Eligibility</h3><p>{data.eligibility}</p>
      <p>There is no registration or internship fee. Apply for free. A certificate is issued only after an administrator verifies that the completion requirements, including attendance, are met.</p>
      {me?.role === "INTERN" ? <Link className="btn primary" to={`/apply/${data.id}`}>Apply for free</Link>
        : me ? <p className="muted">Only student accounts can apply.</p>
        : <p><Link className="btn primary" to="/register">Register to apply</Link> <Link className="btn" to="/login">Login</Link></p>}
    </div></section>
  );
}

export function Apply() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const { data, loading, error } = useLoad(() => api<any>(`/internships/${id}`), [id]);
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submitApplication(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!id || submitting) return;
    setSubmitting(true);
    try {
      await api("/me/applications", { method: "POST", body: { internshipId: id, message: message.trim() || undefined } });
      toast("Your free internship application was submitted successfully.");
      nav("/portal");
    } catch (err: any) {
      toast(err?.message || "Could not submit your application. Please try again.", "err");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <div className="container" style={{ padding: 40 }}><Loading /></div>;
  if (error || !data) return <div className="container" style={{ padding: 40 }}><ErrorBox text={error || "Internship not found"} /><Link to="/internships">Back to internships</Link></div>;

  return (
    <section className="block"><div className="container" style={{ maxWidth: 720 }}>
      <h1>Apply: {data.title}</h1>
      <p className="sub">This internship is free. No payment, transaction reference, QR code or screenshot is required.</p>
      <form className="f application" aria-busy={submitting} onSubmit={submitApplication}>
        <label className="l">Why are you interested? (Optional)
          <textarea name="message" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={2000} rows={5} placeholder="Briefly tell us about your interest, skills or goals." />
        </label>
        <button className="btn primary" type="submit" disabled={submitting}>{submitting ? "Submitting…" : "Submit free application"}</button>
        <Link className="btn" to={`/internships/${data.id}`}>Cancel</Link>
      </form>
    </div></section>
  );
}

import { FormEvent, useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../auth";
import { ErrorBox } from "../ui";

export function Login() {
  const back = useLocation().state?.workspace;
  const { login } = useAuth(); const nav = useNavigate();
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = new FormData(e.currentTarget); setBusy(true); setErr("");
    try { const u = await login(String(f.get("email")), String(f.get("password"))); nav(["/workspace","/workspace/join","/workspace/my-requests","/admin/workspace/requests"].includes(back) ? back : u.role === "ADMIN" ? "/admin" : "/portal"); }
    catch (x: any) { setErr(x.message); setBusy(false); }
  }
  return (
    <section className="block"><div className="container">
      <img src="/yds.png" width="80" height="80" alt="Yasin Digital Solutions"/><h1>Login</h1>
      <form className="f" onSubmit={submit}>
        <label className="l">Email<input name="email" type="email" required autoComplete="username" /></label>
        <label className="l">Password<input name="password" type="password" required autoComplete="current-password" /></label>
        {err && <ErrorBox text={err} />}
        <button className="btn primary" disabled={busy}>{busy ? "Signing in..." : "Login"}</button>
        <span className="muted">New student? <Link to="/register">Create an account</Link>. Employee and admin accounts are created by YDS.</span>
      </form>
    </div></section>
  );
}

export function Register() {
  const { register } = useAuth(); const nav = useNavigate();
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = new FormData(e.currentTarget); setBusy(true); setErr("");
    try { await register({ fullName: f.get("fullName"), email: f.get("email"), password: f.get("password"), phone: f.get("phone") || undefined, college: f.get("college") || undefined }); nav("/internships"); }
    catch (x: any) { setErr(x.message); setBusy(false); }
  }
  return (
    <section className="block"><div className="container">
      <img src="/yds.png" width="80" height="80" alt="Yasin Digital Solutions"/><h1>Student Registration</h1>
      <form className="f" onSubmit={submit}>
        <label className="l">Full name<input name="fullName" required minLength={2} maxLength={100} /></label>
        <label className="l">Email<input name="email" type="email" required autoComplete="username" /></label>
        <label className="l">Password (8+ characters)<input name="password" type="password" required minLength={8} maxLength={72} autoComplete="new-password" /></label>
        <label className="l">Phone (optional)<input name="phone" maxLength={20} /></label>
        <label className="l">College / institution (optional)<input name="college" maxLength={150} /></label>
        {err && <ErrorBox text={err} />}
        <button className="btn primary" disabled={busy}>{busy ? "Creating..." : "Create account"}</button>
        <span className="muted">Already registered? <Link to="/login">Login</Link></span>
      </form>
    </div></section>
  );
}

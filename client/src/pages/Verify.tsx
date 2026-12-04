import { FormEvent, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api, apiUrl, fmtDate } from "../api";

export function Verify() {
  const { id } = useParams(); const nav = useNavigate();
  const [val, setVal] = useState(id || "");
  const [res, setRes] = useState<any>(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  async function check(code: string) {
    setBusy(true); setErr(""); setRes(null);
    try { setRes(await api(`/certificates/verify/${encodeURIComponent(code.trim().toUpperCase())}`)); }
    catch (x: any) { setRes({ valid: false }); setErr(x.message === "Invalid certificate ID format" ? "That is not a valid certificate ID. Format: YDS-2026-A1B2C3D4" : ""); }
    setBusy(false);
  }
  useEffect(() => { if (id) check(id); /* eslint-disable-next-line */ }, [id]);
  function submit(e: FormEvent) { e.preventDefault(); if (val.trim()) nav(`/verify/${encodeURIComponent(val.trim().toUpperCase())}`); }
  return (
    <section className="block"><div className="container" style={{ maxWidth: 720 }}>
      <h1>Verify a Certificate</h1>
      <p className="sub">Enter the certificate ID printed on the certificate.</p>
      <form className="row" onSubmit={submit}>
        <input value={val} onChange={(e) => setVal(e.target.value)} placeholder="YDS-2026-A1B2C3D4" style={{ maxWidth: 320 }} aria-label="Certificate ID" />
        <button className="btn primary" disabled={busy}>{busy ? "Checking..." : "Verify"}</button>
      </form>
      {res && (res.valid
        ? <div className="card verify-ok" style={{ marginTop: 20 }}><h3 style={{ color: "var(--good)" }}>Valid certificate</h3>
            <table><tbody><tr><th>Certificate ID</th><td>{res.certificateId}</td></tr><tr><th>Awarded to</th><td>{res.name}</td></tr><tr><th>Programme</th><td>{res.program}</td></tr>
              <tr><th>Period</th><td>{fmtDate(res.startDate)} to {fmtDate(res.endDate)}</td></tr><tr><th>Issued on</th><td>{fmtDate(res.issuedAt)}</td></tr><tr><th>Issued by</th><td>{res.issuedBy}</td></tr></tbody></table>
            <p><a className="btn primary" href={apiUrl(`/certificates/${res.certificateId}/pdf`)} target="_blank" rel="noopener noreferrer">View / download certificate (PDF)</a></p></div>
        : <div className="card verify-bad" style={{ marginTop: 20 }}><h3 style={{ color: "var(--bad)" }}>Not verified</h3><p>{err || "No valid certificate was found with this ID. It may be mistyped, or it may have been revoked."}</p></div>)}
    </div></section>
  );
}

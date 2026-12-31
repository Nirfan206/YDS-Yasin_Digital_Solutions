import { useEffect, useState, createContext, useContext, ReactNode } from "react";

const ToastCtx = createContext<(msg: string, kind?: "ok" | "err") => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [t, setT] = useState<{ msg: string; kind: "ok" | "err" } | null>(null);
  useEffect(() => { if (t) { const id = setTimeout(() => setT(null), 4000); return () => clearTimeout(id); } }, [t]);
  return <ToastCtx.Provider value={(msg, kind = "ok") => setT({ msg, kind })}>{children}{t && <div className={`animated fadeInUp toast ${t.kind}`} role="status">{t.msg}</div>}</ToastCtx.Provider>;
}

export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true; setLoading(true); setError("");
    fn().then((d) => live && setData(d)).catch((e) => live && setError(e.message)).finally(() => live && setLoading(false));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);
  return { data, error, loading, reload: () => setN((x) => x + 1) };
}

export const Loading = () => <div role="status" aria-label="Loading" className="grid pending">{[1, 2, 3].map((i) => <div key={i} className="skeleton" style={{ height: 110 }} />)}</div>;
export const Empty = ({ text }: { text: string }) => <div role="status" className="empty">{text}</div>;
export const ErrorBox = ({ text }: { text: string }) => <div className="alert err" role="alert">{text}</div>;
export const Badge = ({ children, tone = "" }: { children: ReactNode; tone?: string }) => <span className={`badge ${tone}`}>{children}</span>;
export const tone = (s: string) => (["APPROVED", "COMPLETED", "PUBLISHED", "ACTIVE", "ACCEPTED"].includes(s) ? "good" : ["REJECTED", "CANCELLED", "DROPPED", "EXPIRED"].includes(s) ? "bad" : "");

export function Pager({ page, total, size = 20, onPage }: { page: number; total: number; size?: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / size));
  if (pages <= 1) return null;
  return <div className="row" style={{ justifyContent: "center", marginTop: 12 }}>
    <button className="btn sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
    <span className="muted">Page {page} of {pages}</span>
    <button className="btn sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
  </div>;
}

export function confirmDo(msg: string) { return window.confirm(msg); }

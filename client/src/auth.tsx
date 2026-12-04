import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { api, getToken, setToken } from "./api";

export type Role = "ADMIN" | "EMPLOYEE" | "INTERN";
export type Me = { id: string; email: string; role: Role; profile?: { fullName: string } | null };
type Ctx = { me: Me | null; loading: boolean; login: (email: string, password: string) => Promise<Me>; register: (b: any) => Promise<Me>; logout: () => void };
const C = createContext<Ctx>(null as unknown as Ctx);
export const useAuth = () => useContext(C);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(!!getToken());
  const load = async () => { const u = await api<Me>("/auth/me"); setMe(u); return u; };
  useEffect(() => { if (getToken()) load().catch(() => setToken(null)).finally(() => setLoading(false)); }, []);
  const login = async (email: string, password: string) => { const r = await api("/auth/login", { method: "POST", body: { email, password } }); setToken(r.token); return load(); };
  const register = async (b: any) => { const r = await api("/auth/register", { method: "POST", body: b }); setToken(r.token); return load(); };
  const logout = () => { setToken(null); setMe(null); };
  return <C.Provider value={{ me, loading, login, register, logout }}>{children}</C.Provider>;
}

export function Protected({ role, children }: { role: Role; children: ReactNode }) {
  const { me, loading } = useAuth();
  if (loading) return <div className="container"><div className="skeleton" style={{ height: 120 }} /></div>;
  if (!me) return <Navigate to="/login" replace />;
  if (me.role !== role) return <Navigate to="/portal" replace />;
  return <>{children}</>;
}

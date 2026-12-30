/** Build server-side Supabase API headers for both legacy and current key formats.
 * Legacy service_role keys are JWTs and may be used as the Bearer token.
 * Current sb_secret keys are opaque: send them only as apikey.
 */
export function academySupabaseHeaders(key: string, contentType?: string): Record<string, string> {
  const headers: Record<string, string> = { apikey: key };
  if (!key.startsWith("sb_secret_")) headers.Authorization = `Bearer ${key}`;
  if (contentType) headers["Content-Type"] = contentType;
  return headers;
}

/** Fail closed when a publishable/anon or malformed legacy JWT is configured as the server key. */
export function isAcademyServiceKey(key: string | undefined): boolean {
  if (!key) return false;
  if (key.startsWith("sb_secret_")) return true;
  try {
    const payloadPart = key.split(".")[1];
    if (!payloadPart) return false;
    const payload = JSON.parse(Buffer.from(payloadPart, "base64url").toString("utf8"));
    return payload.role === "service_role";
  } catch {
    return false;
  }
}

export function createAcademySupabaseClient(
  url: string | undefined,
  key: string | undefined,
  request: typeof fetch = fetch,
) {
  const configured = !!url && isAcademyServiceKey(key);
  const requireConfigured = () => {
    if (!configured) throw Object.assign(new Error("Academy is not configured with a server service key."), { status: 503 });
  };
  const responseError = (message: string, status: number) =>
    Object.assign(new Error(message), { status: status >= 400 && status <= 599 ? status : 502 });

  async function db<T = unknown>(table: string, query = "", init: RequestInit = {}): Promise<T> {
    requireConfigured();
    const response = await request(`${url}/rest/v1/${table}${query ? `?${query}` : ""}`, {
      ...init,
      headers: {
        ...academySupabaseHeaders(key!, "application/json"),
        ...(init.headers || {}),
      },
    });
    const body = await response.json().catch(() => null) as any;
    if (!response.ok) throw responseError(body?.message || body?.details || "Academy database request failed", response.status);
    return body as T;
  }

  async function storage(path: string, init: RequestInit = {}) {
    requireConfigured();
    const response = await request(`${url}/storage/v1${path}`, {
      ...init,
      headers: { ...academySupabaseHeaders(key!), ...(init.headers || {}) },
    });
    const body = await response.json().catch(() => null) as any;
    if (!response.ok) throw responseError(body?.message || "Storage request failed", response.status);
    return body;
  }

  async function storageObjectExists(storageKey: string) {
    requireConfigured();
    const response = await request(`${url}/storage/v1/object/academy-private/${storageKey}`, {
      method: "HEAD",
      headers: academySupabaseHeaders(key!),
    });
    return response.ok;
  }

  async function storageObjectInfo(storageKey: string): Promise<{ contentType: string | null; size: number | null } | null> {
    requireConfigured();
    const response = await request(`${url}/storage/v1/object/info/academy-private/${storageKey}`, {
      method: "GET",
      headers: academySupabaseHeaders(key!),
    });
    if (!response.ok) return null;
    const body = await response.json().catch(() => null) as any;
    const size = typeof body?.size === "number" ? body.size : Number(body?.size);
    return {
      contentType: typeof body?.contentType === "string" ? body.contentType : null,
      size: size !== null && Number.isSafeInteger(size) && size >= 0 ? size : null,
    };
  }

  return { configured, db, storage, storageObjectExists, storageObjectInfo };
}


export class ApiError extends Error {
  status: number;
  payload: unknown;

  constructor(params: { status: number; message: string; payload?: unknown }) {
    super(params.message);
    this.status = params.status;
    this.payload = params.payload;
  }
}

export function apiBaseUrl() {
  const base = process.env.NEXT_PUBLIC_API_URL;
  const normalized = base ? (base.endsWith("/") ? base.slice(0, -1) : base) : "";
  return normalized || "http://localhost:3001";
}

export async function apiRequest<T>(
  path: string,
  init?: RequestInit & { token?: string; baseUrl?: string },
): Promise<T> {
  const url = `${init?.baseUrl ?? apiBaseUrl()}${path.startsWith("/") ? path : `/${path}`}`;
  const headers = new Headers(init?.headers ?? undefined);
  headers.set("Accept", "application/json");
  if (init?.token) {
    headers.set("Authorization", `Bearer ${init.token}`);
  }

  const res = await fetch(url, {
    ...init,
    headers,
  });

  const contentType = res.headers.get("content-type") ?? "";
  const isJson = contentType.toLowerCase().includes("application/json");
  const payload = isJson ? await res.json().catch(() => null) : await res.text().catch(() => null);

  if (!res.ok) {
    const message =
      payload && typeof payload === "object" && "error" in (payload as Record<string, unknown>)
        ? String((payload as Record<string, unknown>).error)
        : typeof payload === "string" && payload
          ? payload
          : `Erro HTTP ${res.status}`;
    throw new ApiError({ status: res.status, message, payload });
  }

  return payload as T;
}

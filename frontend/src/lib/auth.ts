export type AuthRole = "ADMIN" | "STUDENT";

export type StoredAuth = {
  token: string;
  role: AuthRole;
  expiresAt?: string;
  mustChangePassword?: boolean;
};

const storageKey = "alan_correia_aulas_auth";

function setCookie(name: string, value: string, params?: { maxAgeSeconds?: number }) {
  const parts = [`${encodeURIComponent(name)}=${encodeURIComponent(value)}`, "Path=/", "SameSite=Lax"];
  if (params?.maxAgeSeconds !== undefined) {
    parts.push(`Max-Age=${Math.max(0, Math.floor(params.maxAgeSeconds))}`);
  }
  document.cookie = parts.join("; ");
}

function deleteCookie(name: string) {
  document.cookie = `${encodeURIComponent(name)}=; Path=/; Max-Age=0; SameSite=Lax`;
}

export function getStoredAuth(): StoredAuth | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredAuth;
    if (!parsed?.token || (parsed.role !== "ADMIN" && parsed.role !== "STUDENT")) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function setStoredAuth(auth: StoredAuth) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(storageKey, JSON.stringify(auth));
  const maxAgeSeconds =
    auth.expiresAt && Number.isFinite(Date.parse(auth.expiresAt))
      ? Math.max(0, Math.floor((Date.parse(auth.expiresAt) - Date.now()) / 1000))
      : undefined;

  setCookie("auth_token", auth.token, { maxAgeSeconds });
  setCookie("auth_role", auth.role, { maxAgeSeconds });
}

export function clearStoredAuth() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(storageKey);
  deleteCookie("auth_token");
  deleteCookie("auth_role");
}


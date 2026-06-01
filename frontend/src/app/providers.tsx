"use client";

import React from "react";
import { useRouter } from "next/navigation";

import { apiRequest, ApiError } from "../lib/api";
import { clearStoredAuth, getStoredAuth, setStoredAuth, type AuthRole, type StoredAuth } from "../lib/auth";

export type AuthContextValue = {
  auth: StoredAuth | null;
  isReady: boolean;
  login(params: { role: AuthRole; email: string; password: string }): Promise<void>;
  logout(): Promise<void>;
  request<T>(path: string, init?: RequestInit): Promise<T>;
};

export const AuthContext = React.createContext<AuthContextValue | null>(null);

export function useAuth() {
  const ctx = React.useContext(AuthContext);
  if (!ctx) throw new Error("AuthContext não encontrado");
  return ctx;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [auth, setAuth] = React.useState<StoredAuth | null>(null);
  const [isReady, setIsReady] = React.useState(false);

  React.useEffect(() => {
    const stored = getStoredAuth();
    queueMicrotask(() => {
      setAuth(stored);
      setIsReady(true);
    });
  }, []);

  React.useEffect(() => {
    if (!auth) return;

    let cancelled = false;
    (async () => {
      try {
        const me = await apiRequest<{ auth: { role: AuthRole } }>("/auth/me", { token: auth.token });
        if (cancelled) return;
        if (me?.auth?.role !== auth.role) {
          const next = { ...auth, role: me.auth.role };
          setAuth(next);
          setStoredAuth(next);
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          clearStoredAuth();
          setAuth(null);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [auth]);

  async function login(params: { role: AuthRole; email: string; password: string }) {
    const payload = await apiRequest<{
      token: string;
      role: AuthRole;
      expiresAt: string;
      mustChangePassword?: boolean;
    }>("/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });

    const next: StoredAuth = {
      token: payload.token,
      role: payload.role,
      expiresAt: payload.expiresAt,
      mustChangePassword: payload.mustChangePassword,
    };

    setStoredAuth(next);
    setAuth(next);

    router.replace(payload.role === "ADMIN" ? "/admin/dashboard" : "/student");
  }

  async function logout() {
    try {
      if (auth?.token) {
        await apiRequest("/auth/logout", { method: "POST", token: auth.token });
      }
    } catch {}

    clearStoredAuth();
    setAuth(null);
    router.replace("/login");
  }

  async function request<T>(path: string, init?: RequestInit) {
    if (!auth?.token) {
      throw new ApiError({ status: 401, message: "Não autenticado" });
    }
    try {
      return await apiRequest<T>(path, { ...init, token: auth.token });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearStoredAuth();
        setAuth(null);
        router.replace("/login");
      }
      throw err;
    }
  }

  return (
    <AuthContext.Provider
      value={{
        auth,
        isReady,
        login,
        logout,
        request,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

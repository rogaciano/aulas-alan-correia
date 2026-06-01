"use client";

import React from "react";
import { useRouter } from "next/navigation";

import { useAuth } from "../app/providers";
import type { AuthRole } from "../lib/auth";

export function RequireAuth({
  children,
  roles,
}: {
  children: React.ReactNode;
  roles?: AuthRole[];
}) {
  const router = useRouter();
  const { auth, isReady } = useAuth();

  React.useEffect(() => {
    if (!isReady) return;
    if (!auth) router.replace("/login");
  }, [auth, isReady, router]);

  React.useEffect(() => {
    if (!isReady) return;
    if (!auth) return;
    if (!roles) return;
    if (roles.includes(auth.role)) return;
    router.replace(auth.role === "ADMIN" ? "/admin/dashboard" : "/student");
  }, [auth, isReady, roles, router]);

  if (!isReady) {
    return <div style={{ padding: 24 }}>Carregando...</div>;
  }

  if (!auth) {
    return <div style={{ padding: 24 }}>Redirecionando...</div>;
  }

  if (roles && !roles.includes(auth.role)) {
    return <div style={{ padding: 24 }}>Redirecionando...</div>;
  }

  return <>{children}</>;
}

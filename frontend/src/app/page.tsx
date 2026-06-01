"use client";

import React from "react";
import { useRouter } from "next/navigation";

import { useAuth } from "./providers";

export default function Home() {
  const router = useRouter();
  const { auth, isReady } = useAuth();

  React.useEffect(() => {
    if (!isReady) return;
    if (!auth) router.replace("/login");
    else router.replace(auth.role === "ADMIN" ? "/admin/dashboard" : "/student");
  }, [auth, isReady, router]);

  return <div style={{ padding: 24 }}>Carregando...</div>;
}

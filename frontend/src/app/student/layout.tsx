"use client";

import Link from "next/link";

import { RequireAuth } from "../../components/RequireAuth";
import { useAuth } from "../providers";
import ui from "../../components/ui.module.css";

export default function StudentLayout({ children }: { children: React.ReactNode }) {
  const { logout } = useAuth();
  return (
    <RequireAuth roles={["STUDENT"]}>
      <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 16 }}>
        <div className={ui.toolbar} style={{ justifyContent: "space-between" }}>
          <Link href="/student" className={ui.buttonSecondary}>
            Minha área
          </Link>
          <button className={ui.buttonSecondary} onClick={() => void logout()}>
            Sair
          </button>
        </div>
        {children}
      </div>
    </RequireAuth>
  );
}


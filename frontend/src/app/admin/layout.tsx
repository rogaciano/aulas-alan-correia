"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { RequireAuth } from "../../components/RequireAuth";
import { useAuth } from "../providers";
import styles from "./styles.module.css";

function NavLink({ href, label }: { href: string; label: string }) {
  const pathname = usePathname();
  const active = pathname === href || pathname.startsWith(`${href}/`);
  return (
    <Link href={href} className={`${styles.navLink} ${active ? styles.navLinkActive : ""}`}>
      {label}
    </Link>
  );
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { logout } = useAuth();

  return (
    <RequireAuth roles={["ADMIN"]}>
      <div className={styles.shell}>
        <aside className={styles.sidebar}>
          <div className={styles.brand}>Alan Correia</div>
          <nav className={styles.nav}>
            <NavLink href="/admin/dashboard" label="Dashboard" />
            <NavLink href="/admin/students" label="Alunos" />
            <NavLink href="/admin/financial" label="Financeiro" />
            <NavLink href="/admin/videos" label="Vídeos" />
            <NavLink href="/admin/plans" label="Planos" />
          </nav>
          <button className={styles.logout} onClick={() => void logout()}>
            Sair
          </button>
        </aside>
        <main className={styles.main}>{children}</main>
      </div>
    </RequireAuth>
  );
}

"use client";

import Link from "next/link";
import React from "react";

import { ApiError } from "../../../lib/api";
import { formatDate } from "../../../lib/format";
import { useAuth } from "../../providers";
import ui from "../../../components/ui.module.css";

type StudentRow = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  monthlyFeeCents: number | null;
  nextDueAt: string | null;
  startAt: string;
  mustChangePassword: boolean;
  isActive: boolean;
  tempoComigoDias: number;
  tempoComigoMeses: number;
  statusFinanceiro: "EM_DIA" | "EM_ATRASO";
};

export default function StudentsListPage() {
  const { request } = useAuth();
  const [students, setStudents] = React.useState<StudentRow[]>([]);
  const [q, setQ] = React.useState("");
  const [includeInactive, setIncludeInactive] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await request<{ students: StudentRow[] }>(
          `/admin/students${includeInactive ? "?includeInactive=1" : ""}`,
        );
        if (cancelled) return;
        setStudents(res.students);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError) setError(err.message);
        else setError("Erro ao carregar alunos");
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [includeInactive, request]);

  const filtered = students.filter((s) => {
    const needle = q.trim().toLowerCase();
    if (!needle) return true;
    return `${s.name} ${s.email}`.toLowerCase().includes(needle);
  });

  return (
    <div className={ui.section}>
      <div className={ui.titleRow}>
        <div className={ui.title}>Alunos</div>
        <div className={ui.toolbar}>
          <Link className={ui.button} href="/admin/students/new">
            Cadastrar
          </Link>
        </div>
      </div>

      <div className={ui.toolbar}>
        <input
          className={ui.input}
          placeholder="Buscar por nome/email"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <label className={ui.toolbar}>
          <input
            type="checkbox"
            checked={includeInactive}
            onChange={(e) => setIncludeInactive(e.target.checked)}
          />
          <span className={ui.muted}>Incluir inativos</span>
        </label>
      </div>

      {error ? <div className={ui.error}>{error}</div> : null}

      {isLoading ? (
        <div>Carregando...</div>
      ) : (
        <table className={ui.table}>
          <thead>
            <tr>
              <th>Nome</th>
              <th>Email</th>
              <th>Status</th>
              <th>Próx. venc.</th>
              <th>Tempo comigo</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((s) => (
              <tr key={s.id}>
                <td>
                  <Link href={`/admin/students/${s.id}`}>{s.name}</Link>
                  {!s.isActive ? <div className={ui.muted}>Inativo</div> : null}
                </td>
                <td>{s.email}</td>
                <td>{s.statusFinanceiro === "EM_DIA" ? "Em dia" : "Em atraso"}</td>
                <td>{formatDate(s.nextDueAt)}</td>
                <td>{s.tempoComigoMeses}m ({s.tempoComigoDias}d)</td>
              </tr>
            ))}
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className={ui.muted}>
                  Nenhum aluno encontrado
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      )}
    </div>
  );
}


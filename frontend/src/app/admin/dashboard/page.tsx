"use client";

import React from "react";

import { ApiError } from "../../../lib/api";
import { useAuth } from "../../providers";
import ui from "../../../components/ui.module.css";

type ConsumptionMetrics = {
  distinctStudentsWatchedToday: number;
  distinctStudentsWatchedTotal: number;
  totalConsumptionsToday: number;
  totalConsumptions: number;
};

type StudentRow = {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
  statusFinanceiro: "EM_DIA" | "EM_ATRASO";
};

export default function AdminDashboardPage() {
  const { request } = useAuth();
  const [metrics, setMetrics] = React.useState<ConsumptionMetrics | null>(null);
  const [students, setStudents] = React.useState<StudentRow[] | null>(null);
  const [videosTotal, setVideosTotal] = React.useState<number | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      setError(null);
      try {
        const [m, s, v] = await Promise.all([
          request<ConsumptionMetrics>("/admin/metrics/consumption"),
          request<{ students: StudentRow[] }>("/admin/students"),
          request<{ total: number }>("/admin/videos?page=1&pageSize=1"),
        ]);
        if (cancelled) return;
        setMetrics(m);
        setStudents(s.students);
        setVideosTotal(v.total);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError) setError(err.message);
        else setError("Erro ao carregar dashboard");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [request]);

  const activeStudents = (students ?? []).filter((s) => s.isActive);
  const studentsEmDia = activeStudents.filter((s) => s.statusFinanceiro === "EM_DIA");
  const studentsEmAtraso = activeStudents.filter((s) => s.statusFinanceiro === "EM_ATRASO");

  return (
    <div className={ui.section}>
      <div className={ui.titleRow}>
        <div className={ui.title}>Dashboard</div>
      </div>

      {error ? <div className={ui.error}>{error}</div> : null}

      <div className={ui.cardGrid}>
        <div className={ui.card}>
          <div className={ui.cardLabel}>Consumo hoje</div>
          <div className={ui.cardValue}>{metrics ? metrics.totalConsumptionsToday : "-"}</div>
          <div className={ui.muted}>
            {metrics ? `${metrics.distinctStudentsWatchedToday} alunos` : "\u00a0"}
          </div>
        </div>

        <div className={ui.card}>
          <div className={ui.cardLabel}>Vídeos (total)</div>
          <div className={ui.cardValue}>{videosTotal ?? "-"}</div>
          <div className={ui.muted}>&nbsp;</div>
        </div>

        <div className={ui.card}>
          <div className={ui.cardLabel}>Alunos ativos</div>
          <div className={ui.cardValue}>{students ? activeStudents.length : "-"}</div>
          <div className={ui.muted}>&nbsp;</div>
        </div>

        <div className={ui.card}>
          <div className={ui.cardLabel}>Financeiro</div>
          <div className={ui.cardValue}>
            {students ? `${studentsEmDia.length} em dia` : "-"}
          </div>
          <div className={ui.muted}>
            {students ? `${studentsEmAtraso.length} em atraso` : "\u00a0"}
          </div>
        </div>
      </div>
    </div>
  );
}


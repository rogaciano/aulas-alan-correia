"use client";

import Link from "next/link";
import React from "react";

import { ApiError } from "../../lib/api";
import { formatDate, formatMoneyCents, formatSeconds } from "../../lib/format";
import { useAuth } from "../providers";
import ui from "../../components/ui.module.css";

type Student = {
  id: string;
  name: string;
  email: string;
  monthlyFeeCents: number | null;
  nextDueAt: string | null;
  mustChangePassword: boolean;
  statusFinanceiro: "EM_DIA" | "EM_ATRASO";
  tempoComigoMeses: number;
  tempoComigoDias: number;
};

type ActivePlan = {
  id: string;
  startAt: string;
  plan: {
    id: string;
    name: string;
    items: { id: string; position: number; video: { id: string; title: string; durationSeconds: number | null } }[];
  };
};

export default function StudentHomePage() {
  const { request } = useAuth();

  const [student, setStudent] = React.useState<Student | null>(null);
  const [activePlan, setActivePlan] = React.useState<ActivePlan | null>(null);
  const [progressByVideoId, setProgressByVideoId] = React.useState<
    Record<string, { progressSeconds: number; completed: boolean }>
  >({});
  const [error, setError] = React.useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [isChanging, setIsChanging] = React.useState(false);
  const [changeOk, setChangeOk] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      setError(null);
      try {
        const [me, ap, pr] = await Promise.all([
          request<{ student: Student }>("/students/me"),
          request<{ activePlan: ActivePlan | null }>("/students/me/active-plan"),
          request<{ progressByVideoId: Record<string, { progressSeconds: number; completed: boolean }> }>(
            "/students/me/active-plan/progress",
          ),
        ]);
        if (cancelled) return;
        setStudent(me.student);
        setActivePlan(ap.activePlan);
        setProgressByVideoId(pr.progressByVideoId ?? {});
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError) setError(err.message);
        else setError("Erro ao carregar");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [request]);

  async function onChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setChangeOk(false);
    setIsChanging(true);
    try {
      await request("/students/me/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setChangeOk(true);
      setCurrentPassword("");
      setNewPassword("");
      const me = await request<{ student: Student }>("/students/me");
      setStudent(me.student);
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError("Erro ao trocar senha");
    } finally {
      setIsChanging(false);
    }
  }

  return (
    <div className={ui.section}>
      <div className={ui.titleRow}>
        <div className={ui.title}>Olá{student ? `, ${student.name}` : ""}</div>
      </div>

      {error ? <div className={ui.error}>{error}</div> : null}

      {student ? (
        <div className={ui.cardGrid}>
          <div className={ui.card}>
            <div className={ui.cardLabel}>Financeiro</div>
            <div className={ui.cardValue} style={{ fontSize: 18 }}>
              {student.statusFinanceiro === "EM_DIA" ? "Em dia" : "Em atraso"}
            </div>
            <div className={ui.muted}>Próx. venc.: {formatDate(student.nextDueAt)}</div>
          </div>
          <div className={ui.card}>
            <div className={ui.cardLabel}>Mensalidade</div>
            <div className={ui.cardValue} style={{ fontSize: 18 }}>
              {formatMoneyCents(student.monthlyFeeCents)}
            </div>
            <div className={ui.muted}>&nbsp;</div>
          </div>
          <div className={ui.card}>
            <div className={ui.cardLabel}>Tempo comigo</div>
            <div className={ui.cardValue} style={{ fontSize: 18 }}>
              {student.tempoComigoMeses} meses
            </div>
            <div className={ui.muted}>{student.tempoComigoDias} dias</div>
          </div>
          <div className={ui.card}>
            <div className={ui.cardLabel}>Senha</div>
            <div className={ui.cardValue} style={{ fontSize: 18 }}>
              {student.mustChangePassword ? "Precisa trocar" : "Ok"}
            </div>
            <div className={ui.muted}>&nbsp;</div>
          </div>
        </div>
      ) : (
        <div>Carregando...</div>
      )}

      {student?.mustChangePassword ? (
        <div className={ui.card}>
          <div className={ui.titleRow} style={{ marginBottom: 0 }}>
            <div className={ui.title} style={{ fontSize: 18 }}>
              Trocar senha
            </div>
          </div>
          <form onSubmit={onChangePassword} className={ui.section}>
            <div className={ui.grid2}>
              <label className={ui.field}>
                Senha atual
                <input className={ui.input} type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required />
              </label>
              <label className={ui.field}>
                Nova senha
                <input className={ui.input} type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required />
              </label>
            </div>
            <div className={ui.toolbar}>
              <button className={ui.button} disabled={isChanging}>
                {isChanging ? "Salvando..." : "Trocar"}
              </button>
              {changeOk ? <span className={ui.muted}>Senha atualizada</span> : null}
            </div>
          </form>
        </div>
      ) : null}

      <div className={ui.card}>
        <div className={ui.titleRow} style={{ marginBottom: 0 }}>
          <div className={ui.title} style={{ fontSize: 18 }}>
            Plano ativo
          </div>
        </div>
        {activePlan ? (
          <div className={ui.section}>
            <div className={ui.muted}>{activePlan.plan.name}</div>
            <table className={ui.table}>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Vídeo</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {activePlan.plan.items
                  .slice()
                  .sort((a, b) => a.position - b.position)
                  .map((it) => {
                    const pr = progressByVideoId[it.video.id] ?? { progressSeconds: 0, completed: false };
                    const duration = it.video.durationSeconds ?? null;
                    const status =
                      pr.completed
                        ? "Assistido"
                        : pr.progressSeconds > 0
                          ? duration
                            ? `Em andamento (${formatSeconds(pr.progressSeconds)} / ${formatSeconds(duration)})`
                            : `Em andamento (${formatSeconds(pr.progressSeconds)})`
                          : "Não iniciado";
                    return (
                      <tr key={it.id}>
                        <td>{it.position}</td>
                        <td>
                          <Link href={`/student/videos/${it.video.id}`}>{it.video.title}</Link>
                        </td>
                        <td>{status}</td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className={ui.muted}>Sem plano ativo</div>
        )}
      </div>
    </div>
  );
}

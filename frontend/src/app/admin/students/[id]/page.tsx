"use client";

import Link from "next/link";
import React from "react";
import { useParams } from "next/navigation";

import { ApiError } from "../../../../lib/api";
import {
  centsToMoneyInput,
  formatDate,
  formatDateTime,
  formatMoneyCents,
  formatPhoneBR,
  formatSeconds,
  moneyInputToCents,
} from "../../../../lib/format";
import { useAuth } from "../../../providers";
import ui from "../../../../components/ui.module.css";

type Student = {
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
  createdAt: string;
  updatedAt: string;
};

type Plan = {
  id: string;
  name: string;
  isActive: boolean;
};

type ActivePlan = {
  id: string;
  status: string;
  startAt: string;
  endAt: string | null;
  plan: {
    id: string;
    name: string;
    isActive: boolean;
    items: { id: string; position: number; video: { id: string; title: string } }[];
  };
};

type ConsumptionLog = {
  id: string;
  startedAt: string;
  endedAt: string | null;
  progressSeconds: number;
  createdAt: string;
  video: { id: string; title: string; durationSeconds: number | null };
};

export default function StudentShowPage() {
  const params = useParams<{ id: string }>();
  const id = String(params.id);
  const { request } = useAuth();

  const [student, setStudent] = React.useState<Student | null>(null);
  const [plans, setPlans] = React.useState<Plan[]>([]);
  const [activePlan, setActivePlan] = React.useState<ActivePlan | null>(null);

  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(20);
  const [planIdFilter, setPlanIdFilter] = React.useState<string>("");
  const [logs, setLogs] = React.useState<ConsumptionLog[]>([]);
  const [logsTotal, setLogsTotal] = React.useState(0);

  const [error, setError] = React.useState<string | null>(null);
  const [isSaving, setIsSaving] = React.useState(false);
  const [isInactivating, setIsInactivating] = React.useState(false);
  const [isRegisteringPayment, setIsRegisteringPayment] = React.useState(false);
  const [isLoading, setIsLoading] = React.useState(true);

  const [form, setForm] = React.useState({
    name: "",
    email: "",
    phone: "",
    monthlyFeeCents: "",
    nextDueAt: "",
    startAt: "",
  });

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      setIsLoading(true);
      setError(null);
      try {
        const [s, p, ap] = await Promise.all([
          request<{ student: Student }>(`/admin/students/${id}`),
          request<{ plans: Plan[] }>(`/admin/plans?includeInactive=1`),
          request<{ activePlan: ActivePlan | null }>(`/admin/students/${id}/active-plan`),
        ]);
        if (cancelled) return;
        setStudent(s.student);
        setPlans(p.plans);
        setActivePlan(ap.activePlan);
        setForm({
          name: s.student.name,
          email: s.student.email,
          phone: formatPhoneBR(s.student.phone),
          monthlyFeeCents: centsToMoneyInput(s.student.monthlyFeeCents),
          nextDueAt: s.student.nextDueAt ? s.student.nextDueAt.slice(0, 10) : "",
          startAt: s.student.startAt ? s.student.startAt.slice(0, 10) : "",
        });
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError) setError(err.message);
        else setError("Erro ao carregar aluno");
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, request]);

  React.useEffect(() => {
    if (!student) return;
    let cancelled = false;
    (async () => {
      try {
        const qs = new URLSearchParams();
        qs.set("page", String(page));
        qs.set("pageSize", String(pageSize));
        if (planIdFilter) qs.set("planId", planIdFilter);
        const res = await request<{ page: number; pageSize: number; total: number; logs: ConsumptionLog[] }>(
          `/admin/students/${id}/consumption-logs?${qs.toString()}`,
        );
        if (cancelled) return;
        setLogs(res.logs);
        setLogsTotal(res.total);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError) setError(err.message);
        else setError("Erro ao carregar histórico");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, page, pageSize, planIdFilter, request, student]);

  async function onSave() {
    if (!student) return;
    setError(null);
    setIsSaving(true);
    try {
      const payload: Record<string, unknown> = {
        name: form.name,
        email: form.email,
        phone: form.phone.trim() ? form.phone.trim() : null,
      };
      if (form.monthlyFeeCents.trim()) {
        const parsedMonthlyFeeCents = moneyInputToCents(form.monthlyFeeCents);
        if (parsedMonthlyFeeCents === null || parsedMonthlyFeeCents < 0) {
          setError("Informe uma mensalidade valida em reais");
          return;
        }
        payload.monthlyFeeCents = parsedMonthlyFeeCents;
      } else {
        payload.monthlyFeeCents = null;
      }
      payload.nextDueAt = form.nextDueAt.trim() ? form.nextDueAt : null;
      payload.startAt = form.startAt.trim() ? form.startAt : null;

      const res = await request<{ student: Student }>(`/admin/students/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      setStudent(res.student);
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError("Erro ao salvar aluno");
    } finally {
      setIsSaving(false);
    }
  }

  async function onInactivate() {
    if (!student) return;
    if (!confirm("Inativar aluno? Isso revoga as sessões ativas.")) return;
    setError(null);
    setIsInactivating(true);
    try {
      const res = await request<{ student: Student }>(`/admin/students/${id}/inactivate`, {
        method: "PATCH",
      });
      setStudent(res.student);
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError("Erro ao inativar aluno");
    } finally {
      setIsInactivating(false);
    }
  }

  async function onRegisterPayment() {
    if (!student) return;
    if (!student.monthlyFeeCents || !student.nextDueAt) {
      setError("Configure mensalidade e proximo vencimento antes de registrar recebimento");
      return;
    }
    if (!confirm(`Registrar recebimento de ${formatMoneyCents(student.monthlyFeeCents)}?`)) return;

    setError(null);
    setIsRegisteringPayment(true);
    try {
      const res = await request<{ student: Student }>(`/admin/students/${id}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dueAt: student.nextDueAt,
          amountCents: student.monthlyFeeCents,
        }),
      });
      setStudent(res.student);
      setForm((f) => ({
        ...f,
        nextDueAt: res.student.nextDueAt ? res.student.nextDueAt.slice(0, 10) : "",
      }));
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError("Erro ao registrar recebimento");
    } finally {
      setIsRegisteringPayment(false);
    }
  }

  async function onSetActivePlan(planId: string) {
    setError(null);
    try {
      const res = await request<{ activePlan: ActivePlan | null }>(`/admin/students/${id}/active-plan`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId }),
      });
      setActivePlan(res.activePlan);
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError("Erro ao definir plano ativo");
    }
  }

  const activePlans = plans.filter((p) => p.isActive);

  if (isLoading) {
    return <div>Carregando...</div>;
  }

  if (!student) {
    return (
      <div className={ui.section}>
        <div className={ui.titleRow}>
          <div className={ui.title}>Aluno</div>
          <Link className={ui.buttonSecondary} href="/admin/students">
            Voltar
          </Link>
        </div>
        {error ? <div className={ui.error}>{error}</div> : null}
      </div>
    );
  }

  return (
    <div className={ui.section}>
      <div className={ui.titleRow}>
        <div>
          <div className={ui.title}>{student.name}</div>
          <div className={ui.muted}>
            <Link href="/admin/students">Voltar</Link>
          </div>
        </div>
        <div className={ui.toolbar}>
          <button className={ui.buttonSecondary} onClick={() => void onSave()} disabled={isSaving}>
            {isSaving ? "Salvando..." : "Salvar"}
          </button>
          <button className={ui.buttonDanger} onClick={() => void onInactivate()} disabled={isInactivating || !student.isActive}>
            {isInactivating ? "Inativando..." : "Inativar"}
          </button>
        </div>
      </div>

      {error ? <div className={ui.error}>{error}</div> : null}

      <div className={ui.cardGrid}>
        <div className={ui.card}>
          <div className={ui.cardLabel}>Tempo comigo</div>
          <div className={ui.cardValue}>{student.tempoComigoMeses} meses</div>
          <div className={ui.muted}>{student.tempoComigoDias} dias</div>
        </div>
        <div className={ui.card}>
          <div className={ui.cardLabel}>Financeiro</div>
          <div className={ui.cardValue}>{student.statusFinanceiro === "EM_DIA" ? "Em dia" : "Em atraso"}</div>
          <div className={ui.muted}>Próx. venc.: {formatDate(student.nextDueAt)}</div>
          <button
            className={ui.buttonSecondary}
            type="button"
            onClick={() => void onRegisterPayment()}
            disabled={isRegisteringPayment || !student.isActive || !student.monthlyFeeCents || !student.nextDueAt}
          >
            {isRegisteringPayment ? "Registrando..." : "Registrar recebimento"}
          </button>
        </div>
        <div className={ui.card}>
          <div className={ui.cardLabel}>Mensalidade</div>
          <div className={ui.cardValue} style={{ fontSize: 18 }}>
            {formatMoneyCents(student.monthlyFeeCents)}
          </div>
          <div className={ui.muted}>&nbsp;</div>
        </div>
        <div className={ui.card}>
          <div className={ui.cardLabel}>Status</div>
          <div className={ui.cardValue} style={{ fontSize: 18 }}>
            {student.isActive ? "Ativo" : "Inativo"}
          </div>
          <div className={ui.muted}>Atualizado: {formatDateTime(student.updatedAt)}</div>
        </div>
      </div>

      <div className={ui.card}>
        <div className={ui.titleRow} style={{ marginBottom: 0 }}>
          <div className={ui.title} style={{ fontSize: 18 }}>
            Dados
          </div>
        </div>
        <div className={ui.grid2}>
          <label className={ui.field}>
            Nome
            <input className={ui.input} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
          </label>
          <label className={ui.field}>
            Email
            <input
              className={ui.input}
              type="email"
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
            />
          </label>
          <label className={ui.field}>
            Telefone
            <input
              className={ui.input}
              value={form.phone}
              onChange={(e) => setForm((f) => ({ ...f, phone: formatPhoneBR(e.target.value) }))}
              inputMode="tel"
              placeholder="(85) 99999-9999"
            />
          </label>
          <label className={ui.field}>
            Mensalidade
            <input
              className={ui.input}
              value={form.monthlyFeeCents}
              onChange={(e) => setForm((f) => ({ ...f, monthlyFeeCents: e.target.value }))}
              inputMode="decimal"
              placeholder="R$ 350,00"
            />
            {moneyInputToCents(form.monthlyFeeCents) !== null ? (
              <span className={ui.muted}>{formatMoneyCents(moneyInputToCents(form.monthlyFeeCents))}</span>
            ) : null}
          </label>
          <label className={ui.field}>
            Próximo vencimento
            <input
              className={ui.input}
              value={form.nextDueAt}
              onChange={(e) => setForm((f) => ({ ...f, nextDueAt: e.target.value }))}
              type="date"
            />
          </label>
          <label className={ui.field}>
            Início
            <input
              className={ui.input}
              value={form.startAt}
              onChange={(e) => setForm((f) => ({ ...f, startAt: e.target.value }))}
              type="date"
            />
          </label>
        </div>
      </div>

      <div className={ui.card}>
        <div className={ui.titleRow} style={{ marginBottom: 0 }}>
          <div className={ui.title} style={{ fontSize: 18 }}>
            Plano ativo
          </div>
          <div className={ui.toolbar}>
            <select
              className={ui.input}
              value={activePlan?.plan.id ?? ""}
              onChange={(e) => void onSetActivePlan(e.target.value)}
            >
              <option value="" disabled>
                Selecione...
              </option>
              {activePlans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {activePlan ? (
          <div className={ui.section}>
            <div className={ui.muted}>
              Início: {formatDate(activePlan.startAt)} ({activePlan.plan.items.length} vídeos)
            </div>
            <table className={ui.table}>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Vídeo</th>
                </tr>
              </thead>
              <tbody>
                {activePlan.plan.items.map((it) => (
                  <tr key={it.id}>
                    <td>{it.position}</td>
                    <td>{it.video.title}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className={ui.muted}>Sem plano ativo</div>
        )}
      </div>

      <div className={ui.card}>
        <div className={ui.titleRow} style={{ marginBottom: 0 }}>
          <div className={ui.title} style={{ fontSize: 18 }}>
            Histórico de consumo
          </div>
          <div className={ui.toolbar}>
            <select className={ui.input} value={planIdFilter} onChange={(e) => setPlanIdFilter(e.target.value)}>
              <option value="">Todos os planos</option>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <select className={ui.input} value={String(pageSize)} onChange={(e) => setPageSize(Number(e.target.value))}>
              <option value="10">10</option>
              <option value="20">20</option>
              <option value="50">50</option>
            </select>
          </div>
        </div>

        <div className={ui.muted}>
          Total: {logsTotal} | Página {page} de {Math.max(1, Math.ceil(logsTotal / pageSize))}
        </div>

        <table className={ui.table}>
          <thead>
            <tr>
              <th>Vídeo</th>
              <th>Início</th>
              <th>Fim</th>
              <th>Progresso</th>
              <th>Registrado</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((l) => (
              <tr key={l.id}>
                <td>
                  <div>{l.video.title}</div>
                  <div className={ui.muted}>Duração: {formatSeconds(l.video.durationSeconds)}</div>
                </td>
                <td>{formatDateTime(l.startedAt)}</td>
                <td>{formatDateTime(l.endedAt)}</td>
                <td>{formatSeconds(l.progressSeconds)}</td>
                <td>{formatDateTime(l.createdAt)}</td>
              </tr>
            ))}
            {logs.length === 0 ? (
              <tr>
                <td colSpan={5} className={ui.muted}>
                  Sem registros
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>

        <div className={ui.toolbar}>
          <button className={ui.buttonSecondary} onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1}>
            Anterior
          </button>
          <button
            className={ui.buttonSecondary}
            onClick={() => setPage((p) => p + 1)}
            disabled={page >= Math.max(1, Math.ceil(logsTotal / pageSize))}
          >
            Próxima
          </button>
        </div>
      </div>
    </div>
  );
}

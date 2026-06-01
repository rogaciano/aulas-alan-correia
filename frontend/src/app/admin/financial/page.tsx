"use client";

import Link from "next/link";
import React from "react";

import { ApiError } from "../../../lib/api";
import { formatDate, formatMoneyCents } from "../../../lib/format";
import { useAuth } from "../../providers";
import ui from "../../../components/ui.module.css";

type ProjectionItem = {
  studentId: string;
  studentName: string;
  studentEmail: string;
  dueAt: string;
  amountCents: number;
  currency: string;
  status: "PAID" | "OPEN" | "OVERDUE" | "CANCELED" | "FAILED";
  transactionId: string | null;
  paidAt: string | null;
};

type ProjectionMonth = {
  month: string;
  expectedCents: number;
  receivedCents: number;
  openCents: number;
  overdueCents: number;
  items: ProjectionItem[];
};

type ProjectionResponse = {
  rangeStart: string;
  rangeEnd: string;
  months: ProjectionMonth[];
  totals: {
    expectedCents: number;
    receivedCents: number;
    openCents: number;
    overdueCents: number;
  };
};

function formatMonth(value: string) {
  const [year, month] = value.split("-").map(Number);
  if (!year || !month) return value;
  return new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(
    new Date(year, month - 1, 1),
  );
}

function statusLabel(status: ProjectionItem["status"]) {
  if (status === "PAID") return "Recebido";
  if (status === "OVERDUE") return "Em atraso";
  if (status === "CANCELED") return "Cancelado";
  if (status === "FAILED") return "Falhou";
  return "Em aberto";
}

export default function FinancialProjectionPage() {
  const { request } = useAuth();
  const [monthsAhead, setMonthsAhead] = React.useState(6);
  const [projection, setProjection] = React.useState<ProjectionResponse | null>(null);
  const [selectedMonth, setSelectedMonth] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await request<ProjectionResponse>(`/admin/financial/projection?months=${monthsAhead}`);
        if (cancelled) return;
        setProjection(res);
        setSelectedMonth((current) => current || res.months[0]?.month || "");
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError) setError(err.message);
        else setError("Erro ao carregar financeiro");
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [monthsAhead, request]);

  const selected = projection?.months.find((month) => month.month === selectedMonth) ?? projection?.months[0];

  return (
    <div className={ui.section}>
      <div className={ui.titleRow}>
        <div>
          <div className={ui.title}>Financeiro</div>
          <div className={ui.muted}>Projecao de recebimentos por vencimento</div>
        </div>
        <div className={ui.toolbar}>
          <select className={ui.input} value={monthsAhead} onChange={(e) => setMonthsAhead(Number(e.target.value))}>
            <option value="3">3 meses</option>
            <option value="6">6 meses</option>
            <option value="12">12 meses</option>
            <option value="24">24 meses</option>
          </select>
        </div>
      </div>

      {error ? <div className={ui.error}>{error}</div> : null}

      <div className={ui.cardGrid}>
        <div className={ui.card}>
          <div className={ui.cardLabel}>Previsto</div>
          <div className={ui.cardValue}>{projection ? formatMoneyCents(projection.totals.expectedCents) : "-"}</div>
          <div className={ui.muted}>{projection ? `${projection.months.length} meses` : "\u00a0"}</div>
        </div>
        <div className={ui.card}>
          <div className={ui.cardLabel}>Recebido</div>
          <div className={ui.cardValue}>{projection ? formatMoneyCents(projection.totals.receivedCents) : "-"}</div>
          <div className={ui.muted}>&nbsp;</div>
        </div>
        <div className={ui.card}>
          <div className={ui.cardLabel}>Em aberto</div>
          <div className={ui.cardValue}>{projection ? formatMoneyCents(projection.totals.openCents) : "-"}</div>
          <div className={ui.muted}>&nbsp;</div>
        </div>
        <div className={ui.card}>
          <div className={ui.cardLabel}>Em atraso</div>
          <div className={ui.cardValue}>{projection ? formatMoneyCents(projection.totals.overdueCents) : "-"}</div>
          <div className={ui.muted}>&nbsp;</div>
        </div>
      </div>

      {isLoading ? (
        <div>Carregando...</div>
      ) : (
        <>
          <table className={ui.table}>
            <thead>
              <tr>
                <th>Mes</th>
                <th>Previsto</th>
                <th>Recebido</th>
                <th>Em aberto</th>
                <th>Em atraso</th>
              </tr>
            </thead>
            <tbody>
              {(projection?.months ?? []).map((month) => (
                <tr key={month.month}>
                  <td>
                    <button className={ui.linkButton} type="button" onClick={() => setSelectedMonth(month.month)}>
                      {formatMonth(month.month)}
                    </button>
                  </td>
                  <td>{formatMoneyCents(month.expectedCents)}</td>
                  <td>{formatMoneyCents(month.receivedCents)}</td>
                  <td>{formatMoneyCents(month.openCents)}</td>
                  <td>{formatMoneyCents(month.overdueCents)}</td>
                </tr>
              ))}
              {projection?.months.length === 0 ? (
                <tr>
                  <td colSpan={5} className={ui.muted}>
                    Nenhuma mensalidade encontrada para projetar
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>

          <div className={ui.card}>
            <div className={ui.titleRow} style={{ marginBottom: 0 }}>
              <div className={ui.title} style={{ fontSize: 18 }}>
                {selected ? formatMonth(selected.month) : "Detalhes"}
              </div>
              <div className={ui.muted}>{selected ? `${selected.items.length} recebimentos` : ""}</div>
            </div>

            <table className={ui.table}>
              <thead>
                <tr>
                  <th>Aluno</th>
                  <th>Vencimento</th>
                  <th>Valor</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {(selected?.items ?? []).map((item) => (
                  <tr key={`${item.studentId}-${item.dueAt}`}>
                    <td>
                      <Link href={`/admin/students/${item.studentId}`}>{item.studentName}</Link>
                      <div className={ui.muted}>{item.studentEmail}</div>
                    </td>
                    <td>{formatDate(item.dueAt)}</td>
                    <td>{formatMoneyCents(item.amountCents, item.currency)}</td>
                    <td>{statusLabel(item.status)}</td>
                  </tr>
                ))}
                {selected && selected.items.length === 0 ? (
                  <tr>
                    <td colSpan={4} className={ui.muted}>
                      Sem recebimentos previstos neste mes
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

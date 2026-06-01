"use client";

import Link from "next/link";
import React from "react";

import { ApiError } from "../../../lib/api";
import { formatBillingInterval, formatDateTime, formatMoneyCents } from "../../../lib/format";
import { useAuth } from "../../providers";
import ui from "../../../components/ui.module.css";

type PlanRow = {
  id: string;
  name: string;
  description: string | null;
  priceCents: number;
  currency: string | null;
  billingInterval: "MONTHLY" | "YEARLY" | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

export default function PlansListPage() {
  const { request } = useAuth();
  const [plans, setPlans] = React.useState<PlanRow[]>([]);
  const [includeInactive, setIncludeInactive] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await request<{ plans: PlanRow[] }>(`/admin/plans${includeInactive ? "?includeInactive=1" : ""}`);
        if (cancelled) return;
        setPlans(res.plans);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError) setError(err.message);
        else setError("Erro ao carregar planos");
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [includeInactive, request]);

  return (
    <div className={ui.section}>
      <div className={ui.titleRow}>
        <div className={ui.title}>Planos</div>
        <div className={ui.toolbar}>
          <Link href="/admin/plans/new" className={ui.button}>
            Criar
          </Link>
        </div>
      </div>

      <div className={ui.toolbar}>
        <label className={ui.toolbar}>
          <input type="checkbox" checked={includeInactive} onChange={(e) => setIncludeInactive(e.target.checked)} />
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
              <th>Preço</th>
              <th>Ciclo</th>
              <th>Status</th>
              <th>Atualizado</th>
            </tr>
          </thead>
          <tbody>
            {plans.map((p) => (
              <tr key={p.id}>
                <td>
                  <Link href={`/admin/plans/${p.id}`}>{p.name}</Link>
                  {p.description ? <div className={ui.muted}>{p.description}</div> : null}
                </td>
                <td>{formatMoneyCents(p.priceCents, p.currency ?? "BRL")}</td>
                <td>{formatBillingInterval(p.billingInterval)}</td>
                <td>{p.isActive ? "Ativo" : "Inativo"}</td>
                <td>{formatDateTime(p.updatedAt)}</td>
              </tr>
            ))}
            {plans.length === 0 ? (
              <tr>
                <td colSpan={5} className={ui.muted}>
                  Nenhum plano encontrado
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      )}
    </div>
  );
}

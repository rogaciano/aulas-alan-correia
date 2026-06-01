"use client";

import Link from "next/link";
import React from "react";
import { useRouter } from "next/navigation";

import { ApiError } from "../../../../lib/api";
import { formatMoneyCents, moneyInputToCents } from "../../../../lib/format";
import { useAuth } from "../../../providers";
import ui from "../../../../components/ui.module.css";

type Plan = {
  id: string;
  name: string;
  description: string | null;
  priceCents: number;
  currency: string | null;
  billingInterval: "MONTHLY" | "YEARLY" | null;
  isActive: boolean;
};

export default function NewPlanPage() {
  const { request } = useAuth();
  const router = useRouter();

  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [price, setPrice] = React.useState("");
  const [billingInterval, setBillingInterval] = React.useState<"" | "MONTHLY" | "YEARLY">("MONTHLY");
  const [isActive, setIsActive] = React.useState(true);

  const [error, setError] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      const parsedPriceCents = moneyInputToCents(price);
      if (parsedPriceCents === null || parsedPriceCents < 0) {
        setError("Informe uma mensalidade valida em reais");
        return;
      }

      const payload: Record<string, unknown> = {
        name,
        priceCents: parsedPriceCents,
        currency: "BRL",
        billingInterval: billingInterval || undefined,
        isActive,
      };
      if (description.trim()) payload.description = description.trim();

      const res = await request<{ plan: Plan }>("/admin/plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      router.replace(`/admin/plans/${res.plan.id}`);
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError("Erro ao criar plano");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className={ui.section}>
      <div className={ui.titleRow}>
        <div>
          <div className={ui.title}>Criar plano</div>
          <div className={ui.muted}>
            <Link href="/admin/plans">Voltar</Link>
          </div>
        </div>
      </div>

      <form onSubmit={onSubmit} className={ui.section}>
        <div className={ui.grid2}>
          <label className={ui.field}>
            Nome
            <input className={ui.input} value={name} onChange={(e) => setName(e.target.value)} required />
          </label>
          <label className={ui.field}>
            Ativo
            <select
              className={ui.input}
              value={isActive ? "1" : "0"}
              onChange={(e) => setIsActive(e.target.value === "1")}
            >
              <option value="1">Sim</option>
              <option value="0">Nao</option>
            </select>
          </label>
          <label className={ui.field}>
            Mensalidade
            <input
              className={ui.input}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              inputMode="decimal"
              placeholder="R$ 350,00"
              required
            />
            {moneyInputToCents(price) !== null ? (
              <span className={ui.muted}>{formatMoneyCents(moneyInputToCents(price), "BRL")}</span>
            ) : null}
          </label>
          <div className={ui.field}>
            <div className={ui.muted}>Moeda</div>
            <div>Real (BRL)</div>
          </div>
          <label className={ui.field}>
            Ciclo
            <select
              className={ui.input}
              value={billingInterval}
              onChange={(e) => setBillingInterval(e.target.value as "MONTHLY" | "YEARLY")}
            >
              <option value="MONTHLY">Mensal</option>
              <option value="YEARLY">Anual</option>
            </select>
          </label>
          <label className={ui.field} style={{ gridColumn: "1 / -1" }}>
            Descricao
            <textarea className={ui.input} value={description} onChange={(e) => setDescription(e.target.value)} rows={4} />
          </label>
        </div>

        {error ? <div className={ui.error}>{error}</div> : null}

        <div className={ui.toolbar}>
          <button className={ui.button} type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Salvando..." : "Criar"}
          </button>
        </div>
      </form>
    </div>
  );
}

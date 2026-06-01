"use client";

import Link from "next/link";
import React from "react";

import { ApiError } from "../../../../lib/api";
import { formatMoneyCents, formatPhoneBR, moneyInputToCents } from "../../../../lib/format";
import { useAuth } from "../../../providers";
import ui from "../../../../components/ui.module.css";

type CreateStudentResponse = {
  student: {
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
  initialPassword: string;
};

export default function NewStudentPage() {
  const { request } = useAuth();
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [monthlyFee, setMonthlyFee] = React.useState<string>("");
  const [nextDueAt, setNextDueAt] = React.useState<string>("");
  const [startAt, setStartAt] = React.useState<string>("");
  const [initialPassword, setInitialPassword] = React.useState<string>("");
  const [created, setCreated] = React.useState<CreateStudentResponse | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    setCreated(null);
    try {
      const payload: Record<string, unknown> = {
        name,
        email,
        phone: phone.trim() ? phone.trim() : null,
      };

      if (monthlyFee.trim()) {
        const parsedMonthlyFeeCents = moneyInputToCents(monthlyFee);
        if (parsedMonthlyFeeCents === null || parsedMonthlyFeeCents < 0) {
          setError("Informe uma mensalidade valida em reais");
          return;
        }
        payload.monthlyFeeCents = parsedMonthlyFeeCents;
      }
      if (nextDueAt.trim()) payload.nextDueAt = nextDueAt;
      if (startAt.trim()) payload.startAt = startAt;
      if (initialPassword.trim()) payload.initialPassword = initialPassword;

      const res = await request<CreateStudentResponse>("/admin/students", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      setCreated(res);
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError("Erro ao cadastrar aluno");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className={ui.section}>
      <div className={ui.titleRow}>
        <div>
          <div className={ui.title}>Cadastrar aluno</div>
          <div className={ui.muted}>
            <Link href="/admin/students">Voltar</Link>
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
            Email
            <input
              className={ui.input}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              type="email"
              required
            />
          </label>
          <label className={ui.field}>
            Telefone
            <input
              className={ui.input}
              value={phone}
              onChange={(e) => setPhone(formatPhoneBR(e.target.value))}
              inputMode="tel"
              placeholder="(85) 99999-9999"
            />
          </label>
          <label className={ui.field}>
            Mensalidade
            <input
              className={ui.input}
              value={monthlyFee}
              onChange={(e) => setMonthlyFee(e.target.value)}
              inputMode="decimal"
              placeholder="R$ 350,00"
            />
            {moneyInputToCents(monthlyFee) !== null ? (
              <span className={ui.muted}>{formatMoneyCents(moneyInputToCents(monthlyFee))}</span>
            ) : null}
          </label>
          <label className={ui.field}>
            Próximo vencimento
            <input className={ui.input} value={nextDueAt} onChange={(e) => setNextDueAt(e.target.value)} type="date" />
          </label>
          <label className={ui.field}>
            Início (tempo comigo)
            <input className={ui.input} value={startAt} onChange={(e) => setStartAt(e.target.value)} type="date" />
          </label>
          <label className={ui.field}>
            Senha inicial (opcional)
            <input className={ui.input} value={initialPassword} onChange={(e) => setInitialPassword(e.target.value)} />
          </label>
        </div>

        {error ? <div className={ui.error}>{error}</div> : null}

        <div className={ui.toolbar}>
          <button className={ui.button} type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Salvando..." : "Salvar"}
          </button>
        </div>
      </form>

      {created ? (
        <div className={ui.card}>
          <div className={ui.cardLabel}>Aluno criado</div>
          <div>
            <Link href={`/admin/students/${created.student.id}`}>{created.student.name}</Link>
          </div>
          <div className={ui.cardLabel}>Senha inicial</div>
          <div className={ui.cardValue} style={{ fontSize: 18 }}>
            {created.initialPassword}
          </div>
          <div className={ui.muted}>O aluno deve trocar a senha no primeiro acesso.</div>
        </div>
      ) : null}
    </div>
  );
}

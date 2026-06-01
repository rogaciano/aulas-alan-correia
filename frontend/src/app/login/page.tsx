"use client";

import React from "react";

import { ApiError } from "../../lib/api";
import type { AuthRole } from "../../lib/auth";
import { useAuth } from "../providers";
import styles from "./styles.module.css";

export default function LoginPage() {
  const { login } = useAuth();
  const [role, setRole] = React.useState<AuthRole>("ADMIN");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      await login({ role, email, password });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Erro ao fazer login");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className={styles.page}>
      <form onSubmit={onSubmit} className={styles.card}>
        <h1 className={styles.title}>Entrar</h1>

        <label className={styles.label}>
          Perfil
          <select value={role} onChange={(e) => setRole(e.target.value as AuthRole)} className={styles.input}>
            <option value="ADMIN">Admin</option>
            <option value="STUDENT">Aluno</option>
          </select>
        </label>

        <label className={styles.label}>
          Email
          <input
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            type="email"
            autoComplete="email"
            className={styles.input}
            required
          />
        </label>

        <label className={styles.label}>
          Senha
          <input
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            type="password"
            autoComplete="current-password"
            className={styles.input}
            required
          />
        </label>

        {error ? <div className={styles.error}>{error}</div> : null}

        <button type="submit" className={styles.button} disabled={isSubmitting}>
          {isSubmitting ? "Entrando..." : "Entrar"}
        </button>
      </form>
    </div>
  );
}

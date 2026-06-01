"use client";

import Link from "next/link";
import React from "react";
import { useParams, useRouter } from "next/navigation";

import { ApiError } from "../../../../lib/api";
import {
  centsToMoneyInput,
  formatDateTime,
  formatMoneyCents,
  moneyInputToCents,
} from "../../../../lib/format";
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
  createdAt: string;
  updatedAt: string;
};

type PlanItem = {
  id: string;
  position: number;
  createdAt: string;
  video: {
    id: string;
    title: string;
    description: string | null;
    durationSeconds: number | null;
    isPublished: boolean;
    sourceUrl: string;
    createdAt: string;
    updatedAt: string;
  };
};

type VideoRow = {
  id: string;
  title: string;
  durationSeconds: number | null;
  isPublished: boolean;
  createdAt: string;
  updatedAt: string;
};

async function fetchPlanData(
  request: (path: string, init?: RequestInit) => Promise<unknown>,
  id: string,
): Promise<{ plan: Plan; items: PlanItem[] }> {
  const [p, it] = await Promise.all([
    request(`/admin/plans/${id}`) as Promise<{ plan: Plan }>,
    request(`/admin/plans/${id}/items`) as Promise<{ items: PlanItem[] }>,
  ]);
  return { plan: p.plan, items: it.items };
}

export default function PlanShowPage() {
  const params = useParams<{ id: string }>();
  const id = String(params.id);
  const router = useRouter();
  const { request } = useAuth();

  const [plan, setPlan] = React.useState<Plan | null>(null);
  const [items, setItems] = React.useState<PlanItem[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [isSavingPlan, setIsSavingPlan] = React.useState(false);
  const [isDeletingPlan, setIsDeletingPlan] = React.useState(false);
  const [isSavingOrder, setIsSavingOrder] = React.useState(false);
  const [isAddingItem, setIsAddingItem] = React.useState(false);

  const [form, setForm] = React.useState({
    name: "",
    description: "",
    priceCents: "",
    currency: "BRL",
    billingInterval: "MONTHLY" as "MONTHLY" | "YEARLY",
    isActive: true,
  });

  const [videoSearch, setVideoSearch] = React.useState("");
  const [videoResults, setVideoResults] = React.useState<VideoRow[]>([]);
  const [isSearching, setIsSearching] = React.useState(false);

  async function refresh() {
    const data = await fetchPlanData(request, id);
    setPlan(data.plan);
    setItems(data.items);
    setForm({
      name: data.plan.name,
      description: data.plan.description ?? "",
      priceCents: centsToMoneyInput(data.plan.priceCents),
      currency: "BRL",
      billingInterval: (data.plan.billingInterval ?? "MONTHLY") as "MONTHLY" | "YEARLY",
      isActive: data.plan.isActive,
    });
  }

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      setIsLoading(true);
      setError(null);
      try {
        const data = await fetchPlanData(request, id);
        if (cancelled) return;
        setPlan(data.plan);
        setItems(data.items);
        setForm({
          name: data.plan.name,
          description: data.plan.description ?? "",
          priceCents: centsToMoneyInput(data.plan.priceCents),
          currency: "BRL",
          billingInterval: (data.plan.billingInterval ?? "MONTHLY") as "MONTHLY" | "YEARLY",
          isActive: data.plan.isActive,
        });
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError) setError(err.message);
        else setError("Erro ao carregar plano");
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, request]);

  async function onSavePlan() {
    setError(null);
    setIsSavingPlan(true);
    try {
      const parsedPriceCents = moneyInputToCents(form.priceCents);
      if (parsedPriceCents === null || parsedPriceCents < 0) {
        setError("Informe uma mensalidade valida em reais");
        return;
      }

      const payload: Record<string, unknown> = {
        name: form.name,
        priceCents: parsedPriceCents,
        currency: "BRL",
        billingInterval: form.billingInterval,
        isActive: form.isActive,
        description: form.description.trim() ? form.description.trim() : null,
      };
      const res = await request<{ plan: Plan }>(`/admin/plans/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      setPlan(res.plan);
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError("Erro ao salvar plano");
    } finally {
      setIsSavingPlan(false);
    }
  }

  async function onDeletePlan() {
    if (!confirm("Excluir plano?")) return;
    setError(null);
    setIsDeletingPlan(true);
    try {
      await request(`/admin/plans/${id}`, { method: "DELETE" });
      router.replace("/admin/plans");
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError("Erro ao excluir plano");
    } finally {
      setIsDeletingPlan(false);
    }
  }

  function moveItem(itemId: string, delta: number) {
    setItems((curr) => {
      const idx = curr.findIndex((x) => x.id === itemId);
      if (idx < 0) return curr;
      const nextIdx = idx + delta;
      if (nextIdx < 0 || nextIdx >= curr.length) return curr;
      const copy = curr.slice();
      const [it] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, it);
      return copy.map((x, i) => ({ ...x, position: i + 1 }));
    });
  }

  async function onSaveOrder() {
    setError(null);
    setIsSavingOrder(true);
    try {
      const itemIds = items.map((i) => i.id);
      const res = await request<{ items: PlanItem[] }>(`/admin/plans/${id}/items/reorder`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemIds }),
      });
      setItems(res.items);
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError("Erro ao salvar ordenação");
    } finally {
      setIsSavingOrder(false);
    }
  }

  async function onRemoveItem(itemId: string) {
    if (!confirm("Remover vídeo do plano?")) return;
    setError(null);
    try {
      await request(`/admin/plans/${id}/items/${itemId}`, { method: "DELETE" });
      await refresh();
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError("Erro ao remover item");
    }
  }

  async function onAddVideo(videoId: string) {
    setError(null);
    setIsAddingItem(true);
    try {
      await request(`/admin/plans/${id}/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ videoId }),
      });
      await refresh();
      setVideoResults([]);
      setVideoSearch("");
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError("Erro ao adicionar vídeo");
    } finally {
      setIsAddingItem(false);
    }
  }

  async function onSearchVideos() {
    setError(null);
    setIsSearching(true);
    try {
      const qs = new URLSearchParams();
      qs.set("page", "1");
      qs.set("pageSize", "20");
      if (videoSearch.trim()) qs.set("q", videoSearch.trim());
      const res = await request<{ videos: VideoRow[] }>(`/admin/videos?${qs.toString()}`);
      setVideoResults(res.videos);
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError("Erro ao buscar vídeos");
    } finally {
      setIsSearching(false);
    }
  }

  if (isLoading) return <div>Carregando...</div>;

  if (!plan) {
    return (
      <div className={ui.section}>
        <div className={ui.titleRow}>
          <div className={ui.title}>Plano</div>
          <Link href="/admin/plans" className={ui.buttonSecondary}>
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
          <div className={ui.title}>{plan.name}</div>
          <div className={ui.muted}>
            <Link href="/admin/plans">Voltar</Link>
          </div>
        </div>
        <div className={ui.toolbar}>
          <button className={ui.buttonSecondary} onClick={() => void onSavePlan()} disabled={isSavingPlan}>
            {isSavingPlan ? "Salvando..." : "Salvar"}
          </button>
          <button className={ui.buttonDanger} onClick={() => void onDeletePlan()} disabled={isDeletingPlan}>
            {isDeletingPlan ? "Excluindo..." : "Excluir"}
          </button>
        </div>
      </div>

      {error ? <div className={ui.error}>{error}</div> : null}

      <div className={ui.card}>
        <div className={ui.grid2}>
          <label className={ui.field}>
            Nome
            <input className={ui.input} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
          </label>
          <label className={ui.field}>
            Ativo
            <select className={ui.input} value={form.isActive ? "1" : "0"} onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.value === "1" }))}>
              <option value="1">Sim</option>
              <option value="0">Nao</option>
            </select>
          </label>
          <label className={ui.field}>
            Mensalidade
            <input className={ui.input} value={form.priceCents} onChange={(e) => setForm((f) => ({ ...f, priceCents: e.target.value }))} inputMode="decimal" placeholder="R$ 350,00" />
            {moneyInputToCents(form.priceCents) !== null ? (
              <span className={ui.muted}>{formatMoneyCents(moneyInputToCents(form.priceCents), "BRL")}</span>
            ) : null}
          </label>
          <label className={ui.field}>
            Moeda
            <input className={ui.input} value="Real (BRL)" readOnly />
          </label>
          <label className={ui.field}>
            Ciclo
            <select className={ui.input} value={form.billingInterval} onChange={(e) => setForm((f) => ({ ...f, billingInterval: e.target.value as "MONTHLY" | "YEARLY" }))}>
              <option value="MONTHLY">Mensal</option>
              <option value="YEARLY">Anual</option>
            </select>
          </label>
          <div className={ui.field}>
            <div className={ui.muted}>Atualizado</div>
            <div>{formatDateTime(plan.updatedAt)}</div>
          </div>
          <label className={ui.field} style={{ gridColumn: "1 / -1" }}>
            Descricao
            <textarea className={ui.input} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} rows={4} />
          </label>
        </div>
      </div>

      <div className={ui.card}>
        <div className={ui.titleRow} style={{ marginBottom: 0 }}>
          <div className={ui.title} style={{ fontSize: 18 }}>
            Itens do plano
          </div>
          <div className={ui.toolbar}>
            <button className={ui.buttonSecondary} onClick={() => void onSaveOrder()} disabled={isSavingOrder || items.length === 0}>
              {isSavingOrder ? "Salvando..." : "Salvar ordenação"}
            </button>
          </div>
        </div>

        <div className={ui.muted}>{items.length} vídeos</div>

        <table className={ui.table}>
          <thead>
            <tr>
              <th>#</th>
              <th>Vídeo</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it, idx) => (
              <tr key={it.id}>
                <td>{idx + 1}</td>
                <td>
                  <div>{it.video.title}</div>
                  <div className={ui.muted}>{it.video.id}</div>
                </td>
                <td>
                  <div className={ui.toolbar}>
                    <button className={ui.buttonSecondary} disabled={idx === 0} onClick={() => moveItem(it.id, -1)}>
                      ↑
                    </button>
                    <button className={ui.buttonSecondary} disabled={idx === items.length - 1} onClick={() => moveItem(it.id, 1)}>
                      ↓
                    </button>
                    <button className={ui.buttonDanger} onClick={() => void onRemoveItem(it.id)}>
                      Remover
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {items.length === 0 ? (
              <tr>
                <td colSpan={3} className={ui.muted}>
                  Sem itens
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <div className={ui.card}>
        <div className={ui.titleRow} style={{ marginBottom: 0 }}>
          <div className={ui.title} style={{ fontSize: 18 }}>
            Adicionar vídeo
          </div>
        </div>

        <div className={ui.toolbar}>
          <input className={ui.input} placeholder="Buscar vídeos" value={videoSearch} onChange={(e) => setVideoSearch(e.target.value)} />
          <button className={ui.buttonSecondary} onClick={() => void onSearchVideos()} disabled={isSearching}>
            {isSearching ? "Buscando..." : "Buscar"}
          </button>
        </div>

        <table className={ui.table}>
          <thead>
            <tr>
              <th>Título</th>
              <th>Status</th>
              <th>Ação</th>
            </tr>
          </thead>
          <tbody>
            {videoResults.map((v) => (
              <tr key={v.id}>
                <td>
                  <div>{v.title}</div>
                  <div className={ui.muted}>{v.id}</div>
                </td>
                <td>{v.isPublished ? "Publicado" : "Rascunho"}</td>
                <td>
                  <button className={ui.button} disabled={isAddingItem} onClick={() => void onAddVideo(v.id)}>
                    Adicionar
                  </button>
                </td>
              </tr>
            ))}
            {videoResults.length === 0 ? (
              <tr>
                <td colSpan={3} className={ui.muted}>
                  Use a busca para listar vídeos
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}

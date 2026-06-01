"use client";

import Link from "next/link";
import React from "react";

import { ApiError } from "../../../lib/api";
import { formatDateTime, formatSeconds } from "../../../lib/format";
import { useAuth } from "../../providers";
import ui from "../../../components/ui.module.css";

type VideoRow = {
  id: string;
  title: string;
  durationSeconds: number | null;
  isPublished: boolean;
  mimeType: string | null;
  sizeBytes: number | null;
  createdAt: string;
  updatedAt: string;
};

export default function VideosListPage() {
  const { request } = useAuth();
  const [q, setQ] = React.useState("");
  const [isPublished, setIsPublished] = React.useState<string>("");
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(20);
  const [total, setTotal] = React.useState(0);
  const [videos, setVideos] = React.useState<VideoRow[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      setIsLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams();
        qs.set("page", String(page));
        qs.set("pageSize", String(pageSize));
        if (q.trim()) qs.set("q", q.trim());
        if (isPublished === "1") qs.set("isPublished", "1");
        if (isPublished === "0") qs.set("isPublished", "0");

        const res = await request<{ page: number; pageSize: number; total: number; videos: VideoRow[] }>(
          `/admin/videos?${qs.toString()}`,
        );
        if (cancelled) return;
        setTotal(res.total);
        setVideos(res.videos);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError) setError(err.message);
        else setError("Erro ao carregar vídeos");
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isPublished, page, pageSize, q, request]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className={ui.section}>
      <div className={ui.titleRow}>
        <div className={ui.title}>Vídeos</div>
        <div className={ui.toolbar}>
          <Link href="/admin/videos/upload" className={ui.button}>
            Upload
          </Link>
        </div>
      </div>

      <div className={ui.toolbar}>
        <input className={ui.input} placeholder="Buscar por título" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className={ui.input} value={isPublished} onChange={(e) => setIsPublished(e.target.value)}>
          <option value="">Publicados + não publicados</option>
          <option value="1">Somente publicados</option>
          <option value="0">Somente não publicados</option>
        </select>
        <select className={ui.input} value={String(pageSize)} onChange={(e) => setPageSize(Number(e.target.value))}>
          <option value="10">10</option>
          <option value="20">20</option>
          <option value="50">50</option>
        </select>
      </div>

      {error ? <div className={ui.error}>{error}</div> : null}

      {isLoading ? (
        <div>Carregando...</div>
      ) : (
        <div className={ui.section}>
          <div className={ui.muted}>
            Total: {total} | Página {page} de {totalPages}
          </div>
          <table className={ui.table}>
            <thead>
              <tr>
                <th>Título</th>
                <th>Duração</th>
                <th>Status</th>
                <th>Atualizado</th>
              </tr>
            </thead>
            <tbody>
              {videos.map((v) => (
                <tr key={v.id}>
                  <td>
                    <Link href={`/admin/videos/${v.id}`}>{v.title}</Link>
                    <div className={ui.muted}>{v.id}</div>
                  </td>
                  <td>{formatSeconds(v.durationSeconds)}</td>
                  <td>{v.isPublished ? "Publicado" : "Rascunho"}</td>
                  <td>{formatDateTime(v.updatedAt)}</td>
                </tr>
              ))}
              {videos.length === 0 ? (
                <tr>
                  <td colSpan={4} className={ui.muted}>
                    Nenhum vídeo encontrado
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>

          <div className={ui.toolbar}>
            <button className={ui.buttonSecondary} onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1}>
              Anterior
            </button>
            <button className={ui.buttonSecondary} onClick={() => setPage((p) => p + 1)} disabled={page >= totalPages}>
              Próxima
            </button>
          </div>
        </div>
      )}
    </div>
  );
}


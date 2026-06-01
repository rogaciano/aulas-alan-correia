"use client";

import Link from "next/link";
import React from "react";
import { useParams, useRouter } from "next/navigation";

import { ApiError } from "../../../../lib/api";
import { formatDateTime, formatSeconds } from "../../../../lib/format";
import { useAuth } from "../../../providers";
import ui from "../../../../components/ui.module.css";

type Video = {
  id: string;
  title: string;
  description: string | null;
  sourceUrl: string;
  storagePath: string | null;
  originalFilename: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
  durationSeconds: number | null;
  isPublished: boolean;
  createdAt: string;
  updatedAt: string;
};

export default function VideoShowPage() {
  const params = useParams<{ id: string }>();
  const id = String(params.id);
  const router = useRouter();
  const { request } = useAuth();

  const [video, setVideo] = React.useState<Video | null>(null);
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [durationSeconds, setDurationSeconds] = React.useState("");
  const [isPublished, setIsPublished] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [isSaving, setIsSaving] = React.useState(false);
  const [isDeleting, setIsDeleting] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await request<{ video: Video }>(`/admin/videos/${id}`);
        if (cancelled) return;
        setVideo(res.video);
        setTitle(res.video.title);
        setDescription(res.video.description ?? "");
        setDurationSeconds(res.video.durationSeconds === null ? "" : String(res.video.durationSeconds));
        setIsPublished(res.video.isPublished);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError) setError(err.message);
        else setError("Erro ao carregar vídeo");
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, request]);

  async function onSave() {
    setError(null);
    setIsSaving(true);
    try {
      const payload: Record<string, unknown> = {
        title,
        description: description.trim() ? description.trim() : null,
        isPublished,
      };
      payload.durationSeconds = durationSeconds.trim() ? Number(durationSeconds) : null;

      const res = await request<{ video: Video }>(`/admin/videos/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      setVideo((v) => (v ? { ...v, ...res.video } : res.video));
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError("Erro ao salvar vídeo");
    } finally {
      setIsSaving(false);
    }
  }

  async function onDelete() {
    if (!confirm("Excluir vídeo?")) return;
    setError(null);
    setIsDeleting(true);
    try {
      await request(`/admin/videos/${id}`, { method: "DELETE" });
      router.replace("/admin/videos");
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError("Erro ao excluir vídeo");
    } finally {
      setIsDeleting(false);
    }
  }

  if (isLoading) return <div>Carregando...</div>;

  return (
    <div className={ui.section}>
      <div className={ui.titleRow}>
        <div>
          <div className={ui.title}>{video?.title ?? "Vídeo"}</div>
          <div className={ui.muted}>
            <Link href="/admin/videos">Voltar</Link>
          </div>
        </div>
        <div className={ui.toolbar}>
          <button className={ui.buttonSecondary} onClick={() => void onSave()} disabled={isSaving}>
            {isSaving ? "Salvando..." : "Salvar"}
          </button>
          <button className={ui.buttonDanger} onClick={() => void onDelete()} disabled={isDeleting}>
            {isDeleting ? "Excluindo..." : "Excluir"}
          </button>
        </div>
      </div>

      {error ? <div className={ui.error}>{error}</div> : null}

      {video?.storagePath ? (
        <div className={ui.card}>
          <div className={ui.cardLabel}>Preview</div>
          <video controls style={{ width: "100%", maxWidth: 900 }} src={`/api/video/stream/${video.id}`} />
        </div>
      ) : (
        <div className={ui.card}>
          <div className={ui.cardLabel}>Preview</div>
          <div className={ui.muted}>Vídeo sem arquivo armazenado</div>
        </div>
      )}

      <div className={ui.card}>
        <div className={ui.grid2}>
          <label className={ui.field}>
            Título
            <input className={ui.input} value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className={ui.field}>
            Publicado
            <select className={ui.input} value={isPublished ? "1" : "0"} onChange={(e) => setIsPublished(e.target.value === "1")}>
              <option value="0">Não</option>
              <option value="1">Sim</option>
            </select>
          </label>
          <label className={ui.field}>
            Duração (segundos)
            <input className={ui.input} value={durationSeconds} onChange={(e) => setDurationSeconds(e.target.value)} inputMode="numeric" />
            <span className={ui.muted}>{formatSeconds(durationSeconds.trim() ? Number(durationSeconds) : null)}</span>
          </label>
          <div className={ui.field}>
            <div className={ui.muted}>Criado</div>
            <div>{video ? formatDateTime(video.createdAt) : "-"}</div>
            <div className={ui.muted}>Atualizado</div>
            <div>{video ? formatDateTime(video.updatedAt) : "-"}</div>
          </div>
          <label className={ui.field} style={{ gridColumn: "1 / -1" }}>
            Descrição
            <textarea className={ui.input} rows={4} value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
        </div>
      </div>
    </div>
  );
}


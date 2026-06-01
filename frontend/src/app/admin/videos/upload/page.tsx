"use client";

import Link from "next/link";
import React from "react";

import { ApiError } from "../../../../lib/api";
import { useAuth } from "../../../providers";
import ui from "../../../../components/ui.module.css";

type UploadedVideo = {
  video: {
    id: string;
    title: string;
    description: string | null;
    sourceUrl: string;
    durationSeconds: number | null;
    isPublished: boolean;
    createdAt: string;
    updatedAt: string;
  };
};

export default function VideoUploadPage() {
  const { request } = useAuth();
  const [file, setFile] = React.useState<File | null>(null);
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [durationSeconds, setDurationSeconds] = React.useState("");
  const [isPublished, setIsPublished] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [uploaded, setUploaded] = React.useState<UploadedVideo | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setError(null);
    setIsSubmitting(true);
    setUploaded(null);
    try {
      const fd = new FormData();
      fd.set("video", file);
      if (title.trim()) fd.set("title", title.trim());
      if (description.trim()) fd.set("description", description.trim());
      if (durationSeconds.trim()) fd.set("durationSeconds", durationSeconds.trim());
      if (isPublished) fd.set("isPublished", "1");

      const res = await request<UploadedVideo>("/admin/videos/upload", {
        method: "POST",
        body: fd,
      });
      setUploaded(res);
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError("Erro ao enviar vídeo");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className={ui.section}>
      <div className={ui.titleRow}>
        <div>
          <div className={ui.title}>Upload de vídeo</div>
          <div className={ui.muted}>
            <Link href="/admin/videos">Voltar</Link>
          </div>
        </div>
      </div>

      <form onSubmit={onSubmit} className={ui.section}>
        <div className={ui.grid2}>
          <label className={ui.field}>
            Arquivo
            <input
              className={ui.input}
              type="file"
              accept="video/*"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              required
            />
          </label>
          <label className={ui.field}>
            Título (opcional)
            <input className={ui.input} value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className={ui.field}>
            Duração em segundos (opcional)
            <input
              className={ui.input}
              value={durationSeconds}
              onChange={(e) => setDurationSeconds(e.target.value)}
              inputMode="numeric"
            />
          </label>
          <label className={ui.field}>
            Publicar
            <select className={ui.input} value={isPublished ? "1" : "0"} onChange={(e) => setIsPublished(e.target.value === "1")}>
              <option value="0">Não</option>
              <option value="1">Sim</option>
            </select>
          </label>
          <label className={ui.field} style={{ gridColumn: "1 / -1" }}>
            Descrição (opcional)
            <textarea className={ui.input} value={description} onChange={(e) => setDescription(e.target.value)} rows={4} />
          </label>
        </div>

        {error ? <div className={ui.error}>{error}</div> : null}

        <div className={ui.toolbar}>
          <button className={ui.button} type="submit" disabled={isSubmitting || !file}>
            {isSubmitting ? "Enviando..." : "Enviar"}
          </button>
        </div>
      </form>

      {uploaded ? (
        <div className={ui.card}>
          <div className={ui.cardLabel}>Upload concluído</div>
          <div>
            <Link href={`/admin/videos/${uploaded.video.id}`}>{uploaded.video.title}</Link>
          </div>
          <div className={ui.muted}>{uploaded.video.id}</div>
        </div>
      ) : null}
    </div>
  );
}


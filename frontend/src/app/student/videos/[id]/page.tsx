"use client";

import Link from "next/link";
import React from "react";
import { useParams } from "next/navigation";

import { ApiError } from "../../../../lib/api";
import { formatSeconds } from "../../../../lib/format";
import { useAuth } from "../../../providers";
import ui from "../../../../components/ui.module.css";

type Video = {
  id: string;
  title: string;
  description: string | null;
  durationSeconds: number | null;
  isPublished: boolean;
  sourceUrl: string;
  createdAt: string;
  updatedAt: string;
};

type ActivePlan = {
  id: string;
  startAt: string;
  plan: {
    id: string;
    name: string;
    items: { id: string; position: number; video: { id: string; title: string; durationSeconds: number | null } }[];
  };
};

export default function StudentVideoPage() {
  const params = useParams<{ id: string }>();
  const id = String(params.id);
  const { request } = useAuth();
  const [video, setVideo] = React.useState<Video | null>(null);
  const [activePlan, setActivePlan] = React.useState<ActivePlan | null>(null);
  const [progressByVideoId, setProgressByVideoId] = React.useState<
    Record<string, { progressSeconds: number; completed: boolean }>
  >({});
  const [error, setError] = React.useState<string | null>(null);
  const [isSavingProgress, setIsSavingProgress] = React.useState(false);
  const [isEnded, setIsEnded] = React.useState(false);

  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const lastKnownSecondsRef = React.useRef(0);
  const lastSentSecondsRef = React.useRef(0);
  const resumeAtSecondsRef = React.useRef(0);
  const sendInFlightRef = React.useRef<Promise<void> | null>(null);
  const pendingProgressRef = React.useRef<{ progressSeconds: number; completed: boolean } | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      setError(null);
      try {
        const [res, ap, pr] = await Promise.all([
          request<{ video: Video }>(`/videos/${id}`),
          request<{ activePlan: ActivePlan | null }>("/students/me/active-plan"),
          request<{ progressByVideoId: Record<string, { progressSeconds: number; completed: boolean }> }>(
            "/students/me/active-plan/progress",
          ),
        ]);
        if (cancelled) return;
        setVideo(res.video);
        setActivePlan(ap.activePlan);
        setProgressByVideoId(pr.progressByVideoId ?? {});
        setIsEnded(false);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError) setError(err.message);
        else setError("Erro ao carregar vídeo");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, request]);

  const itemsSorted = React.useMemo(() => {
    return activePlan?.plan.items.slice().sort((a, b) => a.position - b.position) ?? [];
  }, [activePlan]);

  const currentIndex = itemsSorted.findIndex((it) => it.video.id === id);
  const prevItem = currentIndex > 0 ? itemsSorted[currentIndex - 1] : null;
  const nextItem = currentIndex >= 0 && currentIndex < itemsSorted.length - 1 ? itemsSorted[currentIndex + 1] : null;

  const currentProgress = progressByVideoId[id] ?? { progressSeconds: 0, completed: false };
  const resumeSeconds = currentProgress.completed ? 0 : currentProgress.progressSeconds;

  React.useEffect(() => {
    resumeAtSecondsRef.current = resumeSeconds;
    lastKnownSecondsRef.current = resumeSeconds;
    lastSentSecondsRef.current = resumeSeconds;
  }, [resumeSeconds, id]);

  const flushProgress = React.useCallback(async (params: { progressSeconds: number; completed: boolean }) => {
    pendingProgressRef.current = params;
    if (sendInFlightRef.current) return;

    sendInFlightRef.current = (async () => {
      setIsSavingProgress(true);
      try {
        while (pendingProgressRef.current) {
          const next = pendingProgressRef.current;
          pendingProgressRef.current = null;
          const payload = await request<{ log: { videoId: string; progressSeconds: number; endedAt: string | null } }>(
            `/students/me/active-plan/videos/${encodeURIComponent(id)}/progress`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(next),
            },
          );
          setProgressByVideoId((prev) => ({
            ...prev,
            [payload.log.videoId]: { progressSeconds: payload.log.progressSeconds, completed: Boolean(payload.log.endedAt) },
          }));
        }
      } catch {
      } finally {
        setIsSavingProgress(false);
      }
    })().finally(() => {
      sendInFlightRef.current = null;
    });

    await sendInFlightRef.current;
  }, [id, request]);

  function onLoadedMetadata() {
    const el = videoRef.current;
    if (!el) return;
    const resumeAt = resumeAtSecondsRef.current;
    if (!resumeAt) return;
    const dur = Number.isFinite(el.duration) && el.duration > 0 ? Math.floor(el.duration) : null;
    const safeAt = Math.max(0, Math.min(resumeAt, dur !== null ? Math.max(0, dur - 1) : resumeAt));
    if (safeAt > 0) {
      try {
        el.currentTime = safeAt;
      } catch {}
    }
  }

  function onTimeUpdate() {
    const el = videoRef.current;
    if (!el) return;
    const current = Math.max(0, Math.floor(el.currentTime));
    lastKnownSecondsRef.current = current;

    if (current > lastSentSecondsRef.current + 9) {
      lastSentSecondsRef.current = current;
      void flushProgress({ progressSeconds: current, completed: false });
    }
  }

  function onPause() {
    const el = videoRef.current;
    if (!el) return;
    const current = Math.max(0, Math.floor(el.currentTime));
    lastKnownSecondsRef.current = current;
    if (current > lastSentSecondsRef.current) {
      lastSentSecondsRef.current = current;
      void flushProgress({ progressSeconds: current, completed: false });
    }
  }

  function onEnded() {
    setIsEnded(true);
    const el = videoRef.current;
    const current = el ? Math.max(0, Math.floor(el.currentTime)) : lastKnownSecondsRef.current;
    lastKnownSecondsRef.current = current;
    lastSentSecondsRef.current = Math.max(lastSentSecondsRef.current, current);
    void flushProgress({ progressSeconds: current, completed: true });
  }

  React.useEffect(() => {
    return () => {
      const current = lastKnownSecondsRef.current;
      if (current > 0) {
        void flushProgress({ progressSeconds: current, completed: false });
      }
    };
  }, [id, flushProgress]);

  return (
    <div className={ui.section}>
      <div className={ui.titleRow}>
        <div>
          <div className={ui.title}>{video?.title ?? "Vídeo"}</div>
          <div className={ui.muted}>
            <Link href="/student">Voltar</Link>
          </div>
        </div>
        <div className={ui.toolbar}>
          {prevItem ? (
            <Link className={ui.buttonSecondary} href={`/student/videos/${prevItem.video.id}`}>
              Anterior
            </Link>
          ) : null}
          {nextItem ? (
            <Link className={ui.buttonSecondary} href={`/student/videos/${nextItem.video.id}`}>
              Próximo
            </Link>
          ) : null}
        </div>
      </div>

      {error ? <div className={ui.error}>{error}</div> : null}

      <div className={ui.card}>
        <video
          ref={videoRef}
          controls
          style={{ width: "100%", maxWidth: 900 }}
          src={`/api/video/stream/${encodeURIComponent(id)}`}
          onLoadedMetadata={onLoadedMetadata}
          onTimeUpdate={onTimeUpdate}
          onPause={onPause}
          onEnded={onEnded}
        />
        {video ? (
          <div className={ui.section}>
            <div className={ui.muted}>Duração: {formatSeconds(video.durationSeconds)}</div>
            <div className={ui.muted}>
              Status:{" "}
              {currentProgress.completed
                ? "Assistido"
                : currentProgress.progressSeconds > 0
                  ? `Em andamento (${formatSeconds(currentProgress.progressSeconds)})`
                  : "Não iniciado"}
              {isSavingProgress ? " · salvando..." : null}
            </div>
            {video.description ? <div>{video.description}</div> : null}
            {isEnded && nextItem ? (
              <div className={ui.toolbar}>
                <Link className={ui.button} href={`/student/videos/${nextItem.video.id}`}>
                  Ir para o próximo
                </Link>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {activePlan ? (
        <div className={ui.card}>
          <div className={ui.titleRow} style={{ marginBottom: 0 }}>
            <div className={ui.title} style={{ fontSize: 18 }}>
              Sequência do plano
            </div>
            <div className={ui.muted}>{activePlan.plan.name}</div>
          </div>
          <table className={ui.table}>
            <thead>
              <tr>
                <th>#</th>
                <th>Vídeo</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {itemsSorted.map((it) => {
                const pr = progressByVideoId[it.video.id] ?? { progressSeconds: 0, completed: false };
                const status = pr.completed ? "Assistido" : pr.progressSeconds > 0 ? "Em andamento" : "Não iniciado";
                const isCurrent = it.video.id === id;
                return (
                  <tr key={it.id} style={isCurrent ? { background: "rgba(0, 0, 0, 0.03)" } : undefined}>
                    <td>{it.position}</td>
                    <td>
                      <Link href={`/student/videos/${it.video.id}`}>{it.video.title}</Link>
                    </td>
                    <td>{status}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

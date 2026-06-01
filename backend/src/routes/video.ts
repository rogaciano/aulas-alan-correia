import fs from "node:fs";
import path from "node:path";

import express from "express";
import { StudentPlanStatus } from "@prisma/client";

import { asyncHandler } from "../lib/async-handler";
import { parseSingleByteRangeHeader } from "../lib/http-range";
import { ensureVideoStorageDir, getVideoStorageDir, resolveVideoPath } from "../lib/video-storage";
import { authenticate } from "../middleware/auth";
import { prisma } from "../prisma";

export const videoRouter = express.Router();

function parsePositiveInt(value: unknown, fallback: number, params?: { min?: number; max?: number }) {
  if (value === undefined || value === null || value === "") return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  const rounded = Math.floor(n);
  const min = params?.min ?? 1;
  const max = params?.max ?? Number.MAX_SAFE_INTEGER;
  if (rounded < min) return min;
  if (rounded > max) return max;
  return rounded;
}

function parseSearchQuery(value: unknown) {
  const q = value !== undefined && value !== null ? String(value).trim() : "";
  return q ? q.slice(0, 200) : null;
}

async function studentCanAccessVideo(params: { studentId: string; videoId: string }) {
  const canAccess = await prisma.planItem.findFirst({
    where: {
      videoId: params.videoId,
      plan: {
        isActive: true,
        students: { some: { studentId: params.studentId, status: StudentPlanStatus.ACTIVE } },
      },
    },
    select: { id: true },
  });
  return Boolean(canAccess);
}

videoRouter.get(
  "/",
  authenticate,
  asyncHandler(async (req, res) => {
    const auth = (req as unknown as { auth: { role: "ADMIN" | "STUDENT"; studentId?: string } }).auth;
    const page = parsePositiveInt(req.query.page, 1, { min: 1 });
    const pageSize = parsePositiveInt(req.query.pageSize, 20, { min: 1, max: 100 });
    const q = parseSearchQuery(req.query.q);

    const whereBase = q ? { title: { contains: q, mode: "insensitive" as const } } : {};

    const where =
      auth.role === "STUDENT" && auth.studentId
        ? {
            ...whereBase,
            isPublished: true,
            planItems: {
              some: {
                plan: {
                  isActive: true,
                  students: { some: { studentId: auth.studentId, status: StudentPlanStatus.ACTIVE } },
                },
              },
            },
          }
        : whereBase;

    const [total, videos] = await prisma.$transaction([
      prisma.video.count({ where }),
      prisma.video.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          title: true,
          description: true,
          durationSeconds: true,
          isPublished: true,
          sourceUrl: true,
          mimeType: true,
          sizeBytes: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
    ]);

    res.status(200).json({ page, pageSize, total, videos });
  }),
);

videoRouter.get(
  "/:id",
  authenticate,
  asyncHandler(async (req, res) => {
    const auth = (req as unknown as { auth: { role: "ADMIN" | "STUDENT"; studentId?: string } }).auth;
    const id = String(req.params.id);

    const video = await prisma.video.findUnique({
      where: { id },
      select: {
        id: true,
        title: true,
        description: true,
        durationSeconds: true,
        isPublished: true,
        sourceUrl: true,
        mimeType: true,
        sizeBytes: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!video) {
      res.status(404).json({ error: "Vídeo não encontrado" });
      return;
    }

    if (auth.role === "STUDENT") {
      if (!auth.studentId) {
        res.status(403).json({ error: "Sem permissão" });
        return;
      }

      if (!video.isPublished) {
        res.status(403).json({ error: "Sem permissão" });
        return;
      }

      const canAccess = await studentCanAccessVideo({ studentId: auth.studentId, videoId: id });
      if (!canAccess) {
        res.status(403).json({ error: "Sem permissão" });
        return;
      }
    }

    res.status(200).json({ video });
  }),
);

videoRouter.get(
  "/:id/stream",
  authenticate,
  asyncHandler(async (req, res) => {
    const storageDir = getVideoStorageDir();
    if (!storageDir) {
      res.status(500).json({ error: "VIDEO_STORAGE_DIR não configurado" });
      return;
    }

    const auth = (req as unknown as { auth: { role: "ADMIN" | "STUDENT"; studentId?: string } }).auth;
    const id = String(req.params.id);

    const video = await prisma.video.findUnique({
      where: { id },
      select: {
        id: true,
        mimeType: true,
        storagePath: true,
        isPublished: true,
      },
    });

    if (!video || !video.storagePath) {
      res.status(404).json({ error: "Vídeo não encontrado" });
      return;
    }

    if (auth.role === "STUDENT") {
      if (!auth.studentId) {
        res.status(403).json({ error: "Sem permissão" });
        return;
      }

      if (!video.isPublished) {
        res.status(403).json({ error: "Sem permissão" });
        return;
      }

      const canAccess = await studentCanAccessVideo({ studentId: auth.studentId, videoId: id });
      if (!canAccess) {
        res.status(403).json({ error: "Sem permissão" });
        return;
      }
    }

    await ensureVideoStorageDir(storageDir);
    const absPath = resolveVideoPath({ storageDir, storagePath: video.storagePath });
    if (!absPath) {
      res.status(404).json({ error: "Vídeo não encontrado" });
      return;
    }

    let stat: fs.Stats;
    try {
      stat = await fs.promises.stat(absPath);
    } catch {
      res.status(404).json({ error: "Vídeo não encontrado" });
      return;
    }

    const size = stat.size;
    const range = parseSingleByteRangeHeader({ rangeHeader: req.header("range"), size });
    const contentType = video.mimeType ?? "application/octet-stream";

    if (range.kind === "invalid") {
      res.status(416);
      res.setHeader("Content-Range", `bytes */${size}`);
      res.end();
      return;
    }

    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Content-Type", contentType);
    res.setHeader("Content-Disposition", `inline; filename="${path.basename(video.storagePath)}"`);

    if (range.kind === "none") {
      res.setHeader("Content-Length", String(size));
      fs.createReadStream(absPath).pipe(res);
      return;
    }

    res.status(206);
    res.setHeader("Content-Range", `bytes ${range.start}-${range.end}/${size}`);
    res.setHeader("Content-Length", String(range.end - range.start + 1));
    fs.createReadStream(absPath, { start: range.start, end: range.end }).pipe(res);
  }),
);

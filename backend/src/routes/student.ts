import express from "express";

import { StudentPlanStatus } from "@prisma/client";

import { asyncHandler } from "../lib/async-handler";
import { hashPassword, verifyPassword } from "../lib/password";
import { getStudentFinancialStatus, getTempoComigo } from "../lib/student-metrics";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/rbac";
import { prisma } from "../prisma";

export const studentRouter = express.Router();

studentRouter.get(
  "/me",
  authenticate,
  requireRole("STUDENT"),
  asyncHandler(async (req, res) => {
    const auth = (req as unknown as { auth: { studentId: string } }).auth;
    const student = await prisma.student.findUnique({
      where: { id: auth.studentId },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        monthlyFeeCents: true,
        nextDueAt: true,
        startAt: true,
        mustChangePassword: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!student) {
      res.status(404).json({ error: "Aluno não encontrado" });
      return;
    }

    const now = new Date();
    const { tempoComigoDias, tempoComigoMeses } = getTempoComigo(student.startAt, now);
    const statusFinanceiro = getStudentFinancialStatus(student.nextDueAt, now);

    res.status(200).json({ student: { ...student, tempoComigoDias, tempoComigoMeses, statusFinanceiro } });
  }),
);

studentRouter.post(
  "/me/change-password",
  authenticate,
  requireRole("STUDENT"),
  asyncHandler(async (req, res) => {
    const auth = (req as unknown as { auth: { studentId: string; sessionId: string } })
      .auth;
    const currentPassword = String(req.body?.currentPassword ?? "");
    const newPassword = String(req.body?.newPassword ?? "");

    if (!currentPassword || !newPassword) {
      res
        .status(400)
        .json({ error: "currentPassword e newPassword são obrigatórios" });
      return;
    }

    if (newPassword.length < 6) {
      res.status(400).json({ error: "newPassword deve ter ao menos 6 chars" });
      return;
    }

    const student = await prisma.student.findUnique({
      where: { id: auth.studentId },
      select: { id: true, passwordHash: true },
    });

    if (!student) {
      res.status(404).json({ error: "Aluno não encontrado" });
      return;
    }

    const ok = await verifyPassword(currentPassword, student.passwordHash);
    if (!ok) {
      res.status(401).json({ error: "Senha atual inválida" });
      return;
    }

    const passwordHash = await hashPassword(newPassword);
    await prisma.student.update({
      where: { id: student.id },
      data: { passwordHash, mustChangePassword: false },
    });

    await prisma.session.updateMany({
      where: {
        studentId: student.id,
        revokedAt: null,
        id: { not: auth.sessionId },
      },
      data: { revokedAt: new Date() },
    });

    res.status(200).json({ ok: true });
  }),
);

studentRouter.get(
  "/me/active-plan",
  authenticate,
  requireRole("STUDENT"),
  asyncHandler(async (req, res) => {
    const auth = (req as unknown as { auth: { studentId: string } }).auth;

    const activePlan = await prisma.studentPlan.findFirst({
      where: { studentId: auth.studentId, status: StudentPlanStatus.ACTIVE, plan: { isActive: true } },
      orderBy: { startAt: "desc" },
      select: {
        id: true,
        status: true,
        startAt: true,
        endAt: true,
        plan: {
          select: {
            id: true,
            name: true,
            description: true,
            priceCents: true,
            currency: true,
            billingInterval: true,
            isActive: true,
            items: {
              where: { video: { isPublished: true } },
              orderBy: { position: "asc" },
              select: {
                id: true,
                position: true,
                createdAt: true,
                video: {
                  select: {
                    id: true,
                    title: true,
                    description: true,
                    durationSeconds: true,
                    isPublished: true,
                    sourceUrl: true,
                    createdAt: true,
                    updatedAt: true,
                  },
                },
              },
            },
            createdAt: true,
            updatedAt: true,
          },
        },
        createdAt: true,
        updatedAt: true,
      },
    });

    res.status(200).json({ activePlan: activePlan ?? null });
  }),
);

studentRouter.get(
  "/me/active-plan/progress",
  authenticate,
  requireRole("STUDENT"),
  asyncHandler(async (req, res) => {
    const auth = (req as unknown as { auth: { studentId: string } }).auth;

    const activePlan = await prisma.studentPlan.findFirst({
      where: { studentId: auth.studentId, status: StudentPlanStatus.ACTIVE, plan: { isActive: true } },
      orderBy: { startAt: "desc" },
      select: {
        plan: {
          select: {
            items: {
              where: { video: { isPublished: true } },
              select: { videoId: true },
            },
          },
        },
      },
    });

    const videoIds = activePlan?.plan.items.map((it) => it.videoId) ?? [];

    if (videoIds.length === 0) {
      res.status(200).json({ progressByVideoId: {} });
      return;
    }

    const logs = await prisma.consumptionLog.findMany({
      where: { studentId: auth.studentId, videoId: { in: videoIds } },
      select: { videoId: true, progressSeconds: true, endedAt: true },
    });

    const progressByVideoId: Record<string, { progressSeconds: number; completed: boolean }> = {};
    for (const log of logs) {
      const current = progressByVideoId[log.videoId];
      const nextProgressSeconds = Math.max(current?.progressSeconds ?? 0, log.progressSeconds);
      const nextCompleted = Boolean(current?.completed) || Boolean(log.endedAt);
      progressByVideoId[log.videoId] = { progressSeconds: nextProgressSeconds, completed: nextCompleted };
    }

    res.status(200).json({ progressByVideoId });
  }),
);

function parseOptionalInt(value: unknown) {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }
  const n = Number(value);
  if (!Number.isFinite(n)) {
    return { error: "Valor deve ser um número" } as const;
  }
  const rounded = Math.floor(n);
  if (!Number.isInteger(rounded) || rounded < 0) {
    return { error: "Valor deve ser um inteiro >= 0" } as const;
  }
  return rounded;
}

function parseTruthyBoolean(value: unknown) {
  if (value === undefined || value === null) return false;
  if (value === true) return true;
  return ["1", "true", "yes", "on"].includes(String(value).toLowerCase());
}

studentRouter.post(
  "/me/active-plan/videos/:videoId/progress",
  authenticate,
  requireRole("STUDENT"),
  asyncHandler(async (req, res) => {
    const auth = (req as unknown as { auth: { studentId: string } }).auth;
    const videoId = String(req.params.videoId);

    const progressSecondsParsed = parseOptionalInt(req.body?.progressSeconds);
    if (progressSecondsParsed && typeof progressSecondsParsed === "object" && "error" in progressSecondsParsed) {
      res.status(400).json({ error: `progressSeconds: ${progressSecondsParsed.error}` });
      return;
    }

    const completed = parseTruthyBoolean(req.body?.completed ?? req.body?.watched);

    const [video, activePlan] = await prisma.$transaction([
      prisma.video.findUnique({
        where: { id: videoId },
        select: { id: true, isPublished: true, durationSeconds: true },
      }),
      prisma.studentPlan.findFirst({
        where: {
          studentId: auth.studentId,
          status: StudentPlanStatus.ACTIVE,
          plan: {
            isActive: true,
            items: {
              some: { videoId, video: { isPublished: true } },
            },
          },
        },
        select: { id: true },
      }),
    ]);

    if (!video || !video.isPublished) {
      res.status(404).json({ error: "Vídeo não encontrado" });
      return;
    }

    if (!activePlan) {
      res.status(400).json({ error: "Vídeo não pertence ao plano ativo" });
      return;
    }

    const now = new Date();

    const existing = await prisma.consumptionLog.findFirst({
      where: { studentId: auth.studentId, videoId, endedAt: null },
      orderBy: { startedAt: "desc" },
      select: { id: true, progressSeconds: true },
    });

    const duration = video.durationSeconds ?? null;

    let nextProgressSeconds =
      progressSecondsParsed !== undefined
        ? progressSecondsParsed
        : existing
          ? existing.progressSeconds
          : 0;

    if (duration !== null) {
      nextProgressSeconds = Math.min(nextProgressSeconds, duration);
    }

    if (existing && progressSecondsParsed !== undefined) {
      nextProgressSeconds = Math.max(existing.progressSeconds, nextProgressSeconds);
    }

    const shouldComplete = completed || (duration !== null && nextProgressSeconds >= duration);

    const log = existing
      ? await prisma.consumptionLog.update({
          where: { id: existing.id },
          data: {
            progressSeconds: nextProgressSeconds,
            endedAt: shouldComplete ? now : undefined,
          },
          select: {
            id: true,
            studentId: true,
            videoId: true,
            startedAt: true,
            endedAt: true,
            progressSeconds: true,
            createdAt: true,
          },
        })
      : await prisma.consumptionLog.create({
          data: {
            studentId: auth.studentId,
            videoId,
            startedAt: now,
            endedAt: shouldComplete ? now : null,
            progressSeconds: nextProgressSeconds,
          },
          select: {
            id: true,
            studentId: true,
            videoId: true,
            startedAt: true,
            endedAt: true,
            progressSeconds: true,
            createdAt: true,
          },
        });

    res.status(200).json({ log });
  }),
);

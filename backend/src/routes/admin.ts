import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

import express from "express";
import multer from "multer";

import {
  BillingInterval,
  FinancialTransactionStatus,
  FinancialTransactionType,
  Prisma,
  StudentPlanStatus,
} from "@prisma/client";

import { asyncHandler } from "../lib/async-handler";
import { ensureVideoStorageDir, getVideoStorageDir, resolveVideoPath } from "../lib/video-storage";
import { hashPassword } from "../lib/password";
import { getStudentFinancialStatus, getTempoComigo, startOfDay } from "../lib/student-metrics";
import { authenticate } from "../middleware/auth";
import { requireRole } from "../middleware/rbac";
import { prisma } from "../prisma";

export const adminRouter = express.Router();

function generateInitialPassword() {
  return crypto.randomBytes(9).toString("base64url");
}

function getVideoMaxBytes() {
  const mbRaw = process.env.VIDEO_MAX_FILE_SIZE_MB ?? "500";
  const mb = Number(mbRaw);
  if (!Number.isFinite(mb) || mb <= 0) return 500 * 1024 * 1024;
  return Math.floor(mb * 1024 * 1024);
}

const allowedVideoMimeTypes = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-matroska",
  "video/avi",
  "video/x-msvideo",
]);

function guessVideoExtension(file: Express.Multer.File) {
  const fromName = path.extname(file.originalname).toLowerCase();
  if (fromName) return fromName;
  const mime = file.mimetype.toLowerCase();
  if (mime === "video/mp4") return ".mp4";
  if (mime === "video/webm") return ".webm";
  if (mime === "video/quicktime") return ".mov";
  if (mime === "video/x-matroska") return ".mkv";
  if (mime === "video/avi") return ".avi";
  if (mime === "video/x-msvideo") return ".avi";
  return "";
}

type VideoUploadRequest = express.Request & {
  videoUploadId?: string;
  videoStorageDir?: string;
  file?: Express.Multer.File;
};

const videoUpload = multer({
  storage: multer.diskStorage({
    destination: (req, _file, cb) => {
      const dir = (req as VideoUploadRequest).videoStorageDir;
      if (!dir) {
        cb(new Error("VIDEO_STORAGE_DIR não configurado"), "");
        return;
      }
      cb(null, dir);
    },
    filename: (req, file, cb) => {
      const id = (req as VideoUploadRequest).videoUploadId;
      if (!id) {
        cb(new Error("Upload sem ID"), "");
        return;
      }
      cb(null, `${id}${guessVideoExtension(file)}`);
    },
  }),
  limits: { fileSize: getVideoMaxBytes() },
  fileFilter: (_req, file, cb) => {
    const mime = file.mimetype.toLowerCase();
    if (!allowedVideoMimeTypes.has(mime)) {
      cb(new Error("Tipo de arquivo não suportado"));
      return;
    }
    cb(null, true);
  },
});

function uploadSingleVideo(req: express.Request, res: express.Response, next: express.NextFunction) {
  videoUpload.single("video")(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }

    if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
      res.status(413).json({ error: "Arquivo muito grande" });
      return;
    }
    res.status(400).json({ error: String(err) });
  });
}

function parseOptionalInt(value: unknown) {
  if (value === undefined || value === null || value === "") {
    return null;
  }
  const n = Number(value);
  if (!Number.isInteger(n)) {
    return { error: "Valor deve ser um inteiro" } as const;
  }
  return n;
}

function parseOptionalDate(value: unknown) {
  if (value === undefined || value === null || value === "") {
    return null;
  }
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) {
    return { error: "Data inválida" } as const;
  }
  return d;
}

function isUniqueEmailError(err: unknown) {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== "P2002") {
    return false;
  }

  const target = (err.meta as { target?: unknown } | undefined)?.target;
  if (Array.isArray(target)) {
    return target.includes("email");
  }
  if (typeof target === "string") {
    return target.includes("email");
  }

  return false;
}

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

function parseOptionalString(value: unknown) {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const s = String(value).trim();
  return s === "" ? null : s;
}

function parseOptionalBoolean(value: unknown) {
  if (value === undefined) return undefined;
  return ["1", "true", "yes", "on"].includes(String(value).toLowerCase());
}

function addMonths(date: Date, months: number) {
  const d = new Date(date);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, lastDay));
  return d;
}

function startOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function monthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function dateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

function endOfDay(date: Date) {
  const d = startOfDay(date);
  d.setDate(d.getDate() + 1);
  return d;
}

function parseBillingInterval(value: unknown) {
  if (value === undefined || value === null || value === "") return undefined;
  const raw = String(value).toUpperCase();
  if (raw === BillingInterval.MONTHLY) return BillingInterval.MONTHLY;
  if (raw === BillingInterval.YEARLY) return BillingInterval.YEARLY;
  return { error: "Valor deve ser MONTHLY ou YEARLY" } as const;
}

async function safeUnlink(pathname: string) {
  try {
    await fs.unlink(pathname);
  } catch {
    return;
  }
}

adminRouter.post(
  "/students",
  authenticate,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const name = String(req.body?.name ?? "").trim();
    const email = String(req.body?.email ?? "").trim().toLowerCase();
    const phone = req.body?.phone ? String(req.body.phone).trim() : null;

    const providedInitialPassword = req.body?.initialPassword
      ? String(req.body.initialPassword)
      : null;

    const initialPassword = providedInitialPassword ?? generateInitialPassword();

    const monthlyFeeParsed = parseOptionalInt(req.body?.monthlyFeeCents);
    if (monthlyFeeParsed && typeof monthlyFeeParsed === "object" && "error" in monthlyFeeParsed) {
      res.status(400).json({ error: `monthlyFeeCents: ${monthlyFeeParsed.error}` });
      return;
    }

    const nextDueAtParsed = parseOptionalDate(req.body?.nextDueAt);
    if (nextDueAtParsed && typeof nextDueAtParsed === "object" && "error" in nextDueAtParsed) {
      res.status(400).json({ error: `nextDueAt: ${nextDueAtParsed.error}` });
      return;
    }

    const startAtRaw = req.body?.startAt ?? req.body?.startedAt;
    const startAtParsed = parseOptionalDate(startAtRaw);
    if (startAtParsed && typeof startAtParsed === "object" && "error" in startAtParsed) {
      res.status(400).json({ error: `startAt: ${startAtParsed.error}` });
      return;
    }

    const nextDueAt = nextDueAtParsed instanceof Date ? nextDueAtParsed : null;
    const startAt = startAtParsed instanceof Date ? startAtParsed : undefined;

    if (monthlyFeeParsed !== null && monthlyFeeParsed < 0) {
      res.status(400).json({ error: "monthlyFeeCents deve ser >= 0" });
      return;
    }

    if (!name || !email) {
      res.status(400).json({ error: "name e email são obrigatórios" });
      return;
    }

    if (initialPassword.length < 6) {
      res.status(400).json({ error: "initialPassword deve ter ao menos 6 chars" });
      return;
    }

    const passwordHash = await hashPassword(initialPassword);

    try {
      const student = await prisma.student.create({
        data: {
          name,
          email,
          phone,
          monthlyFeeCents: monthlyFeeParsed,
          nextDueAt,
          startAt,
          passwordHash,
          mustChangePassword: true,
          isActive: true,
        },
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

      const now = new Date();
      const { tempoComigoDias, tempoComigoMeses } = getTempoComigo(student.startAt, now);
      const statusFinanceiro = getStudentFinancialStatus(student.nextDueAt, now);

      res.status(201).json({
        student: { ...student, tempoComigoDias, tempoComigoMeses, statusFinanceiro },
        initialPassword,
      });
    } catch (err) {
      if (isUniqueEmailError(err)) {
        res.status(409).json({ error: "Email já está em uso" });
        return;
      }
      throw err;
    }
  }),
);

adminRouter.get(
  "/students",
  authenticate,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const includeInactive = ["1", "true", "yes"].includes(String(req.query?.includeInactive ?? ""));

    const students = await prisma.student.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: { name: "asc" },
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

    const now = new Date();
    const studentsWithComputed = students.map((s) => {
      const { tempoComigoDias, tempoComigoMeses } = getTempoComigo(s.startAt, now);
      const statusFinanceiro = getStudentFinancialStatus(s.nextDueAt, now);
      return { ...s, tempoComigoDias, tempoComigoMeses, statusFinanceiro };
    });

    res.status(200).json({ students: studentsWithComputed });
  }),
);

adminRouter.get(
  "/students/:id",
  authenticate,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const student = await prisma.student.findUnique({
      where: { id },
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

adminRouter.get(
  "/students/:studentId/consumption-logs",
  authenticate,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const studentId = String(req.params.studentId);
    const page = parsePositiveInt(req.query.page, 1, { min: 1 });
    const pageSize = parsePositiveInt(req.query.pageSize, 20, { min: 1, max: 100 });
    const planId = req.query.planId !== undefined ? String(req.query.planId) : null;

    const student = await prisma.student.findUnique({ where: { id: studentId }, select: { id: true } });
    if (!student) {
      res.status(404).json({ error: "Aluno não encontrado" });
      return;
    }

    const where: Prisma.ConsumptionLogWhereInput = {
      studentId,
      ...(planId ? { video: { planItems: { some: { planId } } } } : {}),
    };

    const [total, logs] = await prisma.$transaction([
      prisma.consumptionLog.count({ where }),
      prisma.consumptionLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          videoId: true,
          startedAt: true,
          endedAt: true,
          progressSeconds: true,
          createdAt: true,
          video: { select: { id: true, title: true, durationSeconds: true } },
        },
      }),
    ]);

    res.status(200).json({ page, pageSize, total, logs });
  }),
);

adminRouter.get(
  "/metrics/consumption",
  authenticate,
  requireRole("ADMIN"),
  asyncHandler(adminMetricsConsumptionHandler),
);

adminRouter.get(
  "/financial/projection",
  authenticate,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const months = parsePositiveInt(req.query.months, 6, { min: 1, max: 24 });
    const now = new Date();
    const today = startOfDay(now);
    const rangeStart = startOfMonth(now);
    const rangeEnd = addMonths(rangeStart, months);

    const [students, transactions] = await prisma.$transaction([
      prisma.student.findMany({
        where: {
          isActive: true,
          monthlyFeeCents: { not: null },
          nextDueAt: { not: null },
        },
        orderBy: { name: "asc" },
        select: {
          id: true,
          name: true,
          email: true,
          monthlyFeeCents: true,
          nextDueAt: true,
        },
      }),
      prisma.financialTransaction.findMany({
        where: {
          type: FinancialTransactionType.CHARGE,
          dueAt: { gte: rangeStart, lt: rangeEnd },
        },
        orderBy: { dueAt: "asc" },
        select: {
          id: true,
          studentId: true,
          status: true,
          amountCents: true,
          currency: true,
          dueAt: true,
          paidAt: true,
        },
      }),
    ]);

    const transactionByStudentAndDueAt = new Map(
      transactions
        .filter((t) => t.dueAt)
        .map((t) => [`${t.studentId}:${dateKey(t.dueAt as Date)}`, t] as const),
    );
    const projectedTransactionIds = new Set<string>();

    const monthsMap = new Map<
      string,
      {
        month: string;
        expectedCents: number;
        receivedCents: number;
        openCents: number;
        overdueCents: number;
        items: {
          studentId: string;
          studentName: string;
          studentEmail: string;
          dueAt: string;
          amountCents: number;
          currency: string;
          status: "PAID" | "OPEN" | "OVERDUE" | "CANCELED" | "FAILED";
          transactionId: string | null;
          paidAt: string | null;
        }[];
      }
    >();

    for (let i = 0; i < months; i++) {
      const date = addMonths(rangeStart, i);
      monthsMap.set(monthKey(date), {
        month: monthKey(date),
        expectedCents: 0,
        receivedCents: 0,
        openCents: 0,
        overdueCents: 0,
        items: [],
      });
    }

    for (const student of students) {
      if (student.monthlyFeeCents === null || student.nextDueAt === null) continue;

      let dueAt = new Date(student.nextDueAt);
      while (dueAt < rangeStart) {
        dueAt = addMonths(dueAt, 1);
      }

      while (dueAt < rangeEnd) {
        const key = monthKey(dueAt);
        const bucket = monthsMap.get(key);
        if (bucket) {
          const transaction = transactionByStudentAndDueAt.get(`${student.id}:${dateKey(dueAt)}`);
          if (transaction) projectedTransactionIds.add(transaction.id);
          const amountCents = transaction?.amountCents ?? student.monthlyFeeCents;
          const rawStatus = transaction?.status ?? FinancialTransactionStatus.PENDING;
          const status =
            rawStatus === FinancialTransactionStatus.PAID
              ? "PAID"
              : rawStatus === FinancialTransactionStatus.CANCELED
                ? "CANCELED"
                : rawStatus === FinancialTransactionStatus.FAILED
                  ? "FAILED"
                  : startOfDay(dueAt) < today
                    ? "OVERDUE"
                    : "OPEN";

          bucket.expectedCents += status === "CANCELED" ? 0 : amountCents;
          if (status === "PAID") bucket.receivedCents += amountCents;
          if (status === "OVERDUE") bucket.overdueCents += amountCents;
          if (status === "OPEN") bucket.openCents += amountCents;

          bucket.items.push({
            studentId: student.id,
            studentName: student.name,
            studentEmail: student.email,
            dueAt: dueAt.toISOString(),
            amountCents,
            currency: transaction?.currency ?? "BRL",
            status,
            transactionId: transaction?.id ?? null,
            paidAt: transaction?.paidAt ? transaction.paidAt.toISOString() : null,
          });
        }

        dueAt = addMonths(dueAt, 1);
      }
    }

    for (const transaction of transactions) {
      if (!transaction.dueAt || projectedTransactionIds.has(transaction.id)) continue;

      const key = monthKey(transaction.dueAt);
      const bucket = monthsMap.get(key);
      if (!bucket) continue;

      const student = students.find((s) => s.id === transaction.studentId);
      const status =
        transaction.status === FinancialTransactionStatus.PAID
          ? "PAID"
          : transaction.status === FinancialTransactionStatus.CANCELED
            ? "CANCELED"
            : transaction.status === FinancialTransactionStatus.FAILED
              ? "FAILED"
              : startOfDay(transaction.dueAt) < today
                ? "OVERDUE"
                : "OPEN";

      bucket.expectedCents += status === "CANCELED" ? 0 : transaction.amountCents;
      if (status === "PAID") bucket.receivedCents += transaction.amountCents;
      if (status === "OVERDUE") bucket.overdueCents += transaction.amountCents;
      if (status === "OPEN") bucket.openCents += transaction.amountCents;

      bucket.items.push({
        studentId: transaction.studentId,
        studentName: student?.name ?? "Aluno",
        studentEmail: student?.email ?? "",
        dueAt: transaction.dueAt.toISOString(),
        amountCents: transaction.amountCents,
        currency: transaction.currency,
        status,
        transactionId: transaction.id,
        paidAt: transaction.paidAt ? transaction.paidAt.toISOString() : null,
      });
    }

    const monthsList = Array.from(monthsMap.values()).map((bucket) => ({
      ...bucket,
      items: bucket.items.sort((a, b) => a.dueAt.localeCompare(b.dueAt) || a.studentName.localeCompare(b.studentName)),
    }));

    const totals = monthsList.reduce(
      (acc, bucket) => ({
        expectedCents: acc.expectedCents + bucket.expectedCents,
        receivedCents: acc.receivedCents + bucket.receivedCents,
        openCents: acc.openCents + bucket.openCents,
        overdueCents: acc.overdueCents + bucket.overdueCents,
      }),
      { expectedCents: 0, receivedCents: 0, openCents: 0, overdueCents: 0 },
    );

    res.status(200).json({
      rangeStart: rangeStart.toISOString(),
      rangeEnd: rangeEnd.toISOString(),
      months: monthsList,
      totals,
    });
  }),
);

export async function adminMetricsConsumptionHandler(
  _req: express.Request,
  res: express.Response,
  _next: express.NextFunction,
) {
  void _next;
  const now = new Date();
  const todayStart = startOfDay(now);
  const tomorrowStart = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);

  const [studentsToday, studentsTotal, totalConsumptionsToday, totalConsumptions] = await prisma.$transaction([
    prisma.consumptionLog.groupBy({
      by: ["studentId"],
      where: { createdAt: { gte: todayStart, lt: tomorrowStart } },
      orderBy: { studentId: "asc" },
      _count: { _all: true },
    }),
    prisma.consumptionLog.groupBy({
      by: ["studentId"],
      orderBy: { studentId: "asc" },
      _count: { _all: true },
    }),
    prisma.consumptionLog.count({
      where: { createdAt: { gte: todayStart, lt: tomorrowStart } },
    }),
    prisma.consumptionLog.count(),
  ]);

  const distinctStudentsWatchedToday = studentsToday.length;
  const distinctStudentsWatchedTotal = studentsTotal.length;

  res.status(200).json({
    distinctStudentsWatchedToday,
    distinctStudentsWatchedTotal,
    totalConsumptionsToday,
    totalConsumptions,
  });
}

adminRouter.patch(
  "/students/:id",
  authenticate,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const name = req.body?.name !== undefined ? String(req.body?.name ?? "").trim() : undefined;
    const email =
      req.body?.email !== undefined ? String(req.body?.email ?? "").trim().toLowerCase() : undefined;
    const phone = req.body?.phone !== undefined ? (req.body?.phone ? String(req.body.phone).trim() : null) : undefined;

    const monthlyFeeParsed =
      req.body?.monthlyFeeCents !== undefined ? parseOptionalInt(req.body?.monthlyFeeCents) : undefined;
    if (
      monthlyFeeParsed !== undefined &&
      monthlyFeeParsed &&
      typeof monthlyFeeParsed === "object" &&
      "error" in monthlyFeeParsed
    ) {
      res.status(400).json({ error: `monthlyFeeCents: ${monthlyFeeParsed.error}` });
      return;
    }

    const nextDueAtParsed =
      req.body?.nextDueAt !== undefined ? parseOptionalDate(req.body?.nextDueAt) : undefined;
    if (
      nextDueAtParsed !== undefined &&
      nextDueAtParsed &&
      typeof nextDueAtParsed === "object" &&
      "error" in nextDueAtParsed
    ) {
      res.status(400).json({ error: `nextDueAt: ${nextDueAtParsed.error}` });
      return;
    }

    if (monthlyFeeParsed !== undefined && monthlyFeeParsed !== null && monthlyFeeParsed < 0) {
      res.status(400).json({ error: "monthlyFeeCents deve ser >= 0" });
      return;
    }

    const startAtProvided =
      req.body?.startAt !== undefined || req.body?.startedAt !== undefined
        ? (req.body?.startAt ?? req.body?.startedAt)
        : undefined;

    const startAtParsed = startAtProvided !== undefined ? parseOptionalDate(startAtProvided) : undefined;
    if (
      startAtParsed !== undefined &&
      startAtParsed &&
      typeof startAtParsed === "object" &&
      "error" in startAtParsed
    ) {
      res.status(400).json({ error: `startAt: ${startAtParsed.error}` });
      return;
    }

    if (name !== undefined && !name) {
      res.status(400).json({ error: "name não pode ser vazio" });
      return;
    }
    if (email !== undefined && !email) {
      res.status(400).json({ error: "email não pode ser vazio" });
      return;
    }

    const data: {
      name?: string;
      email?: string;
      phone?: string | null;
      monthlyFeeCents?: number | null;
      nextDueAt?: Date | null;
      startAt?: Date;
    } = {};

    if (name !== undefined) data.name = name;
    if (email !== undefined) data.email = email;
    if (phone !== undefined) data.phone = phone;
    if (monthlyFeeParsed !== undefined && typeof monthlyFeeParsed !== "object") {
      data.monthlyFeeCents = monthlyFeeParsed;
    }
    if (nextDueAtParsed !== undefined) {
      data.nextDueAt = nextDueAtParsed instanceof Date ? nextDueAtParsed : null;
    }
    if (startAtParsed !== undefined) {
      if (!(startAtParsed instanceof Date)) {
        res.status(400).json({ error: "startAt não pode ser vazio" });
        return;
      }
      data.startAt = startAtParsed;
    }

    if (Object.keys(data).length === 0) {
      res.status(400).json({ error: "Nenhum campo para atualizar" });
      return;
    }

    try {
      const student = await prisma.student.update({
        where: { id },
        data,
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

      const now = new Date();
      const { tempoComigoDias, tempoComigoMeses } = getTempoComigo(student.startAt, now);
      const statusFinanceiro = getStudentFinancialStatus(student.nextDueAt, now);

      res.status(200).json({ student: { ...student, tempoComigoDias, tempoComigoMeses, statusFinanceiro } });
    } catch (err) {
      if (isUniqueEmailError(err)) {
        res.status(409).json({ error: "Email já está em uso" });
        return;
      }
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") {
        res.status(404).json({ error: "Aluno não encontrado" });
        return;
      }
      throw err;
    }
  }),
);

adminRouter.patch(
  "/students/:id/inactivate",
  authenticate,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);

    try {
      const student = await prisma.student.update({
        where: { id },
        data: { isActive: false },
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

      await prisma.session.updateMany({
        where: { studentId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });

      const now = new Date();
      const { tempoComigoDias, tempoComigoMeses } = getTempoComigo(student.startAt, now);
      const statusFinanceiro = getStudentFinancialStatus(student.nextDueAt, now);

      res.status(200).json({ student: { ...student, tempoComigoDias, tempoComigoMeses, statusFinanceiro } });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") {
        res.status(404).json({ error: "Aluno não encontrado" });
        return;
      }
      throw err;
    }
  }),
);

adminRouter.post(
  "/students/:id/payments",
  authenticate,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);

    const student = await prisma.student.findUnique({
      where: { id },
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
      res.status(404).json({ error: "Aluno nao encontrado" });
      return;
    }
    if (!student.isActive) {
      res.status(400).json({ error: "Aluno inativo" });
      return;
    }
    if (student.monthlyFeeCents === null || student.monthlyFeeCents <= 0) {
      res.status(400).json({ error: "Aluno sem mensalidade configurada" });
      return;
    }
    if (!student.nextDueAt) {
      res.status(400).json({ error: "Aluno sem proximo vencimento configurado" });
      return;
    }

    const dueAtParsed = req.body?.dueAt !== undefined ? parseOptionalDate(req.body?.dueAt) : student.nextDueAt;
    if (dueAtParsed && typeof dueAtParsed === "object" && "error" in dueAtParsed) {
      res.status(400).json({ error: `dueAt: ${dueAtParsed.error}` });
      return;
    }
    if (!(dueAtParsed instanceof Date)) {
      res.status(400).json({ error: "dueAt e obrigatorio" });
      return;
    }

    const amountParsed =
      req.body?.amountCents !== undefined ? parseOptionalInt(req.body?.amountCents) : student.monthlyFeeCents;
    if (amountParsed && typeof amountParsed === "object" && "error" in amountParsed) {
      res.status(400).json({ error: `amountCents: ${amountParsed.error}` });
      return;
    }
    if (amountParsed === null || amountParsed <= 0) {
      res.status(400).json({ error: "amountCents deve ser maior que zero" });
      return;
    }

    const paidAtParsed = req.body?.paidAt !== undefined ? parseOptionalDate(req.body?.paidAt) : new Date();
    if (paidAtParsed && typeof paidAtParsed === "object" && "error" in paidAtParsed) {
      res.status(400).json({ error: `paidAt: ${paidAtParsed.error}` });
      return;
    }
    const paidAt = paidAtParsed instanceof Date ? paidAtParsed : new Date();

    const dueStart = startOfDay(dueAtParsed);
    const dueEnd = endOfDay(dueAtParsed);

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.financialTransaction.findFirst({
        where: {
          studentId: id,
          type: FinancialTransactionType.CHARGE,
          dueAt: { gte: dueStart, lt: dueEnd },
        },
        select: { id: true },
      });

      const transaction = existing
        ? await tx.financialTransaction.update({
            where: { id: existing.id },
            data: {
              status: FinancialTransactionStatus.PAID,
              amountCents: amountParsed,
              currency: "BRL",
              dueAt: dueAtParsed,
              paidAt,
            },
          })
        : await tx.financialTransaction.create({
            data: {
              studentId: id,
              type: FinancialTransactionType.CHARGE,
              status: FinancialTransactionStatus.PAID,
              amountCents: amountParsed,
              currency: "BRL",
              dueAt: dueAtParsed,
              paidAt,
            },
          });

      const studentSelect = {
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
      } as const;

      const shouldAdvanceDueAt = dateKey(student.nextDueAt as Date) === dateKey(dueAtParsed);
      const updatedStudent = shouldAdvanceDueAt
        ? await tx.student.update({
            where: { id },
            data: { nextDueAt: addMonths(student.nextDueAt as Date, 1) },
            select: studentSelect,
          })
        : await tx.student.findUniqueOrThrow({
            where: { id },
            select: studentSelect,
          });

      return { transaction, student: updatedStudent };
    });

    const now = new Date();
    const { tempoComigoDias, tempoComigoMeses } = getTempoComigo(result.student.startAt, now);
    const statusFinanceiro = getStudentFinancialStatus(result.student.nextDueAt, now);

    res.status(201).json({
      transaction: result.transaction,
      student: { ...result.student, tempoComigoDias, tempoComigoMeses, statusFinanceiro },
    });
  }),
);

adminRouter.get(
  "/videos",
  authenticate,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const page = parsePositiveInt(req.query.page, 1, { min: 1 });
    const pageSize = parsePositiveInt(req.query.pageSize, 20, { min: 1, max: 100 });
    const q = parseSearchQuery(req.query.q);
    const isPublished =
      req.query.isPublished !== undefined ? ["1", "true", "yes"].includes(String(req.query.isPublished).toLowerCase()) : null;

    const where: Prisma.VideoWhereInput = {
      ...(q ? { title: { contains: q } } : {}),
      ...(isPublished === null ? {} : { isPublished }),
    };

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
          sourceUrl: true,
          storagePath: true,
          originalFilename: true,
          mimeType: true,
          sizeBytes: true,
          uploadedByUserId: true,
          durationSeconds: true,
          isPublished: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
    ]);

    res.status(200).json({ page, pageSize, total, videos });
  }),
);

adminRouter.get(
  "/videos/:id",
  authenticate,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);

    const video = await prisma.video.findUnique({
      where: { id },
      select: {
        id: true,
        title: true,
        description: true,
        sourceUrl: true,
        storagePath: true,
        originalFilename: true,
        mimeType: true,
        sizeBytes: true,
        uploadedByUserId: true,
        durationSeconds: true,
        isPublished: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!video) {
      res.status(404).json({ error: "Vídeo não encontrado" });
      return;
    }

    res.status(200).json({ video });
  }),
);

adminRouter.patch(
  "/videos/:id",
  authenticate,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);

    const title = req.body?.title !== undefined ? String(req.body.title).trim() : undefined;
    const description = parseOptionalString(req.body?.description);
    const durationSecondsRaw = req.body?.durationSeconds !== undefined ? parseOptionalInt(req.body?.durationSeconds) : undefined;
    const isPublished = parseOptionalBoolean(req.body?.isPublished);

    if (title !== undefined && !title) {
      res.status(400).json({ error: "title não pode ser vazio" });
      return;
    }

    if (durationSecondsRaw && typeof durationSecondsRaw === "object" && "error" in durationSecondsRaw) {
      res.status(400).json({ error: `durationSeconds: ${durationSecondsRaw.error}` });
      return;
    }

    if (durationSecondsRaw !== undefined && durationSecondsRaw !== null && durationSecondsRaw < 0) {
      res.status(400).json({ error: "durationSeconds inválido" });
      return;
    }

    const data: {
      title?: string;
      description?: string | null;
      durationSeconds?: number | null;
      isPublished?: boolean;
    } = {};

    if (title !== undefined) data.title = title;
    if (description !== undefined) data.description = description;
    if (durationSecondsRaw !== undefined) data.durationSeconds = durationSecondsRaw;
    if (isPublished !== undefined) data.isPublished = isPublished;

    if (Object.keys(data).length === 0) {
      res.status(400).json({ error: "Nenhum campo para atualizar" });
      return;
    }

    try {
      const video = await prisma.video.update({
        where: { id },
        data,
        select: {
          id: true,
          title: true,
          description: true,
          sourceUrl: true,
          durationSeconds: true,
          isPublished: true,
          mimeType: true,
          sizeBytes: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      res.status(200).json({ video });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") {
        res.status(404).json({ error: "Vídeo não encontrado" });
        return;
      }
      throw err;
    }
  }),
);

adminRouter.delete(
  "/videos/:id",
  authenticate,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);

    const video = await prisma.video.findUnique({
      where: { id },
      select: { id: true, storagePath: true },
    });

    if (!video) {
      res.status(404).json({ error: "Vídeo não encontrado" });
      return;
    }

    await prisma.video.delete({ where: { id: video.id } });

    const storageDir = getVideoStorageDir();
    if (storageDir && video.storagePath) {
      const absPath = resolveVideoPath({ storageDir, storagePath: video.storagePath });
      if (absPath) {
        await safeUnlink(absPath);
      }
    }

    res.status(200).json({ ok: true });
  }),
);

adminRouter.post(
  "/videos/upload",
  authenticate,
  requireRole("ADMIN"),
  asyncHandler(async (req, res, next) => {
    const dir = getVideoStorageDir();
    if (!dir) {
      res.status(500).json({ error: "VIDEO_STORAGE_DIR não configurado" });
      return;
    }
    await ensureVideoStorageDir(dir);
    (req as VideoUploadRequest).videoStorageDir = dir;
    (req as VideoUploadRequest).videoUploadId = crypto.randomUUID();
    next();
  }),
  uploadSingleVideo,
  asyncHandler(async (req, res) => {
    const auth = (req as unknown as { auth: { userId: string } }).auth;
    const file = (req as VideoUploadRequest).file;
    const videoId = (req as VideoUploadRequest).videoUploadId;

    if (!file || !videoId) {
      res.status(400).json({ error: "Arquivo de vídeo é obrigatório (campo: video)" });
      return;
    }

    const titleRaw = req.body?.title !== undefined ? String(req.body.title).trim() : "";
    const title =
      titleRaw ||
      path
        .basename(file.originalname)
        .replace(path.extname(file.originalname), "")
        .trim() ||
      `Vídeo ${videoId}`;

    const description = req.body?.description ? String(req.body.description).trim() : null;
    const durationSeconds =
      req.body?.durationSeconds !== undefined && req.body.durationSeconds !== null && req.body.durationSeconds !== ""
        ? Number(req.body.durationSeconds)
        : null;
    const isPublished = ["1", "true", "yes"].includes(String(req.body?.isPublished ?? "").toLowerCase());

    if (durationSeconds !== null && (!Number.isFinite(durationSeconds) || durationSeconds < 0)) {
      await fs.unlink(file.path);
      res.status(400).json({ error: "durationSeconds inválido" });
      return;
    }

    try {
      const video = await prisma.video.create({
        data: {
          id: videoId,
          title,
          description,
          sourceUrl: `/videos/${videoId}/stream`,
          storagePath: file.filename,
          originalFilename: file.originalname,
          mimeType: file.mimetype,
          sizeBytes: file.size,
          durationSeconds: durationSeconds === null ? null : Math.floor(durationSeconds),
          isPublished,
          uploadedByUserId: auth.userId,
        },
        select: {
          id: true,
          title: true,
          description: true,
          sourceUrl: true,
          durationSeconds: true,
          isPublished: true,
          mimeType: true,
          sizeBytes: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      res.status(201).json({ video });
    } catch (err) {
      await fs.unlink(file.path);
      throw err;
    }
  }),
);

adminRouter.post(
  "/plans",
  authenticate,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const name = String(req.body?.name ?? "").trim();
    const description = req.body?.description !== undefined ? parseOptionalString(req.body?.description) : undefined;
    const priceParsed = parseOptionalInt(req.body?.priceCents);
    const currency = req.body?.currency !== undefined ? String(req.body?.currency ?? "").trim().toUpperCase() : undefined;
    const billingIntervalParsed = parseBillingInterval(req.body?.billingInterval);
    const isActive = parseOptionalBoolean(req.body?.isActive);

    if (!name) {
      res.status(400).json({ error: "name é obrigatório" });
      return;
    }

    if (priceParsed === null) {
      res.status(400).json({ error: "priceCents é obrigatório" });
      return;
    }
    if (priceParsed && typeof priceParsed === "object" && "error" in priceParsed) {
      res.status(400).json({ error: `priceCents: ${priceParsed.error}` });
      return;
    }
    if (priceParsed < 0) {
      res.status(400).json({ error: "priceCents deve ser >= 0" });
      return;
    }

    if (currency !== undefined && (!currency || currency.length > 10)) {
      res.status(400).json({ error: "currency inválida" });
      return;
    }

    if (billingIntervalParsed && typeof billingIntervalParsed === "object" && "error" in billingIntervalParsed) {
      res.status(400).json({ error: `billingInterval: ${billingIntervalParsed.error}` });
      return;
    }

    if (description && typeof description === "object" && "error" in description) {
      res.status(400).json({ error: "description inválida" });
      return;
    }

    const plan = await prisma.plan.create({
      data: {
        name,
        description: description === undefined ? undefined : description,
        priceCents: priceParsed,
        currency,
        billingInterval: billingIntervalParsed ?? undefined,
        isActive: isActive ?? undefined,
      },
      select: {
        id: true,
        name: true,
        description: true,
        priceCents: true,
        currency: true,
        billingInterval: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    res.status(201).json({ plan });
  }),
);

adminRouter.get(
  "/plans",
  authenticate,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const includeInactive = ["1", "true", "yes"].includes(String(req.query?.includeInactive ?? "").toLowerCase());

    const plans = await prisma.plan.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        description: true,
        priceCents: true,
        currency: true,
        billingInterval: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    res.status(200).json({ plans });
  }),
);

adminRouter.get(
  "/plans/:id",
  authenticate,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const plan = await prisma.plan.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        description: true,
        priceCents: true,
        currency: true,
        billingInterval: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!plan) {
      res.status(404).json({ error: "Plano não encontrado" });
      return;
    }

    res.status(200).json({ plan });
  }),
);

adminRouter.patch(
  "/plans/:id",
  authenticate,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);

    const name = req.body?.name !== undefined ? String(req.body?.name ?? "").trim() : undefined;
    const description = req.body?.description !== undefined ? parseOptionalString(req.body?.description) : undefined;
    const priceParsed = req.body?.priceCents !== undefined ? parseOptionalInt(req.body?.priceCents) : undefined;
    const currency =
      req.body?.currency !== undefined ? String(req.body?.currency ?? "").trim().toUpperCase() : undefined;
    const billingIntervalParsed = parseBillingInterval(req.body?.billingInterval);
    const isActive = parseOptionalBoolean(req.body?.isActive);

    if (name !== undefined && !name) {
      res.status(400).json({ error: "name não pode ser vazio" });
      return;
    }

    if (priceParsed !== undefined) {
      if (priceParsed === null) {
        res.status(400).json({ error: "priceCents não pode ser vazio" });
        return;
      }
      if (priceParsed && typeof priceParsed === "object" && "error" in priceParsed) {
        res.status(400).json({ error: `priceCents: ${priceParsed.error}` });
        return;
      }
      if (priceParsed < 0) {
        res.status(400).json({ error: "priceCents deve ser >= 0" });
        return;
      }
    }

    if (currency !== undefined && (!currency || currency.length > 10)) {
      res.status(400).json({ error: "currency inválida" });
      return;
    }

    if (billingIntervalParsed && typeof billingIntervalParsed === "object" && "error" in billingIntervalParsed) {
      res.status(400).json({ error: `billingInterval: ${billingIntervalParsed.error}` });
      return;
    }

    const data: {
      name?: string;
      description?: string | null;
      priceCents?: number;
      currency?: string;
      billingInterval?: BillingInterval;
      isActive?: boolean;
    } = {};

    if (name !== undefined) data.name = name;
    if (description !== undefined) data.description = description;
    if (priceParsed !== undefined && typeof priceParsed !== "object") data.priceCents = priceParsed;
    if (currency !== undefined) data.currency = currency;
    if (billingIntervalParsed !== undefined && typeof billingIntervalParsed !== "object") {
      data.billingInterval = billingIntervalParsed;
    }
    if (isActive !== undefined) data.isActive = isActive;

    if (Object.keys(data).length === 0) {
      res.status(400).json({ error: "Nenhum campo para atualizar" });
      return;
    }

    try {
      const plan = await prisma.plan.update({
        where: { id },
        data,
        select: {
          id: true,
          name: true,
          description: true,
          priceCents: true,
          currency: true,
          billingInterval: true,
          isActive: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      res.status(200).json({ plan });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") {
        res.status(404).json({ error: "Plano não encontrado" });
        return;
      }
      throw err;
    }
  }),
);

adminRouter.delete(
  "/plans/:id",
  authenticate,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    try {
      await prisma.plan.delete({ where: { id } });
      res.status(200).json({ ok: true });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") {
        res.status(404).json({ error: "Plano não encontrado" });
        return;
      }
      throw err;
    }
  }),
);

adminRouter.get(
  "/plans/:planId/items",
  authenticate,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const planId = String(req.params.planId);

    const plan = await prisma.plan.findUnique({ where: { id: planId }, select: { id: true } });
    if (!plan) {
      res.status(404).json({ error: "Plano não encontrado" });
      return;
    }

    const items = await prisma.planItem.findMany({
      where: { planId },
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
            mimeType: true,
            sizeBytes: true,
            createdAt: true,
            updatedAt: true,
          },
        },
      },
    });

    res.status(200).json({ items });
  }),
);

adminRouter.post(
  "/plans/:planId/items",
  authenticate,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const planId = String(req.params.planId);
    const videoId = String(req.body?.videoId ?? "");
    const positionParsed = parseOptionalInt(req.body?.position);

    if (!videoId) {
      res.status(400).json({ error: "videoId é obrigatório" });
      return;
    }

    if (positionParsed && typeof positionParsed === "object" && "error" in positionParsed) {
      res.status(400).json({ error: `position: ${positionParsed.error}` });
      return;
    }
    if (positionParsed !== null && positionParsed !== undefined && positionParsed <= 0) {
      res.status(400).json({ error: "position deve ser >= 1" });
      return;
    }

    const [plan, video, currentCount] = await prisma.$transaction([
      prisma.plan.findUnique({ where: { id: planId }, select: { id: true } }),
      prisma.video.findUnique({ where: { id: videoId }, select: { id: true } }),
      prisma.planItem.count({ where: { planId } }),
    ]);

    if (!plan) {
      res.status(404).json({ error: "Plano não encontrado" });
      return;
    }
    if (!video) {
      res.status(404).json({ error: "Vídeo não encontrado" });
      return;
    }

    const desiredPosition = positionParsed === null || positionParsed === undefined ? currentCount + 1 : positionParsed;
    if (desiredPosition > currentCount + 1) {
      res.status(400).json({ error: `position deve ser <= ${currentCount + 1}` });
      return;
    }

    try {
      const item = await prisma.$transaction(async (tx) => {
        if (desiredPosition <= currentCount) {
          await tx.planItem.updateMany({
            where: { planId, position: { gte: desiredPosition } },
            data: { position: { increment: 1 } },
          });
        }

        return tx.planItem.create({
          data: { planId, videoId, position: desiredPosition },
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
                mimeType: true,
                sizeBytes: true,
                createdAt: true,
                updatedAt: true,
              },
            },
          },
        });
      });

      res.status(201).json({ item });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        res.status(409).json({ error: "Vídeo já está no plano" });
        return;
      }
      throw err;
    }
  }),
);

adminRouter.patch(
  "/plans/:planId/items/:itemId",
  authenticate,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const planId = String(req.params.planId);
    const itemId = String(req.params.itemId);
    const videoId = req.body?.videoId !== undefined ? String(req.body?.videoId ?? "") : undefined;

    if (videoId !== undefined && !videoId) {
      res.status(400).json({ error: "videoId não pode ser vazio" });
      return;
    }

    if (videoId === undefined) {
      res.status(400).json({ error: "Nenhum campo para atualizar" });
      return;
    }

    const item = await prisma.planItem.findUnique({
      where: { id: itemId },
      select: { id: true, planId: true },
    });

    if (!item || item.planId !== planId) {
      res.status(404).json({ error: "Item do plano não encontrado" });
      return;
    }

    const video = await prisma.video.findUnique({ where: { id: videoId }, select: { id: true } });
    if (!video) {
      res.status(404).json({ error: "Vídeo não encontrado" });
      return;
    }

    try {
      const updated = await prisma.planItem.update({
        where: { id: itemId },
        data: { videoId },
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
              mimeType: true,
              sizeBytes: true,
              createdAt: true,
              updatedAt: true,
            },
          },
        },
      });

      res.status(200).json({ item: updated });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        res.status(409).json({ error: "Vídeo já está no plano" });
        return;
      }
      throw err;
    }
  }),
);

adminRouter.delete(
  "/plans/:planId/items/:itemId",
  authenticate,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const planId = String(req.params.planId);
    const itemId = String(req.params.itemId);

    const item = await prisma.planItem.findUnique({
      where: { id: itemId },
      select: { id: true, planId: true, position: true },
    });

    if (!item || item.planId !== planId) {
      res.status(404).json({ error: "Item do plano não encontrado" });
      return;
    }

    await prisma.$transaction(async (tx) => {
      await tx.planItem.delete({ where: { id: itemId } });
      await tx.planItem.updateMany({
        where: { planId, position: { gt: item.position } },
        data: { position: { decrement: 1 } },
      });
    });

    res.status(200).json({ ok: true });
  }),
);

adminRouter.post(
  "/plans/:planId/items/reorder",
  authenticate,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const planId = String(req.params.planId);
    const itemIdsRaw = req.body?.itemIds;

    if (!Array.isArray(itemIdsRaw)) {
      res.status(400).json({ error: "itemIds deve ser um array" });
      return;
    }

    const itemIds = itemIdsRaw.map((x) => String(x)).filter(Boolean);
    if (itemIds.length !== itemIdsRaw.length) {
      res.status(400).json({ error: "itemIds inválido" });
      return;
    }

    const plan = await prisma.plan.findUnique({ where: { id: planId }, select: { id: true } });
    if (!plan) {
      res.status(404).json({ error: "Plano não encontrado" });
      return;
    }

    const existing = await prisma.planItem.findMany({
      where: { planId },
      select: { id: true },
      orderBy: { position: "asc" },
    });

    if (existing.length !== itemIds.length) {
      res.status(400).json({ error: "itemIds deve conter todos os itens do plano" });
      return;
    }

    const existingSet = new Set(existing.map((i) => i.id));
    const providedSet = new Set(itemIds);
    if (existingSet.size !== providedSet.size) {
      res.status(400).json({ error: "itemIds possui IDs duplicados" });
      return;
    }
    for (const id of itemIds) {
      if (!existingSet.has(id)) {
        res.status(400).json({ error: "itemIds contém item que não pertence ao plano" });
        return;
      }
    }

    await prisma.$transaction(async (tx) => {
      for (let i = 0; i < itemIds.length; i++) {
        await tx.planItem.update({
          where: { id: itemIds[i] },
          data: { position: -(i + 1) },
        });
      }
      for (let i = 0; i < itemIds.length; i++) {
        await tx.planItem.update({
          where: { id: itemIds[i] },
          data: { position: i + 1 },
        });
      }
    });

    const items = await prisma.planItem.findMany({
      where: { planId },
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
            mimeType: true,
            sizeBytes: true,
            createdAt: true,
            updatedAt: true,
          },
        },
      },
    });

    res.status(200).json({ items });
  }),
);

adminRouter.put(
  "/students/:studentId/active-plan",
  authenticate,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const studentId = String(req.params.studentId);
    const planId = String(req.body?.planId ?? "");

    if (!planId) {
      res.status(400).json({ error: "planId é obrigatório" });
      return;
    }

    const [student, plan] = await prisma.$transaction([
      prisma.student.findUnique({ where: { id: studentId }, select: { id: true } }),
      prisma.plan.findUnique({ where: { id: planId }, select: { id: true, isActive: true } }),
    ]);

    if (!student) {
      res.status(404).json({ error: "Aluno não encontrado" });
      return;
    }
    if (!plan) {
      res.status(404).json({ error: "Plano não encontrado" });
      return;
    }
    if (!plan.isActive) {
      res.status(400).json({ error: "Plano inativo" });
      return;
    }

    const now = new Date();

    const activePlan = await prisma.$transaction(async (tx) => {
      await tx.studentPlan.updateMany({
        where: { studentId, status: StudentPlanStatus.ACTIVE },
        data: { status: StudentPlanStatus.CANCELED, endAt: now },
      });

      await tx.studentPlan.upsert({
        where: { studentId_planId: { studentId, planId } },
        update: { status: StudentPlanStatus.ACTIVE, startAt: now, endAt: null },
        create: { studentId, planId, status: StudentPlanStatus.ACTIVE, startAt: now },
      });

      return tx.studentPlan.findFirst({
        where: { studentId, status: StudentPlanStatus.ACTIVE, plan: { isActive: true } },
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
                      mimeType: true,
                      sizeBytes: true,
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
    });

    res.status(200).json({ activePlan });
  }),
);

adminRouter.get(
  "/students/:studentId/active-plan",
  authenticate,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const studentId = String(req.params.studentId);

    const student = await prisma.student.findUnique({ where: { id: studentId }, select: { id: true } });
    if (!student) {
      res.status(404).json({ error: "Aluno não encontrado" });
      return;
    }

    const activePlan = await prisma.studentPlan.findFirst({
      where: { studentId, status: StudentPlanStatus.ACTIVE, plan: { isActive: true } },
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
                    mimeType: true,
                    sizeBytes: true,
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

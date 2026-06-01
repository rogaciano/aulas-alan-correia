import type { NextFunction, Request, Response } from "express";

import { SessionSubjectType, UserRole } from "@prisma/client";

import { prisma } from "../prisma";
import { hashBearerToken } from "../lib/token";

type AuthRole = "ADMIN" | "STUDENT";

export type AuthContext = {
  role: AuthRole;
  userId?: string;
  studentId?: string;
  mustChangePassword?: boolean;
  sessionId: string;
};

function getBearerToken(req: Request) {
  const raw = req.header("authorization") ?? req.header("Authorization");
  if (!raw) return null;
  const [scheme, token] = raw.split(" ");
  if (!scheme || scheme.toLowerCase() !== "bearer") return null;
  if (!token) return null;
  return token.trim();
}

function sessionTtlHours() {
  const raw = process.env.SESSION_TTL_HOURS ?? "168";
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 168;
  return n;
}

export async function createSession(params: {
  subjectType: SessionSubjectType;
  userId?: string;
  studentId?: string;
  token: string;
}) {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + sessionTtlHours() * 60 * 60 * 1000);

  const tokenHash = hashBearerToken(params.token);

  const session = await prisma.session.create({
    data: {
      tokenHash,
      subjectType: params.subjectType,
      userId: params.userId,
      studentId: params.studentId,
      expiresAt,
      lastUsedAt: now,
    },
  });

  return { session, expiresAt };
}

export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const token = getBearerToken(req);
  if (!token) {
    res.status(401).json({ error: "Não autenticado" });
    return;
  }

  const tokenHash = hashBearerToken(token);
  const now = new Date();

  const session = await prisma.session.findFirst({
    where: {
      tokenHash,
      revokedAt: null,
      expiresAt: { gt: now },
    },
  });

  if (!session) {
    res.status(401).json({ error: "Sessão inválida ou expirada" });
    return;
  }

  await prisma.session.update({
    where: { id: session.id },
    data: { lastUsedAt: now },
  });

  if (session.subjectType === SessionSubjectType.USER && session.userId) {
    const user = await prisma.user.findUnique({ where: { id: session.userId } });
    if (
      !user ||
      !user.isActive ||
      (user.role !== UserRole.ADMIN && user.role !== UserRole.INSTRUCTOR)
    ) {
      res.status(401).json({ error: "Usuário inválido" });
      return;
    }

    (req as unknown as { auth: AuthContext }).auth = {
      role: "ADMIN",
      userId: user.id,
      sessionId: session.id,
    };
    next();
    return;
  }

  if (
    session.subjectType === SessionSubjectType.STUDENT &&
    session.studentId
  ) {
    const student = await prisma.student.findUnique({
      where: { id: session.studentId },
    });
    if (!student || !student.isActive) {
      res.status(401).json({ error: "Aluno inválido" });
      return;
    }

    (req as unknown as { auth: AuthContext }).auth = {
      role: "STUDENT",
      studentId: student.id,
      mustChangePassword: student.mustChangePassword,
      sessionId: session.id,
    };
    next();
    return;
  }

  res.status(401).json({ error: "Sessão inválida" });
}

import express from "express";

import { SessionSubjectType, UserRole } from "@prisma/client";

import { asyncHandler } from "../lib/async-handler";
import { verifyPassword } from "../lib/password";
import { createBearerToken } from "../lib/token";
import { prisma } from "../prisma";
import { authenticate, createSession } from "../middleware/auth";

export const authRouter = express.Router();

authRouter.post(
  "/login",
  asyncHandler(async (req, res) => {
    const role = String(req.body?.role ?? "").toUpperCase();
    const email = String(req.body?.email ?? "").trim().toLowerCase();
    const password = String(req.body?.password ?? "");

    if (!email || !password) {
      res.status(400).json({ error: "Email e senha são obrigatórios" });
      return;
    }

    if (role !== "ADMIN" && role !== "STUDENT") {
      res.status(400).json({ error: "role deve ser ADMIN ou STUDENT" });
      return;
    }

    if (role === "ADMIN") {
      const user = await prisma.user.findUnique({ where: { email } });
      if (
        !user ||
        !user.isActive ||
        (user.role !== UserRole.ADMIN && user.role !== UserRole.INSTRUCTOR)
      ) {
        res.status(401).json({ error: "Credenciais inválidas" });
        return;
      }

      const ok = await verifyPassword(password, user.passwordHash);
      if (!ok) {
        res.status(401).json({ error: "Credenciais inválidas" });
        return;
      }

      const token = createBearerToken();
      const { expiresAt } = await createSession({
        subjectType: SessionSubjectType.USER,
        userId: user.id,
        token,
      });

      res.status(200).json({
        token,
        role: "ADMIN",
        expiresAt: expiresAt.toISOString(),
      });
      return;
    }

    const student = await prisma.student.findUnique({ where: { email } });
    if (!student || !student.isActive) {
      res.status(401).json({ error: "Credenciais inválidas" });
      return;
    }

    const ok = await verifyPassword(password, student.passwordHash);
    if (!ok) {
      res.status(401).json({ error: "Credenciais inválidas" });
      return;
    }

    const token = createBearerToken();
    const { expiresAt } = await createSession({
      subjectType: SessionSubjectType.STUDENT,
      studentId: student.id,
      token,
    });

    res.status(200).json({
      token,
      role: "STUDENT",
      expiresAt: expiresAt.toISOString(),
      mustChangePassword: student.mustChangePassword,
    });
  }),
);

authRouter.post(
  "/logout",
  authenticate,
  asyncHandler(async (req, res) => {
    const auth = (req as unknown as { auth: { sessionId: string } }).auth;
    await prisma.session.update({
      where: { id: auth.sessionId },
      data: { revokedAt: new Date() },
    });

    res.status(200).json({ ok: true });
  }),
);

authRouter.get(
  "/me",
  authenticate,
  asyncHandler(async (req, res) => {
    const auth = (req as unknown as { auth: unknown }).auth;
    res.status(200).json({ auth });
  }),
);

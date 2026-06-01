import { describe, expect, it, vi } from "vitest";
import type { NextFunction, Request, Response } from "express";

import { requireRole } from "./rbac";
import type { AuthContext } from "./auth";

function createRes() {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
  return res as unknown as Response & { statusCode: number; body: unknown };
}

describe("rbac", () => {
  it("retorna 401 quando não há auth no request", () => {
    const handler = requireRole("ADMIN");
    const req = {} as Request & { auth?: AuthContext };
    const res = createRes();
    const next = vi.fn() as unknown as NextFunction;

    handler(req, res, next);

    expect(res.statusCode).toBe(401);
    expect(res.body).toEqual({ error: "Não autenticado" });
    expect(next).not.toHaveBeenCalled();
  });

  it("retorna 403 quando role não está permitido", () => {
    const handler = requireRole("ADMIN");
    const req = { auth: { role: "STUDENT", sessionId: "s1", studentId: "st1" } } as Request & {
      auth?: AuthContext;
    };
    const res = createRes();
    const next = vi.fn() as unknown as NextFunction;

    handler(req, res, next);

    expect(res.statusCode).toBe(403);
    expect(res.body).toEqual({ error: "Sem permissão" });
    expect(next).not.toHaveBeenCalled();
  });

  it("chama next quando role está permitido", () => {
    const handler = requireRole("ADMIN");
    const req = { auth: { role: "ADMIN", sessionId: "s1", userId: "u1" } } as Request & {
      auth?: AuthContext;
    };
    const res = createRes();
    const next = vi.fn() as unknown as NextFunction;

    handler(req, res, next);

    expect(res.statusCode).toBe(200);
    expect(next).toHaveBeenCalledTimes(1);
  });
});

import type { NextFunction, Request, Response } from "express";

import type { AuthContext } from "./auth";

export function requireRole(...roles: AuthContext["role"][]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const auth = (req as unknown as { auth?: AuthContext }).auth;
    if (!auth) {
      res.status(401).json({ error: "Não autenticado" });
      return;
    }

    if (!roles.includes(auth.role)) {
      res.status(403).json({ error: "Sem permissão" });
      return;
    }

    next();
  };
}


import cors from "cors";
import dotenv from "dotenv";
import express from "express";

import { adminRouter } from "./routes/admin";
import { authRouter } from "./routes/auth";
import { studentRouter } from "./routes/student";
import { videoRouter } from "./routes/video";

dotenv.config();

const app = express();

app.use(cors());
app.use(express.json());

app.get("/health", (_req, res) => {
  res.status(200).json({ ok: true });
});

app.use("/auth", authRouter);
app.use("/admin", adminRouter);
app.use("/students", studentRouter);
app.use("/videos", videoRouter);

app.use(
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    void _next;
    process.stderr.write(`${String(err)}\n`);
    res.status(500).json({ error: "Erro interno" });
  },
);

const port = Number(process.env.BACKEND_PORT ?? "3001");

app.listen(port, () => {
  process.stdout.write(`Backend listening on http://localhost:${port}\n`);
});

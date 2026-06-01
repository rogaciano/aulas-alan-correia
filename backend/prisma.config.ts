import "dotenv/config";
import { defineConfig, env } from "prisma/config";

function provider() {
  const raw = (process.env.DB_PROVIDER ?? process.env.NODE_ENV ?? "").toLowerCase();
  if (raw === "postgres" || raw === "postgresql" || raw === "production") return "postgres";
  return "sqlite";
}

function schemaPath() {
  if (process.env.PRISMA_SCHEMA) return process.env.PRISMA_SCHEMA;
  return provider() === "sqlite" ? "prisma/schema.sqlite.prisma" : "prisma/schema.prisma";
}

function datasourceUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  if (provider() === "sqlite") return "file:./prisma/dev.db";
  return env("DATABASE_URL");
}

export default defineConfig({
  schema: schemaPath(),
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: datasourceUrl(),
  },
});

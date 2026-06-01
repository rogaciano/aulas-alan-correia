# alan-correia-aulas

Monorepo com:
- `backend/`: API Node.js + TypeScript
- `frontend/`: Next.js + TypeScript

## Requisitos
- Node.js 20+
- npm 10+

## Setup
1) Instale dependências (workspaces):

```bash
npm install
```

2) Configure variáveis de ambiente:

- Copie `.env.example` para `.env` na raiz se quiser documentar/centralizar
- Para o backend: copie `backend/.env.example` para `backend/.env`
- Para o frontend (Next): crie `frontend/.env.local` com:

```env
NEXT_PUBLIC_API_URL=http://localhost:3001
```

## Rodar em desenvolvimento

```bash
npm run dev
```

- Frontend: http://localhost:3000
- Backend: http://localhost:3001/health

## Banco de dados (Desenvolvimento: SQLite)

No desenvolvimento, o backend usa SQLite por padrão (arquivo local).

1) Garanta que `backend/.env` exista (copie de `backend/.env.example`). O padrão é:

```env
DATABASE_URL=file:./prisma/dev.db
```

2) Crie/atualize o schema no SQLite:

```bash
npm run db:dev -w backend
```

3) Rode o seed do admin:

```bash
npm run db:seed -w backend
```

## Banco de dados (Produção: PostgreSQL)

1) Suba o Postgres via Docker (local/prod):

```bash
docker compose up -d
```

Por padrão, o Postgres fica acessível em `localhost:5433` (para evitar conflito com instalações locais). Ajuste via `POSTGRES_PORT` e `DATABASE_URL` no `.env`.

2) Rode migrações e seed do admin no backend:

```bash
DB_PROVIDER=postgres npm run db:migrate -w backend
npm run db:seed -w backend
```

## Build

```bash
npm run build
```

## Testes

```bash
npm run test
```

## Smoke test manual

- [docs/smoke-test.md](./docs/smoke-test.md)

## Deploy (VPS Ubuntu)

- [deploy/README.md](./deploy/README.md)

## Lint e format

```bash
npm run lint
npm run format
```

# alan-correia-aulas

Monorepo com:
- `backend/`: API Node.js + TypeScript
- `frontend/`: Next.js + TypeScript

## Requisitos
- Node.js 20+
- npm 10+

## Bancos por ambiente

- Desenvolvimento local: SQLite.
- Producao/deploy: PostgreSQL.

O SQLite existe para facilitar desenvolvimento e testes locais sem depender de Docker ou servidor de banco. Em producao, use PostgreSQL para persistencia, concorrencia e backup.

## Setup
1. Instale dependencias (workspaces):

```bash
npm install
```

2. Configure variaveis de ambiente:

- Copie `.env.example` para `.env` na raiz se quiser documentar/centralizar.
- Para o backend: copie `backend/.env.example` para `backend/.env`.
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

## Banco de dados (desenvolvimento: SQLite)

No desenvolvimento, o backend usa SQLite por padrao (arquivo local). Nao publique o arquivo `.db`; ele e gerado localmente.

1. Garanta que `backend/.env` exista (copie de `backend/.env.example`). O padrao e:

```env
DATABASE_URL=file:./prisma/dev.db
```

2. Crie/atualize o schema no SQLite:

```bash
npm run db:dev -w backend
```

3. Rode o seed do admin:

```bash
npm run db:seed -w backend
```

## Banco de dados (producao: PostgreSQL)

Em producao, use PostgreSQL. Nao use SQLite no deploy.

1. Configure `DATABASE_URL` com uma URL PostgreSQL, como:

```env
DATABASE_URL=postgresql://postgres:troque-esta-senha@postgres:5432/alan_correia_aulas?schema=public
```

2. Rode migracoes e seed do admin no backend:

```bash
DB_PROVIDER=postgres npm run db:migrate -w backend
npm run db:seed -w backend
```

Para deploy em VPS com Docker, veja [deploy/README.md](./deploy/README.md).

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

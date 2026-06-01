# Smoke test manual

Objetivo: validar rapidamente que login, RBAC, financeiro e streaming de vídeos estão funcionais após deploy.

## Pré-condições
- Stack no ar (dev ou prod)
- Banco migrado
- Pelo menos 1 admin criado (seed)
- Pelo menos 1 aluno ativo criado, com plano ativo e um vídeo publicado no plano

## Execução local (rápida)
### Opção A (recomendada em dev): SQLite

1) Crie o env do backend:

```bash
copy backend\\.env.example backend\\.env
```

2) Crie/atualize o banco (SQLite):

```bash
npm run db:dev -w backend
```

3) Rode seed do admin:

```bash
npm run db:seed -w backend
```

4) Suba backend + frontend:

```bash
npm run dev
```

Frontend: http://localhost:3000  
Backend: http://localhost:3001/health

### Opção B: PostgreSQL via Docker (para simular produção)

1) Suba o Postgres:

```bash
docker compose up -d
```

2) Migre + seed do admin:

```bash
npm run db:migrate -w backend
npm run db:seed -w backend
```

3) Suba backend + frontend:

```bash
npm run dev
```

Frontend: http://localhost:3000  
Backend: http://localhost:3001/health

## Checklist (backend)
1) Healthcheck
- `GET /health` deve retornar `200 { "ok": true }`

2) Login admin
- `POST /auth/login` com credenciais do admin deve retornar `200` e `token`

3) RBAC
- Com token de admin, `GET /admin/students` deve retornar `200`
- Com token de aluno, `GET /admin/students` deve retornar `403`

4) Financeiro (aluno)
- Com token de aluno, `GET /students/me` deve retornar `200`
- Verifique `statusFinanceiro`:
  - `EM_ATRASO` quando `nextDueAt` é antes de hoje
  - `EM_DIA` quando `nextDueAt` é hoje/amanhã ou `null`
- Verifique `tempoComigoDias` e `tempoComigoMeses` coerentes com `startAt`

5) Vídeos (listagem + acesso)
- Admin:
  - `GET /videos` deve retornar `200`
- Aluno:
  - `GET /videos` deve retornar apenas vídeos publicados e pertencentes ao plano ativo
  - `GET /videos/:id` de um vídeo do plano deve retornar `200`
  - `GET /videos/:id/stream` deve retornar `200` (ou `206` se o cliente enviar `Range`)

## Comandos úteis (curl)
1) Login admin:

```bash
curl -s -X POST http://localhost:3001/auth/login ^
  -H "Content-Type: application/json" ^
  -d "{\"email\":\"admin@local.test\",\"password\":\"admin123\"}"
```

2) Usar token (ex.: listar alunos):

```bash
curl -s http://localhost:3001/admin/students ^
  -H "Authorization: Bearer SEU_TOKEN_AQUI"
```

## Checklist (frontend)
1) Login
- Acesse `/login`, autentique como admin, confirme redirecionamento para `/admin/dashboard`
- Autentique como aluno e confirme acesso ao `/student`

2) Vídeo
- Como aluno, abra um vídeo e valide playback/streaming

## Observações úteis (produção com Nginx)
- Se estiver usando `docker-compose.nginx.yml`, configure `NEXT_PUBLIC_API_URL` como `https://seu-dominio.com/api`
- Endpoints do backend ficam disponíveis em `https://seu-dominio.com/api/*`

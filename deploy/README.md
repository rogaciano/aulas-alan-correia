# Deploy (VPS Ubuntu)

Artefatos:
- `docker-compose.prod.yml`: Postgres + backend + frontend (build local na VPS)
- `docker-compose.nginx.yml`: Nginx opcional (reverse proxy + caminho `/api`)
- `deploy/.env.prod.example`: exemplo de variáveis
- `deploy/systemd/alan-correia-aulas.service`: unit opcional do systemd
- `data/`: diretório sugerido para persistência em disco (Postgres + vídeos)

## Pré-requisitos (VPS)
- Docker + Docker Compose v2
- Porta 80 liberada (se usar Nginx) e/ou 3000/3001 liberadas (sem Nginx)

## Setup rápido
1) Copie o repo para a VPS (ex.: `/opt/alan-correia-aulas`).

2) Crie o arquivo `/opt/alan-correia-aulas/.env.prod` baseado em [`.env.prod.example`](./.env.prod.example).

3) Crie os diretórios de persistência:

```bash
mkdir -p data/postgres data/videos
```

4) Suba os containers (sem Nginx):

```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
```

5) (Opcional) Suba com Nginx:

```bash
docker compose -f docker-compose.prod.yml -f docker-compose.nginx.yml --env-file .env.prod up -d --build
```

## Validação local (antes de ir para a VPS)
1) Na raiz do repo, crie `.env.prod` baseado em [`.env.prod.example`](./.env.prod.example).

2) Suba a stack de produção localmente:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
```

3) Faça seed do admin:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod exec -e ADMIN_EMAIL=admin@local.test -e ADMIN_PASSWORD=admin123 backend npm run db:seed
```

4) Execute o smoke test manual:
- [docs/smoke-test.md](../docs/smoke-test.md)

## Seed do admin (primeiro deploy)
O seed usa `ADMIN_EMAIL` e `ADMIN_PASSWORD` do `backend/.env.example` em dev. Em produção, rode manualmente informando variáveis no comando:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod exec -e ADMIN_EMAIL=admin@seu-dominio.com -e ADMIN_PASSWORD=troque-esta-senha backend npm run db:seed
```

## Atualização
```bash
docker compose -f docker-compose.prod.yml -f docker-compose.nginx.yml --env-file .env.prod pull
docker compose -f docker-compose.prod.yml -f docker-compose.nginx.yml --env-file .env.prod up -d --build
```

## systemd (opcional)
1) Copie `deploy/systemd/alan-correia-aulas.service` para `/etc/systemd/system/alan-correia-aulas.service`.

2) Ajuste:
- `WorkingDirectory`
- `EnvironmentFile`
- Caminho do `docker`/`docker compose` (se diferente)

3) Ative e suba:

```bash
sudo systemctl daemon-reload
sudo systemctl enable alan-correia-aulas
sudo systemctl start alan-correia-aulas
sudo systemctl status alan-correia-aulas
```

# Deploy (VPS Ubuntu)

## Banco em producao

Producao usa PostgreSQL. SQLite e apenas para desenvolvimento local e nao deve ser usado no deploy.

Artefatos:
- `docker-compose.prod.yml`: PostgreSQL + backend + frontend (build local na VPS)
- `docker-compose.nginx.yml`: Nginx opcional (reverse proxy + caminho `/api`)
- `deploy/nginx/existing-vps-site.conf`: exemplo de site para Nginx ja instalado na VPS
- `deploy/.env.prod.example`: exemplo de variaveis de producao
- `deploy/systemd/alan-correia-aulas.service`: unit opcional do systemd
- `deploy/systemd/alan-correia-aulas-existing-nginx.service`: unit para VPS que ja tem Nginx no host
- `data/`: diretorio sugerido para persistencia em disco (PostgreSQL + videos)

## Pre-requisitos (VPS)
- Docker + Docker Compose v2
- Porta 80 liberada (se usar Nginx) e/ou 3000/3001 liberadas (sem Nginx)

## Setup recomendado em VPS com Nginx ja existente

Use este fluxo quando a VPS ja roda outros projetos Django no Nginx. A aplicacao fica em Docker, presa a `127.0.0.1`, e o Nginx do host faz o proxy. Isso evita expor portas publicas extras e evita subir outro Nginx em container.

Recomendado: usar o subdominio do MVP: `alancorrea.sistema9.com.br`. Publicar em uma subpasta de um dominio existente exige configurar `basePath` no Next.js e nao e o caminho mais simples para este projeto.

1. Clone o repositorio na VPS:

```bash
cd /opt
git clone https://github.com/rogaciano/aulas-alan-correia.git alan-correia-aulas
cd alan-correia-aulas
```

2. Crie `.env.prod`:

```bash
cp deploy/.env.prod.example .env.prod
nano .env.prod
```

Use valores como:

```env
POSTGRES_USER=postgres
POSTGRES_PASSWORD=troque-esta-senha
POSTGRES_DB=alan_correia_aulas

BACKEND_PORT=3001
FRONTEND_PORT=3000
BACKEND_BIND=127.0.0.1
FRONTEND_BIND=127.0.0.1

DATABASE_URL=postgresql://postgres:troque-esta-senha@postgres:5432/alan_correia_aulas?schema=public
NEXT_PUBLIC_API_URL=https://alancorrea.sistema9.com.br/api
```

3. Crie os diretorios persistentes:

```bash
mkdir -p data/postgres data/videos
```

4. Suba a stack sem Nginx em container:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
```

5. Configure o Nginx do host:

```bash
sudo cp deploy/nginx/existing-vps-site.conf /etc/nginx/sites-available/alan-correia-aulas
sudo nano /etc/nginx/sites-available/alan-correia-aulas
sudo ln -s /etc/nginx/sites-available/alan-correia-aulas /etc/nginx/sites-enabled/alan-correia-aulas
sudo nginx -t
sudo systemctl reload nginx
```

No arquivo do Nginx, troque:

```nginx
server_name alancorrea.sistema9.com.br;
```

6. Crie o admin inicial:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod exec -e ADMIN_EMAIL=admin@alancorrea.sistema9.com.br -e ADMIN_PASSWORD=troque-esta-senha backend npm run db:seed
```

7. Opcionalmente, instale o service systemd que usa o Nginx do host:

```bash
sudo cp deploy/systemd/alan-correia-aulas-existing-nginx.service /etc/systemd/system/alan-correia-aulas.service
sudo systemctl daemon-reload
sudo systemctl enable alan-correia-aulas
sudo systemctl start alan-correia-aulas
sudo systemctl status alan-correia-aulas
```

## Setup alternativo com Nginx em container

Use somente se a VPS nao tiver Nginx no host ou se este projeto for dono da porta 80.

1. Copie o repo para a VPS (ex.: `/opt/alan-correia-aulas`).

2. Crie o arquivo `/opt/alan-correia-aulas/.env.prod` baseado em [`.env.prod.example`](./.env.prod.example).

3. Garanta que `DATABASE_URL` em `.env.prod` aponte para PostgreSQL:

```env
DATABASE_URL=postgresql://postgres:troque-esta-senha@postgres:5432/alan_correia_aulas?schema=public
```

4. Crie os diretorios de persistencia:

```bash
mkdir -p data/postgres data/videos
```

5. Suba os containers (sem Nginx):

```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
```

6. Opcionalmente, suba com Nginx em container:

```bash
docker compose -f docker-compose.prod.yml -f docker-compose.nginx.yml --env-file .env.prod up -d --build
```

## Validacao local da stack de producao

Esta validacao simula producao localmente com PostgreSQL, nao SQLite.

1. Na raiz do repo, crie `.env.prod` baseado em [`deploy/.env.prod.example`](./.env.prod.example).

2. Suba a stack de producao localmente:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
```

3. Faca seed do admin:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod exec -e ADMIN_EMAIL=admin@local.test -e ADMIN_PASSWORD=admin123 backend npm run db:seed
```

4. Execute o smoke test manual:
- [docs/smoke-test.md](../docs/smoke-test.md)

## Seed do admin (primeiro deploy)

Em desenvolvimento, o seed usa `ADMIN_EMAIL` e `ADMIN_PASSWORD` do `backend/.env`.
Em producao, rode manualmente informando variaveis no comando:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod exec -e ADMIN_EMAIL=admin@alancorrea.sistema9.com.br -e ADMIN_PASSWORD=troque-esta-senha backend npm run db:seed
```

## Atualizacao

```bash
docker compose -f docker-compose.prod.yml -f docker-compose.nginx.yml --env-file .env.prod pull
docker compose -f docker-compose.prod.yml -f docker-compose.nginx.yml --env-file .env.prod up -d --build
```

## systemd (opcional)
1. Copie `deploy/systemd/alan-correia-aulas.service` para `/etc/systemd/system/alan-correia-aulas.service`.

2. Ajuste:
- `WorkingDirectory`
- `EnvironmentFile`
- Caminho do `docker`/`docker compose` (se diferente)

3. Ative e suba:

```bash
sudo systemctl daemon-reload
sudo systemctl enable alan-correia-aulas
sudo systemctl start alan-correia-aulas
sudo systemctl status alan-correia-aulas
```

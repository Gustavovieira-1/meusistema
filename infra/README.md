# Zira na VPS (Dokploy) — esqueleto

O site no ar **continua no Supabase/Vercel**. Estes arquivos sobem uma cópia local (ou na VPS) para testar a saída do Supabase.

## O que sobe

| Serviço | Função |
|---|---|
| Postgres 16 | Banco |
| PostgREST | Mesma API `/rest/v1` que o HTML já usa |
| API Node | Login `/auth/v1`, e-mail, webhook Kiwify |
| Nginx | HTML + redirects iguais à Vercel |

## 1. Dump do banco atual (não altera produção)

No `infra/.env` coloque `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` (só na sua máquina).

```bash
cd infra
cp .env.example .env
# edite o .env
node --env-file=.env scripts/dump-supabase.mjs
```

Gera `infra/dumps/AAAA-MM-DD/*.json`.

As senhas do Auth do Supabase **não vêm** no dump. O login novo usa `usuarios.senha` (já gravada no cadastro da Zira). Quem só existe no Auth e não tem senha nessa tabela vai precisar redefinir senha.

## 2. Subir local

```bash
cd infra
docker compose up -d --build
```

Site: http://localhost:8080  
Postgres: localhost:5432

Gerar chave anon (JWT) e colocar em `ANON_KEY`:

```bash
node --env-file=.env scripts/gen-anon-jwt.mjs
```

Importar o dump:

```bash
npm install
DUMP_DIR=dumps/AAAA-MM-DD DATABASE_URL=postgres://zira:SENHA@localhost:5432/zira node scripts/import-dump.mjs
```

## 3. Dokploy

O site no ar (`zirafood.com.br`) **não** deve apontar para a VPS ainda. Use um subdomínio de teste (ex.: `vps.zirafood.com.br`).

1. No GitHub, o repositório `Gustavovieira-1/meusistema` precisa estar conectado ao Dokploy (Settings → Git → GitHub).
2. Crie um **Project** (ex.: `zira`).
3. Create Service → **Compose** → tipo **Docker Compose**.
4. Provider: GitHub → repo `meusistema` → branch `main`.
5. **Compose Path:** `./infra/docker-compose.dokploy.yml`
6. Aba **Environment:** cole o conteúdo do `infra/.env` da sua máquina (sem `SUPABASE_SERVICE_ROLE_KEY`).
7. Aba **Domains:** serviço `web`, porta `80`, HTTPS ligado.
8. Deploy.

O Postgres **não** fica aberto na internet. Só o Nginx (porta 80) recebe o domínio.

## 4. Cutover (ainda NÃO feito)

Só depois de testar cardápio, admin, superadmin, cadastro e impressão:

1. Trocar no HTML `SUPA_URL` / `SA_URL` / `SB_URL` para o domínio da VPS.
2. Trocar as chaves anon pela `ANON_KEY` gerada.
3. Apontar o DNS `zirafood.com.br` para a VPS.
4. Atualizar o webhook da Kiwify.

Até lá, produção permanece na Vercel + Supabase.

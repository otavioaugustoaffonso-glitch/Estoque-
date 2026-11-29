# Configuração, publicação e manutenção

## 1. Criar os projetos no Supabase

Crie **dois** projetos (em https://supabase.com/dashboard → New project), na
região São Paulo (`sa-east-1`):

- `lastro-producao` — clientes reais.
- `lastro-demo` — ambiente de demonstração, com dados fictícios. Nunca misture.

Em cada projeto:

1. **Authentication → URL Configuration**
   - Site URL: o endereço público (ex.: `https://app.seudominio.com.br`; no demo, o endereço do site de demonstração).
   - Redirect URLs: `https://SEU-DOMINIO/auth/confirmar` (e `http://localhost:3000/auth/confirmar` para desenvolvimento).
2. **Authentication → Providers → Email**: mantenha *Confirm email* ligado em produção. Senha mínima: 10.
3. **Authentication → Emails (SMTP)**: configure um SMTP próprio (ex.: Resend, Amazon SES). O SMTP padrão do Supabase tem limite muito baixo e não serve para produção.
4. **Authentication → Email Templates**: o link de confirmação e o de recuperação devem apontar para
   `{{ .SiteURL }}/auth/confirmar?token_hash={{ .TokenHash }}&type=signup&next=/comecar` e
   `{{ .SiteURL }}/auth/confirmar?token_hash={{ .TokenHash }}&type=recovery&next=/redefinir-senha`
   (o app também aceita o formato padrão com `code`).
5. **Aplicar as migrations** (passo 3).
6. **Project Settings → API**: copie `Project URL`, `anon public` e `service_role` para as variáveis de ambiente.

## 2. Variáveis de ambiente

| Variável | Onde | Descrição |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Netlify + local | URL do projeto Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Netlify + local | chave pública (protegida pelo RLS) |
| `SUPABASE_SERVICE_ROLE_KEY` | **somente servidor** (Netlify: marcar como secreta) | criar contas de usuários e tarefa de alertas |
| `NEXT_PUBLIC_SITE_URL` | Netlify + local | endereço público usado nos links de e-mail |
| `NEXT_PUBLIC_APP_ENV` | Netlify | `production` ou `demo` (mostra o aviso de demonstração) |
| `CRON_SECRET` | Netlify (secreta) | protege a tarefa de alertas (`openssl rand -hex 32`) |
| `RESEND_API_KEY`, `ALERTS_FROM_EMAIL` | Netlify (opcional) | envio de alertas por e-mail. Sem elas os alertas ficam na fila |

Nunca coloque chaves no Git. Localmente use `.env.local` (já ignorado).

## 3. Migrations

As migrations ficam em `supabase/migrations/` (formato da Supabase CLI) e são
aplicadas em ordem. **Nunca edite uma migration já aplicada** em produção: crie
uma nova com data/hora maior.

Com a Supabase CLI (recomendado):

```bash
npx supabase login
npx supabase link --project-ref SEU_PROJECT_REF
npx supabase db push          # aplica as migrations pendentes
```

Sem CLI: cole o conteúdo de cada arquivo, em ordem, no **SQL Editor** do painel.

Primeiro administrador da plataforma (sua equipe), depois de criar sua conta pelo app:

```sql
insert into public.platform_admins (user_id)
select id from auth.users where email = 'seu-email@empresa.com';
```

## 4. Executar localmente

Sem Docker, com PostgreSQL 16 instalado (o script baixa os binários oficiais do
Supabase Auth e do PostgREST):

```bash
npm install
service postgresql start                  # ou o equivalente no seu sistema
npm run db:reset:local                    # cria o banco estoque_local + migrations
npm run local:up > .env.local             # sobe Auth/API/gateway e imprime as chaves locais
echo "NEXT_PUBLIC_SITE_URL=http://localhost:3000" >> .env.local
npm run dev
```

Alternativa com Docker: `npx supabase start` usa a mesma pasta `supabase/migrations`.

Dados de demonstração (somente banco de demo ou local):

```bash
DATABASE_URL=postgres://... SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
DEMO_EMAIL=demo@exemplo.com DEMO_PASSWORD='...' npm run demo:seed
```

Testes:

```bash
npm test                                   # banco (RLS, isolamento, regras, previsão) + unidade
npm run build && npx next start -p 3100 &
BASE_URL=http://localhost:3100 npm run test:e2e
```

## 5. Publicar na Netlify

O projeto usa o adaptador oficial de Next.js da Netlify (detectado
automaticamente; `netlify.toml` já está no repositório). Server Actions, rotas
`/api` e o `proxy.ts` rodam como funções da Netlify. A função agendada
`netlify/functions/alertas-agendados.mts` roda a cada hora.

1. Netlify → **Add new project → Import an existing project → GitHub** → este repositório → branch de produção.
2. Build command `npm run build`, publish `.next` (já definidos no `netlify.toml`).
3. **Project configuration → Environment variables**: cadastre as variáveis da seção 2
   (marque `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET` e `RESEND_API_KEY` como secretas).
4. Publique. Cada `git push` na branch de produção republica automaticamente.
5. Para o ambiente de demonstração, crie um **segundo projeto Netlify** apontando
   para o mesmo repositório, com as variáveis do projeto Supabase de demo e
   `NEXT_PUBLIC_APP_ENV=demo`.

## 6. Domínio

Netlify → **Domain management → Add a domain** → siga as instruções de DNS
(registro `CNAME` para `SEU-SITE.netlify.app` ou uso do DNS da Netlify). O HTTPS
é emitido automaticamente. Depois atualize `NEXT_PUBLIC_SITE_URL` e a *Site URL*
/ *Redirect URLs* do Supabase com o novo domínio.

## 7. Backups

- **Automático:** planos pagos do Supabase fazem backup diário (Pro: 7 dias; com
  *Point-in-Time Recovery* opcional). Recomendado para produção.
- **Manual/externo** (guarde fora do Supabase, ex.: armazenamento da empresa):

```bash
pg_dump "postgresql://postgres:SENHA@db.SEU_REF.supabase.co:5432/postgres" \
  --schema=public --schema=auth --no-owner -Fc -f backup-$(date +%F).dump
# Restauração em um projeto novo:
pg_restore --no-owner -d "postgresql://..." backup-AAAA-MM-DD.dump
```

Teste a restauração periodicamente em um projeto separado.

## 8. Manutenção

- Atualizações de dependências: `npm outdated`, atualize, rode `npm test`, build e E2E.
- Monitoramento: Netlify → *Logs* (funções) e Supabase → *Logs* / *Advisors* (segurança e desempenho).
- Usuários bloqueados/esquecimento de senha: o próprio usuário usa "Esqueci minha senha"; o admin da empresa pode desativar/reativar acessos.
- Pedidos de exclusão (LGPD): `select id, email, deletion_requested_at from profiles where deletion_requested_at is not null;`
  Exclua a conta em Supabase → Authentication → Users (os registros históricos ficam com o autor anonimizado).
- Preencher os itens **PENDENTE** do aviso de privacidade (`src/app/(standalone)/privacidade/page.tsx`) e o e-mail de suporte (`src/lib/brand.ts`).

## 9. Como adicionar funcionalidades

1. **Banco:** nova migration em `supabase/migrations/AAAAMMDDHHMMSS_nome.sql` com
   tabela + `company_id` + RLS (`app.is_member` para leitura, `app.can_write` para escrita)
   + gatilhos `app.audit`/`app.freeze_company_id`. Regras críticas em funções `SECURITY DEFINER`
   com `app.require_role(...)` no início e `set search_path = ''`.
2. **Testes de banco** em `tests/db/` (inclua um caso de isolamento entre empresas).
3. **Servidor:** ações em `src/app/actions/` sempre com `actionContext(permissão)` + Zod.
4. **Telas** em `src/app/(app)/...` usando os componentes de `src/components/app` e `ui`;
   cores e medidas só pelos tokens de `design/tokens.css`.
5. Permissão nova: acrescente em `PERMISSIONS` (`src/lib/domain.ts`) e espelhe no banco.
6. Recurso de plano: chave em `plans.features` + `requireFeature`/`app.require_feature`.
7. Cenário no teste E2E (`tests/e2e/run.mjs`).

### Integrações futuras (ERP, PDV, e-commerce)

A coluna `stock_movements.source` (`app` | `import` | `api`) e as funções de
movimentação já servem de base. O próximo passo é uma API autenticada por chave
por empresa (recurso `api_access` do plano Empresarial) que chame as mesmas
funções, além de webhooks do gateway de pagamento chamando
`platform_set_subscription`.

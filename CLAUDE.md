# Padrões do projeto (Lastro — gestão inteligente de estoque)

Leia também `AGENTS.md` (Next.js 16: confira `node_modules/next/dist/docs/`), `docs/ARQUITETURA.md` e `docs/CONFIGURACAO.md`.

## Stack (não trocar sem necessidade)
- Next.js 16 App Router + React 19 + TypeScript estrito. `middleware` agora é `src/proxy.ts`; `params`/`searchParams` são Promise.
- Supabase (PostgreSQL, Auth, RLS) via `@supabase/ssr`. Sem ORM: SQL em `supabase/migrations/`.
- Tailwind CSS v4 + componentes no padrão shadcn/ui (new-york, Radix via pacote `radix-ui`), escritos à mão em `src/components/ui` (o registro do shadcn pode estar bloqueado na rede).
- Fonte **Inter** (obrigatória), ícones lucide-react, toasts Sonner, confirmações com AlertDialog (`ConfirmButton`), nunca `confirm()`.
- Netlify para hospedagem.

## Regras
- Toda regra de negócio é validada no servidor **e** no banco. Nunca confie em valores do navegador (ex.: quantidades sugeridas são recalculadas no servidor).
- Toda tabela de dados tem `company_id` + RLS. Escrita sensível (estoque, compras) só por funções SQL `SECURITY DEFINER` com `app.require_role`.
- Movimentações são imutáveis; data/hora sempre do servidor (sem campos de data em formulários de movimentação).
- Ações do servidor: `actionContext(permissão)` → Zod → Supabase com a sessão do usuário → `revalidatePath`. Use `if (error !== null)` para o TypeScript estreitar o tipo.
- Funções não podem ser passadas de Server para Client Components: use chaves de formato (`FormatKey`) nos gráficos.
- `SUPABASE_SERVICE_ROLE_KEY` só em `src/lib/supabase/admin.ts`, e apenas após verificar a permissão.
- Cores, raios e sombras somente via `design/tokens.css`. Sem gradientes, emojis ou ícones decorativos; números com a classe `.num`.
- Textos da interface em português do Brasil, claros e sem jargão.
- Dados fictícios só no script de demonstração (`scripts/demo/seed-demo.mjs`, empresa `is_demo`).

## Antes de entregar
`npx tsc --noEmit` → `npx eslint .` → `npm test` → `npm run build` → E2E (`tests/e2e/run.mjs`) → commits pequenos em português.

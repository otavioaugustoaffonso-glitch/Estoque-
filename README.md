# Lastro — gestão inteligente de estoque e previsão de compras

Plataforma SaaS multiempresa que acompanha o estoque, calcula o consumo de cada
produto e avisa **antes** de faltar: o que comprar, quanto, quando e de qual
fornecedor — considerando o prazo **real** de entrega de cada fornecedor e os
pedidos já encomendados.

> "Lastro" é um nome provisório. Nome, paleta e preços dos planos estão marcados
> como PROVISÓRIOS até aprovação (veja `src/lib/brand.ts` e `design/tokens.css`).

## Stack

| Camada | Tecnologia |
|---|---|
| App | Next.js 16 (App Router) · React 19 · TypeScript |
| Interface | Tailwind CSS v4 · componentes no padrão shadcn/ui (Radix) · Inter · lucide-react · Recharts |
| Backend | Supabase: PostgreSQL, Auth, Row Level Security, funções SQL (RPC) |
| Validação | Zod em todas as ações do servidor |
| Hospedagem | Netlify (adaptador oficial de Next.js) + função agendada para alertas |
| Testes | Vitest (banco/RLS e unidade) · Playwright (ponta a ponta) |

## Documentação

- [docs/ARQUITETURA.md](docs/ARQUITETURA.md) — arquitetura, banco de dados, motor de previsão, segurança e identidade visual.
- [docs/CONFIGURACAO.md](docs/CONFIGURACAO.md) — Supabase, variáveis de ambiente, execução local, migrations, publicação na Netlify, domínio, backups, manutenção e como adicionar funcionalidades.
- [CLAUDE.md](CLAUDE.md) — padrões técnicos do projeto.

## Comandos

```bash
npm install
npm run local:up          # Supabase local sem Docker (Auth + API + gateway)
npm run db:reset:local    # recria o banco local e aplica as migrations
npm run dev               # http://localhost:3000
npm test                  # testes de banco (RLS/isolamento/regras) e unidade
npm run build && npx next start -p 3100
BASE_URL=http://localhost:3100 npm run test:e2e   # testes no navegador
```

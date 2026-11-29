# Arquitetura

## Visão geral

```
Navegador ──► Next.js (Netlify)
                ├─ Server Components: leem dados com a sessão do usuário
                ├─ Server Actions: validam (Zod) + checam perfil + chamam o banco
                └─ Rotas /api: exportações Excel, LGPD, tarefa de alertas
                         │  (JWT do usuário → RLS aplicado no banco)
                         ▼
              Supabase (PostgreSQL + Auth + PostgREST)
                ├─ RLS em todas as tabelas (isolamento por empresa)
                ├─ Funções SQL SECURITY DEFINER para regras críticas
                │   (movimentar estoque, compras, recebimentos)
                └─ Views SECURITY INVOKER para previsão e desempenho
```

**Princípio:** toda regra importante é aplicada no banco. A interface esconde
botões que o perfil não pode usar, as ações do servidor verificam de novo, e o
banco recusa de qualquer forma (RLS + funções). A chave `service_role` só é
usada no servidor em dois pontos: criação de contas de usuários pela
administração da empresa e a tarefa agendada de alertas.

## Multiempresa

- `companies` é o tenant. Toda tabela de dados tem `company_id`.
- `company_members` liga usuário × empresa × papel (`admin`, `manager`, `buyer`, `staff`).
  Um usuário pode participar de várias empresas (seletor no menu lateral).
- `platform_admins` = equipe do SaaS (área `/plataforma`). Não enxerga dados
  operacionais das empresas, apenas indicadores agregados por funções próprias.
- Funções de autorização no esquema `app` (não exposto pela API):
  `is_member`, `has_role`, `can_write` (papel + assinatura vigente), `has_feature` (plano).
- Gatilhos impedem referências cruzadas entre empresas (ex.: fornecedor de outra
  empresa em um produto) e a troca de `company_id`.
- Assinatura cancelada/expirada ⇒ empresa fica **somente leitura**.

### Permissões por perfil

| Ação | Admin | Gerente | Comprador | Funcionário |
|---|:-:|:-:|:-:|:-:|
| Cadastrar/editar produtos, categorias, depósitos | ✓ | ✓ | | |
| Fornecedores e cotações | ✓ | ✓ | ✓ | |
| Vendas, consumo interno, devolução de cliente | ✓ | ✓ | ✓ | ✓ |
| Perdas e avarias | ✓ | ✓ | | ✓ |
| Entrada avulsa, devolução ao fornecedor | ✓ | ✓ | ✓ | |
| Ajuste de inventário | ✓ | ✓ | | |
| Transferência entre depósitos | ✓ | ✓ | | ✓ |
| Criar pedido de compra | ✓ | ✓ | ✓ (vai para aprovação) | |
| Aprovar / cancelar pedido | ✓ | ✓ | | |
| Receber mercadoria | ✓ | ✓ | ✓ | ✓ |
| Solicitar compra | ✓ | ✓ | ✓ | ✓ |
| Relatórios | ✓ | ✓ | ✓ | |
| Auditoria | ✓ | ✓ | | |
| Usuários, configurações, notificações, plano | ✓ | | | |

Regras adicionais: a empresa sempre mantém um administrador ativo; ninguém
altera o próprio acesso; limites de usuários e produtos do plano são
verificados no banco.

## Banco de dados (supabase/migrations)

| Migration | Conteúdo |
|---|---|
| `0100_tenancy` | planos, perfis, empresas, membros, assinaturas, admins da plataforma, auditoria, funções de autorização, cadastro de empresa (`create_company`) |
| `0200_catalog` | depósitos, categorias, produtos, saldos (`stock_levels`), fornecedores, preços por fornecedor e histórico de preços |
| `0300_movements` | `stock_movements` (imutável) e funções `register_movement`, `adjust_inventory`, `transfer_stock`, `set_initial_stock`, `set_reserved_quantity` |
| `0400_purchasing` | solicitações, pedidos, itens, recebimentos e funções de criar/aprovar/enviar/cancelar/receber, cotações |
| `0500_forecast` | views `supplier_performance`, `supplier_product_scores`, `product_forecast`, `company_dashboard` |
| `0600_alerts_platform` | destinatários de alertas, fila de notificações, funções da plataforma, exportação LGPD, privilégios |
| `0700_reports` | funções de relatório (consumo, parados, compras mensais, perdas, rupturas, movimento diário) |

Movimentações: o saldo só muda pelas funções da migration 0300, que bloqueiam
a linha (`FOR UPDATE`), impedem saldo negativo (configurável), calculam o custo
médio ponderado e gravam usuário, data/hora do servidor, justificativa e saldo
resultante. Registros não podem ser alterados nem excluídos: correções são
feitas com ajustes.

## Motor de previsão (view `product_forecast`)

```
consumo médio diário = (vendas + consumo interno − devoluções de clientes) / dias considerados
dias considerados    = min(janela de análise, dias desde o início do acompanhamento), mínimo 1
prazo de reposição   = prazo do produto  ou  prazo REAL médio do fornecedor recomendado
                       (ou o informado, se ainda não houver entregas)  ou  padrão da empresa
ponto de reposição   = consumo diário × prazo + estoque de segurança
disponível           = em estoque − reservado
posição de estoque   = disponível + pedidos em aberto (aprovados/enviados/parciais)
quantidade sugerida  = alvo − posição, arredondada ao lote mínimo do fornecedor
                       alvo = estoque máximo, ou ponto de reposição + consumo × ciclo de compra
comprar até          = hoje + (posição − ponto de reposição) / consumo diário
```

Classificação:

- **Crítico** — sem saldo, ou acaba antes da próxima entrega possível
  (pedido atrasado é considerado chegando no mínimo amanhã).
- **Urgente** — posição ≤ ponto de reposição (ou abaixo do mínimo sem consumo).
- **Atenção** — posição até X% acima do ponto de reposição (margem configurável) ou disponível ≤ mínimo.
- **Normal** — demais casos.

Como a posição inclui pedidos em aberto, o sistema **não sugere compra duplicada**.
Solicitações de compra pendentes aparecem como aviso no produto.

Fornecedor recomendado (`supplier_product_scores`): pontuação ponderada de
preço (menor preço ÷ preço), prazo (menor prazo ÷ prazo real) e confiabilidade
(entregas no prazo, suavizada com 70% para fornecedores com pouco histórico).
Pesos configuráveis por empresa (padrão 40/30/30).

Evoluções previstas (a estrutura já comporta): média móvel ponderada,
sazonalidade, desvio-padrão da demanda para o estoque de segurança e
materialização da view para empresas com muitos produtos.

## Planos

| | Básico | Profissional | Empresarial |
|---|---|---|---|
| Produtos / usuários / depósitos | 300 / 3 / 1 | 3.000 / 10 / 3 | ilimitado |
| Estoque, movimentações, alertas de mínimo | ✓ | ✓ | ✓ |
| Previsão, comparação de fornecedores, compras, relatórios avançados | | ✓ | ✓ |
| Integrações via API | | | ✓ (estrutura preparada) |

Preços PROVISÓRIOS na tabela `plans`. Novas empresas começam com 14 dias de
avaliação do Profissional. A tabela `subscriptions` tem campos para o gateway
de pagamento (`provider`, `provider_customer_id`, `provider_subscription_id`);
a cobrança real ainda não está integrada e a alteração de plano é feita em
`/plataforma` (função `platform_set_subscription`, que um webhook do gateway
poderá chamar com a chave de serviço).

## Segurança

- Supabase Auth (senha com hash pelo provedor, limite de tentativas do próprio Auth, confirmação de e-mail, recuperação de senha).
- Sessão renovada no `proxy.ts` e conferida em **cada** página e ação (usuário desativado perde acesso na hora).
- RLS em todas as tabelas; `anon` sem acesso a nada.
- Validação com Zod no servidor; mensagens de erro do banco traduzidas sem expor detalhes.
- Cabeçalhos de segurança (`next.config.ts`), `noindex`, cookies `httpOnly`.
- Auditoria automática (`audit_log`) de cadastros, configurações, membros e compras.
- Testes de isolamento: `tests/db/isolation.test.ts` e cenário E2E de outra empresa.

## Identidade visual

- Tokens únicos em `design/tokens.css` (prefixo `--lt-`): neutros grafite quentes,
  marca verde-petróleo `#1d5c57` usada com parcimônia, status dessaturados
  (crítico `#b3261e`, urgente `#b85a0d`, atenção `#8a6d00`, normal `#2c6e49`),
  cantos de 6px, sombras quase imperceptíveis, sem gradientes.
- Inter em toda a interface, números tabulares (`.num`) em tabelas e indicadores.
- Elemento característico: **régua de cobertura** — barra com os dias que o
  saldo dura e uma marca no prazo do fornecedor. Se a barra não alcança a
  marca, o produto acaba antes de a compra chegar.
- Indicadores em faixa única com divisórias (não cartões soltos); tabelas densas;
  no celular, listas e barra de abas inferior.
- Paleta de gráficos validada para daltonismo (`#008a7c`, `#c27714`, `#4f6fc0`, `#a64d84`).

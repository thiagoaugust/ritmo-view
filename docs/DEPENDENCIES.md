# Dependências

Versões declaradas em [package.json](../package.json) e resolvidas em [package-lock.json](../package-lock.json). A CI usa Node.js 22 e npm.

| Dependência | Uso |
| --- | --- |
| Next.js 16, React/React DOM 19 | App Router, Route Handlers e interface |
| `@supabase/supabase-js` 2 | Sessão do navegador, capas no Storage, consulta e RPC via PostgREST e encaminhamento do token do importador |
| TypeScript e `@types/*` | Tipos do app e das dependências de plataforma |
| `@electric-sql/pglite` e `node:test` | Banco embarcado de teste e execução da suíte |
| GitHub Actions, Gitleaks e Vercel CLI | Checagens, deploy e validação de saúde |

A [Biblioteca](features/biblioteca.md) pode consultar `openlibrary.org` por ISBN e usar imagens de `covers.openlibrary.org`. O cadastro manual funciona sem esses serviços.

## Configuração

| Variável | Consumo |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Cliente do workspace e route handler de importação |
| `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, `VERCEL_TOKEN` | Workflow de produção |
| `SUPABASE_PROJECT_REF` (variável), `SUPABASE_ACCESS_TOKEN` (segredo) | API de migrações no ambiente `production` do GitHub. [Renovar o token](features/deploy-saude.md#renovar-o-token-do-supabase) |
| `VERCEL_AUTOMATION_BYPASS_SECRET` | Validador de deploy protegido |
| `RITMO_TEST_EMAIL`, `RITMO_TEST_PASSWORD` | Fluxo de importação via script local descrito no README. `scripts/` é ignorada pelo Git |

Consulte [README](../README.md#configuração) para setup e [deploy e saúde](features/deploy-saude.md) para o workflow. `next.config.ts` aplica CSP com restrições de enquadramento, objetos, base e formulários e define `X-Content-Type-Options: nosniff`. [Configuração do Next.js](../next.config.ts)

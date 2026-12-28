# Deploy e saúde

**Objetivo.** Verificar o código e confirmar que a versão esperada está disponível no deploy Vercel.

**Fluxo e código.** [.github/workflows/deploy-vercel.yml](../../.github/workflows/deploy-vercel.yml) roda em push/PR para `main` e em agenda semanal. Faz varredura do histórico com Gitleaks, auditoria npm, instalação, checagem de tipos, testes e build. Somente push em `main` com checks aprovados executa deploy de produção. O workflow consulta a API da Vercel para confirmar que o domínio de produção aponta para o deploy recém-publicado e verifica a saúde na URL pública.

**Dados e regras.** `GET` em [app/api/health/route.ts](../../app/api/health/route.ts) traz a versão de [package.json](../../package.json). O fluxo usa esses dados sem acessar tabelas. `validateDeploy` em [.github/scripts/validate-deploy.mjs](../../.github/scripts/validate-deploy.mjs) solicita `/api/health` com timeout de 30 s e exige HTTP 200, JSON, `status = "ok"` e versão correspondente. Redirecionamentos são tratados como falha. O cabeçalho de proteção é enviado somente para HTTPS em subdomínio `.vercel.app` quando configurado.

**Dependências e impactos.** Depende de Node 22, GitHub Actions, Vercel CLI e [variáveis de deploy](../DEPENDENCIES.md#configuração). Mudanças no endpoint, na versão ou no workflow afetam a checagem pós-deploy.

**Teste.** [test/health-route.test.mjs](../../test/health-route.test.mjs) cobre resposta do handler e comportamento do validador com fetch simulado. Para um deploy existente, rode `npm run validate:deploy -- <url-do-deploy>`.

# Deploy e saúde

**Objetivo.** Verificar o código e confirmar que a versão esperada está disponível no deploy Vercel.

**Fluxo e código.** [.github/workflows/deploy-vercel.yml](../../.github/workflows/deploy-vercel.yml) roda em push/PR para `main` e em agenda semanal. Faz varredura do histórico com Gitleaks, auditoria npm, instalação, checagem de tipos, testes e build. No job de produção, executado em push na `main` com checks aprovados, o workflow monta o artefato, aplica as migrações pendentes e publica na Vercel. Depois confirma que o domínio aponta para o deploy recém-publicado e verifica sua saúde. Um novo push aguarda a execução de produção que já estiver em andamento.

O [arquivo de exceções do Gitleaks](../../.gitleaksignore) limita os falsos positivos de mídia e hCaptcha aos apontamentos do commit que adicionou os snapshots das páginas públicas.

**Migrações.** [apply-supabase-migrations.mjs](../../.github/scripts/apply-supabase-migrations.mjs) usa a API de gerenciamento do Supabase e a 4A como marco do histórico aplicado manualmente. A partir da 5A, compara a ordem dos arquivos SQL com os nomes no histórico remoto. Isso reconhece 5A e 5B apesar das diferenças de versão. Crie um arquivo numerado com nome único para cada mudança e use o workflow para publicá-lo. Falhas de configuração, divergências e erros de migração interrompem o job antes da publicação na Vercel.

**Dados e regras.** `GET` em [app/api/health/route.ts](../../app/api/health/route.ts) traz a versão de [package.json](../../package.json). O fluxo usa esses dados sem acessar tabelas. `validateDeploy` em [.github/scripts/validate-deploy.mjs](../../.github/scripts/validate-deploy.mjs) solicita `/api/health` com timeout de 30 s e exige HTTP 200, JSON, `status = "ok"` e versão correspondente. Redirecionamentos são tratados como falha. O cabeçalho de proteção é enviado somente para HTTPS em subdomínio `.vercel.app` quando configurado.

**Dependências e impactos.** Antes de ativar o workflow, configure `SUPABASE_PROJECT_REF` como variável e `SUPABASE_ACCESS_TOKEN` como segredo no ambiente `production` do GitHub. Use um token restrito ao projeto de produção com permissões `database_migrations_read` e `database_migrations_write`. [API de gerenciamento do Supabase](https://supabase.com/docs/reference/api/introduction).

**Teste.** [test/supabase-migrations.test.mjs](../../test/supabase-migrations.test.mjs) cobre ordem, reenvio após falha e bloqueio por histórico divergente. [test/health-route.test.mjs](../../test/health-route.test.mjs) cobre o endpoint e o validador. Para um deploy existente, rode `npm run validate:deploy -- <url-do-deploy>`.

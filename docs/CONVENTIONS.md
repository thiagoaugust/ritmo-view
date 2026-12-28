# Convenções de desenvolvimento

- Páginas e handlers seguem App Router. Continue usando a fronteira cliente de `workspace.tsx` para estado e sessão. Consulte o guia local do Next.js indicado em [AGENTS.md](../AGENTS.md) antes de escrever código.
- Use TypeScript estrito para rotas e componentes. Helpers puros usam TS ou `.mjs` com JSDoc e `@ts-check`. Preserve rótulos e mensagens em português. [tsconfig.json](../tsconfig.json)
- Use `Workspace.write` e o snapshot para mutações do workspace. Hábitos e registros pessoais têm fluxos próprios. Preserve UUIDs em tentativas de criação, `expected_version` em ações de tarefa e o filtro por versão em edição/exclusão de registros pessoais.
- Evolua esquema e RPCs em novas migrações numeradas. Atualize a lista de migrações aplicada em [test/tasks.test.mjs](../test/tasks.test.mjs). Preserve o usuário explícito nas operações privilegiadas, grants mínimos e a ordem de locks de projeto → tarefa.
- Use a ficha do módulo como porta de entrada. Mantenha contrato HTTP em [API](API.md), esquema em [Banco](DATABASE.md) e fórmulas em [Regras de negócio](BUSINESS_RULES.md). Em fichas, faça referência a esses contratos.

| Comando | Uso |
| --- | --- |
| `npm run dev` | Interação manual local com Supabase configurado |
| `npm test -- "test/*.test.mjs"` | Suíte da pasta versionada. PGlite aplica as migrações e simula papéis, autenticação e dados |
| `npm test -- test/agenda.test.mjs` | Exemplo de execução direcionada. Use o arquivo indicado na ficha |
| `npm run typecheck` | TypeScript sem emitir arquivos de código |
| `npm run build` | Build de produção do Next.js |

No Windows, use `npm.cmd` quando precisar evitar o wrapper PowerShell.

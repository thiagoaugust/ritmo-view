# Importação JSON e API de tarefas

**Objetivo.** Criar tarefas abertas em lote e registrar conclusões históricas na conta autenticada.

**Fluxo e código.** `Workspace.importTasks` verifica o tamanho do arquivo, obtém a sessão, envia o JSON e, no sucesso, limpa o cache de período e recarrega o snapshot. `POST` valida cabeçalhos, reserva cota, lê e valida o lote e chama a RPC. [Workspace](<../../app/(workspace)/workspace.tsx>), [rota](../../app/api/tasks/route.ts)

**Dados e regras.** `ritmo_create_tasks` grava `tasks.id/title/status/priority/effort_level/scheduled_on/scheduled_time` e o evento `score_events` das concluídas. `ritmo_reserve_task_import` e o trigger de insert usam `ritmo_private.task_quotas`. Veja campos, atomicidade, idempotência, cotas e erros no [contrato HTTP](../API.md#post-apitasks). [RPC de lote](../../supabase/migrations/20261228000000_ritmo_task_effort.sql), [RPC e trigger de cota](../../supabase/migrations/20261223000010_ritmo_task_quotas.sql)

**Dependências e impactos.** Depende da sessão Supabase e do esquema PostgREST atualizado. Ajustes em campos, pontuação ou datas atingem o editor, os relatórios e a amostra [tarefas.exemplo.json](../../tarefas.exemplo.json). Para verificar migrações e cache do PostgREST em caso de `503`, use o [procedimento do README](../../README.md#criar-tarefas-por-api).

**Teste.** [test/task-route.test.mjs](../../test/task-route.test.mjs) cobre contrato HTTP simulado. [test/tasks.test.mjs](../../test/tasks.test.mjs) cobre cota, reenvio, rollback e pontuação com as migrações. Na interface, importe a amostra com data histórica válida e confira Entrada e o período da conclusão.

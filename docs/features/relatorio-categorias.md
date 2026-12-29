# Relatório por categoria

**Objetivo.** Consultar tarefas e projetos concluídos por categoria, com acesso aos projetos e exclusão de conclusões.

**Fluxo e código.** `CategoryReport` combina `readCompletedTasks` paginado por ID com categorias e projetos do snapshot. `groupCategoryReport` agrupa e ordena tarefas por data de conclusão decrescente e título no empate. A interface abre projetos pelo nome e pede confirmação antes de excluir uma tarefa concluída. [Workspace](<../../app/(workspace)/workspace.tsx>), [agrupamento](../../app/category-report.mjs)

O relatório soma a duração estimada E1–E8 das tarefas concluídas por categoria. Cada barra expressa a participação no total conhecido e exibe a duração ao lado do nome.

**Dados e regras.** Consulta `tasks.id/title/status/project_id/category_id/effort_level` e `score_events.day` do evento `completed`. Usa `categories.id/name` e `projects.id/title/status/category_id/archived_at`. Tarefas de projetos ativos ou engavetados contam se estiverem concluídas. Projetos aparecem na lista de projetos concluídos somente com `status = completed`. Grupos vazios são descartados e itens sem categoria resolvida ficam em Sem categoria.

**Dependências e impactos.** `ritmo_delete_completed_task` também atende o histórico do projeto. Bloqueia exclusão de conclusão de projeto engavetado. A cascata de pontos pode alterar totais e o estado de um projeto. A interface limpa o cache de período após excluir. [RPC de exclusão vigente](../../supabase/migrations/20261223000013_ritmo_archive_projects.sql)

**Teste.** [test/category-report.test.mjs](../../test/category-report.test.mjs) cobre agrupamento. [test/tasks.test.mjs](../../test/tasks.test.mjs) cobre exclusão, pontos e isolamento. Na interface, compare avulsas, projetos ativos e concluídos e verifique a remoção de pontos após excluir.

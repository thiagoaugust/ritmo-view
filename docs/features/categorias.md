# Categorias

**Objetivo.** Classificar tarefas avulsas e projetos.

**Fluxo e código.** A visão Categorias mostra `in_use` e oferece cadastro via `CatalogEditor` e exclusão com confirmação. `CategorySelect` é opcional no editor de categoria da tarefa e obrigatório para criar projeto. `Workspace.saveCatalog` chama `ritmo_category` ou `ritmo_create_project`. [Workspace](<../../app/(workspace)/workspace.tsx>)

**Dados e regras.** `categories.user_id/id/name`. `tasks.category_id` é opcional para avulsas e pode mudar sem agendar. A tarefa de projeto usa `projects.category_id`. Nome exige conteúdo e até 160 caracteres. A exclusão requer ausência de qualquer vínculo, inclusive com tarefas históricas. `in_use` é derivado pelo snapshot. [Migração de catálogos](../../supabase/migrations/20261223000004_ritmo_projects.sql), [snapshot vigente](../../supabase/migrations/20261227000000_ritmo_project_milestones.sql)

**Dependências e impactos.** Afeta criação e agrupamento de [projetos](projetos.md), etiquetas de tarefas e o [relatório por categoria](relatorio-categorias.md). A atribuição usa a ação `categorize` de [`ritmo_task`](../../supabase/migrations/20261228000000_ritmo_task_effort.sql) e a versão esperada.

**Teste.** [test/tasks.test.mjs](../../test/tasks.test.mjs) cobre vínculo, isolamento e bloqueio de exclusão. Na UI, tente excluir uma categoria vinculada, retire o vínculo da tarefa avulsa e confira a opção de excluir.

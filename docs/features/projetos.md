# Projetos

**Objetivo.** Acompanhar tarefas de um projeto, sua previsão, estado e histórico.

**Fluxo e código.** `ProjectGrid` agrupa projetos por categoria e estado, lista concluídos separadamente do mais recente ao mais antigo e expande Engavetados. `Workspace.openProject` seleciona o detalhe, solicita o histórico via `ritmo_snapshot` e mostra lista geral, marcos e progresso. `CatalogEditor` fornece criação com categoria obrigatória e previsão opcional. [Workspace](<../../app/(workspace)/workspace.tsx>)

O detalhe mostra o [tempo total estimado das tarefas concluídas](progresso-projeto.md), incluindo as vinculadas a marcos.

**Dados e regras.** `projects.title/category_id/expected_on/archived_at/canceled_at/milestones_completed_on`, `tasks.project_id/status/scheduled_on` e `project_milestones.closed_on`. A view `ritmo_project_state` aplica esta precedência:

1. Cancelado se `canceled_at` for preenchido.
2. Concluído quando não há tarefas abertas e todos os marcos estão fechados, ou, na ausência de marcos, quando há ao menos uma tarefa concluída.
3. Em andamento ao existir marco, tarefa concluída ou tarefa com data. Nos demais casos, não iniciado.

O snapshot usa `milestones_completed_on` nos projetos concluídos com marcos e o dia do último evento de conclusão nos demais. Engavetar só é permitido em projeto ativo. Mantém estado, histórico e pontos, retira as tarefas das visões de agenda e bloqueia alterações até desengavetar. Cancelamento encerra tarefas abertas e preserva histórico e pontos. Exclusão propaga a remoção conforme o [banco](../DATABASE.md#tabelas-e-view).

Um objetivo em Treinos pode apontar para um projeto da conta. A exclusão do projeto limpa esse vínculo em todas as versões e preserva os registros esportivos. [Planejamento de Treinos](treinos.md#perfil-planejamento-e-disponibilidade).

**Dependências e impactos.** `ritmo_create_project`, `ritmo_archive_project`, `ritmo_cancel_project` e `ritmo_delete_project` estão no [mapa de RPCs](../API.md#rpc-e-acesso-a-dados). A view e o snapshot vigentes estão na [migração de marcos](../../supabase/migrations/20261227000000_ritmo_project_milestones.sql). Alterar estado, vínculo ou cascata afeta [marcos](marcos-projeto.md), [progresso](progresso-projeto.md), [agenda](agenda-pontuacao.md) e [relatório](relatorio-categorias.md).

**Teste.** [test/tasks.test.mjs](../../test/tasks.test.mjs) cobre estado, conclusão, engavetamento, cancelamento, exclusão e isolamento. Na UI, crie um projeto com previsão, agende uma tarefa, engavete, confira a agenda, desengavete e conclua.

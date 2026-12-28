# Marcos de projeto

**Objetivo.** Organizar tarefas de projeto em etapas com fechamento explícito.

**Fluxo e código.** `Workspace.createProjectMilestone` chama `ritmo_project_milestone`. No detalhe, cada marco tem pendências e histórico próprios. `quickTaskForm` pode vincular uma nova tarefa, e o modal Mover tarefa chama `ritmo_task` com `action = move`, para outro marco aberto ou para a lista geral. [Workspace](<../../app/(workspace)/workspace.tsx>)

**Dados e regras.** `project_milestones.id/project_id/title/closed_on` liga-se a `tasks.project_milestone_id` pela chave da conta e do projeto. Título exige conteúdo e até 160 caracteres. Criação e fechamento exigem projeto ativo e desengavetado. O marco fecha quando suas tarefas abertas foram resolvidas ou movidas. Vincular ou mover para um marco exige que ele esteja aberto e pertença ao projeto. A lista geral é representada por `null`.

**Dependências e impactos.** `require_open_project_milestone` valida destino. `record_milestone_project_completion` grava a primeira data de encerramento do projeto com marcos quando o estado passa a concluído. O snapshot entrega os marcos em ordem de criação e ID. [Migração de marcos](../../supabase/migrations/20261227000000_ritmo_project_milestones.sql), [RPC de tarefas vigente](../../supabase/migrations/20261228000000_ritmo_task_effort.sql). Mudanças afetam estado, histórico e pista do projeto.

**Teste.** [test/tasks.test.mjs](../../test/tasks.test.mjs) cobre movimento, fechamento, impedimento por pendências e última pendência geral. Na UI, crie dois marcos, confira o bloqueio com tarefa pendente, mova a tarefa e feche o marco liberado.

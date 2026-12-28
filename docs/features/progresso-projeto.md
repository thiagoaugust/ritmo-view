# Progresso de projeto

**Objetivo.** Mostrar a contagem de tarefas concluídas e a posição na pista da tartaruga.

**Fluxo e código.** [app/project-progress.ts](../../app/project-progress.ts) fornece `projectProgress`, que reserva posições para tarefas, marcos e chegada. [app/(workspace)/project-progress.tsx](<../../app/(workspace)/project-progress.tsx>) fornece `ProjectProgress`, que renderiza pista rolável, legenda, status e animações. `Workspace.mutate` inicia uma celebração após concluir no detalhe e confirmar a tarefa no snapshot. [Workspace](<../../app/(workspace)/workspace.tsx>)

**Dados e regras.** Recebe pendências e histórico de `tasks.status/project_milestone_id`, `project_milestones.id/title/closed_on` e o estado derivado do projeto. Canceladas não ocupam posição. A lista geral vem antes dos marcos, e cada marcador de marco vem após as tarefas daquele grupo. A tartaruga avança pela quantidade de concluídas e cruza a chegada quando o projeto está concluído.

**Dependências e impactos.** Depende do snapshot do projeto, do cálculo puro e de [app/styles.css](../../app/styles.css), incluindo `prefers-reduced-motion`. Alterações de status, ordenação dos marcos ou composição do histórico afetam a pista.

**Teste.** [test/project-progress.test.mjs](../../test/project-progress.test.mjs) cobre contagem, marcadores e chegada. Na UI, conclua tarefas no detalhe, observe a celebração e repita com movimento reduzido e viewport estreita.

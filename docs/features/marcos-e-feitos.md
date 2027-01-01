# Marcos e feitos

**Objetivo.** Manter registros pessoais anuais classificados como bons ou ruins.

**Fluxo e código.** A [página /marcos-e-feitos](<../../app/(workspace)/marcos-e-feitos/page.tsx>) renderiza `Milestones`, que recebe o intervalo anual pelo contexto `MilestonePeriod`. `MilestoneSection` usa `ritmo_milestones` para listagem por data e contagens. `MilestoneEditor` busca descrição e versão ao abrir um item, permite criar/editar/excluir e atualiza a lista do ano selecionado. [Workspace](<../../app/(workspace)/workspace.tsx>)

**Leituras.** `ReadingAchievements` consulta `library_achievements` por ano. Cada ciclo concluído com ano conhecido aparece uma vez, inclusive releituras e obras arquivadas. Somente datas exatas mostram dia e mês. A seção é de consulta e mantém os registros e contagens manuais independentes.

**Dados e regras.** `milestones.id/user_id/title/occurred_on/sentiment/description/version`. Título não vazio até 160 caracteres, ocorrência até hoje, classificação `good` ou `bad` e descrição opcional de até 4.000 caracteres. Descrição legada maior pode ser preservada se o texto permanecer igual. Atualização e exclusão do editor filtram pela versão lida. [Tabela e RPC](../../supabase/migrations/20261223000005_ritmo_milestones.sql), [trigger](../../supabase/migrations/20261223000011_ritmo_milestone_description_limit.sql)

**Dependências e impactos.** Usa o shell autenticado, o calendário de [app/agenda.mjs](../../app/agenda.mjs), o [Modal](<../../app/(workspace)/modal.tsx>) e escritas diretas sob RLS. Mudanças em data ou classificação afetam o ano da listagem e as contagens. `project_milestones` pertence ao módulo [Marcos de projeto](marcos-projeto.md).

**Teste.** [test/tasks.test.mjs](../../test/tasks.test.mjs) cobre ano, acesso entre contas e descrições legadas. Na UI, crie, abra, edite e exclua um registro e mude o ano selecionado para conferir listagem e contagens.

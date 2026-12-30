# Agenda e pontuação

**Objetivo.** Consultar tarefas por data e acompanhar pontos e volume de conclusões por período.

**Fluxo e código.** [app/(workspace)/workspace.tsx](<../../app/(workspace)/workspace.tsx>) apresenta o Resumo do dia com eventos de `ritmo_snapshot`. `PeriodSummary`, `CompletionReport` e `readPeriodScores` exibem totais ao navegar entre Semana, Mês e Ano. [app/agenda.mjs](../../app/agenda.mjs) calcula intervalos com `agendaRange` e `reportDays/Weeks/Months`; `scoreTotals` agrega eventos. A navegação alcança o período atual e os anteriores.

A Visão do dia exibe os pontos, as conclusões registradas no dia, o esforço estimado das pendências de hoje e o andamento do plano de hoje. Conclusões antecipadas entram no total do dia e ficam fora do andamento do plano. A agenda mostra a evolução dos pontos por intervalo quando há pontuação e mantém os valores na tabela.

**Dados e regras.** `score_events.day/kind/half_points/task_id` alimentam os totais. Apenas eventos `completed` são contados como conclusões e classificados usando `tasks.priority` de P0 a P4. Semana detalha dias de segunda a domingo em ordem crescente, Mês detalha semanas de segunda a domingo em ordem decrescente com eventos do mês, Ano detalha meses até o mês atual ou até dezembro nos anos anteriores. [Cálculo de pontos](../BUSINESS_RULES.md#datas-e-pontuação)

A prioridade define a base das novas conclusões e os bônus de esforço e antecipação ficam dentro da faixa de cada prioridade. Os relatórios somam os valores gravados em cada evento, inclusive os anteriores à recalibração.

**Dependências e impactos.** `readPeriodScores` pagina em blocos de até 500 por `task_id/kind`. Cache em memória e `sessionStorage` por conta e intervalo, com validade de 120 s e revisão dos eventos de hoje para o período corrente. Importação e exclusões feitas no workspace limpam o cache. Datas ou eventos afetam resumos, e os helpers de calendário também são usados por hábitos e registros anuais.

**Teste.** [test/agenda.test.mjs](../../test/agenda.test.mjs) cobre transições de calendário, agrupamentos e totais. [test/tasks.test.mjs](../../test/tasks.test.mjs) valida os eventos. Na UI, alterne períodos e compare totais antes e após importar ou excluir uma conclusão.

# Tarefas

**Objetivo.** Capturar, agendar, refinar e executar tarefas avulsas ou de projeto.

**Fluxo e código.** [app/(workspace)/workspace.tsx](<../../app/(workspace)/workspace.tsx>) contém `TaskEditor`, `TaskEffortSelect`, `Workspace.addTask`, `mutate` e `tasks`. Entrada mostra avulsas abertas sem data. Hoje reúne atrasadas, hoje, Entrada, amanhã e o painel de hábitos. Consultar data filtra agendadas de hoje em diante. A lista ordena por data, prioridade e horário, deixando horários vazios por último no mesmo grupo. A criação rápida em Hoje agenda para hoje. `Alt+Enter` foca a criação rápida ou abre o editor onde a criação está disponível.

Hoje e Consultar data exibem também a agenda esportiva, com leitura própria. O calendário de Treinos mostra as tarefas abertas agendadas e sinaliza coincidências com horários de treino. [Integrações com a agenda](treinos.md#integrações-com-a-agenda).

Em Hoje, a próxima tarefa respeita a ordem vigente e pode ser aberta no modo foco. A conclusão no modo foco usa a mesma ação da lista. Atrasadas, Amanhã e Entrada são recolhíveis. Os comandos de cada linha ficam no menu de ações, acessível por toque e teclado. Nova tarefa e Alt+Enter levam ao campo de criação rápida nas telas que o oferecem.

Ao refinar uma tarefa sem data, os atalhos **Hoje** e **Amanhã** preenchem o campo Data conforme a agenda de São Paulo. O calendário permite escolher outra data. A data escolhida é aplicada ao selecionar **Salvar tarefa**.

**Leitura.** O menu das tarefas abertas permite vincular, trocar ou desvincular uma obra. Após a confirmação de `completeTask`, `TaskReading` oferece uma sessão opcional na lista e no foco. Uma falha nessa etapa mantém a tarefa concluída. [Contrato da Biblioteca](biblioteca.md#contrato)

**Dados e regras.** `tasks` usa `id`, `title`, `status`, `scheduled_on`, `scheduled_time`, `priority`, `effort_level`, `version` e vínculos. A RPC `ritmo_task` valida título não vazio de até 160 caracteres, datas e horários, prioridade e esforço. Avulsa nasce com prioridade. Tarefa de projeto nasce sem data e sem prioridade, depois é refinada. Tarefa já agendada mantém uma data. Atrasada pode ser reagendada para hoje ou depois e vira P0, preservada em futuras edições. Qualquer tarefa aberta pode ser cancelada, e apenas tarefas de hoje ou amanhã podem ser concluídas pela interface. Na edição, esforço nulo/omitido preserva o valor e zero limpa o campo. [RPC vigente](../../supabase/migrations/20261228000000_ritmo_task_effort.sql)

**Dependências e impactos.** Mutações usam versão esperada e o banco trata reenvios de criação, conclusão, cancelamento e movimento já aplicado. Edições impactam [pontuação](../BUSINESS_RULES.md#datas-e-pontuação), [agenda](agenda-pontuacao.md) e [estado do projeto](projetos.md). O fluxo de exclusão de concluídas está no [relatório por categoria](relatorio-categorias.md).

**Teste.** [test/tasks.test.mjs](../../test/tasks.test.mjs) cobre refino, pontos, P0, esforço, cancelamento, rejeição de versões antigas e isolamento. Na interface, crie em Entrada e Hoje, refine usando os atalhos e o calendário, teste prioridade e horário e confira os grupos e o resumo do dia.

# Hábitos e nota do dia

**Objetivo.** Registrar hábitos diários e comparar a nota do dia entre os dias em que cada hábito foi feito ou não.

**Fluxo e código.** [app/(workspace)/habits.tsx](<../../app/(workspace)/habits.tsx>) fornece `Habits` em Hoje e no painel Básico que funciona. `HabitDashboard` mostra oito dias, incluindo hoje, e permite abrir qualquer data válida até hoje. `createHabit` usa inserção idempotente. `ritmo_habit_snapshot` carrega dados do dia e, no painel, histórico e comparação. As RPCs `ritmo_set_habit_done` e `ritmo_set_day_rating` salvam alterações. [Migração](../../supabase/migrations/20261227232257_ritmo_habits.sql)

**Dados e regras.** `habits.id/title/started_on`, `habit_completions.habit_id/day` e `habit_day_ratings.day/rating`, todos restritos pela conta. Título não vazio de até 160 caracteres. Marcação válida a partir do início do hábito até hoje. Cada dia tem nota opcional de 1 a 5. Remover a nota exclui a linha. Hoje usa `today_only` nas escritas para detectar virada do dia. A comparação usa todos os dias avaliados entre início e data de referência, inclusive fora dos oito dias da grade.

**Dependências e impactos.** Usa `snapshot.today`, helpers de [agenda](../../app/agenda.mjs) e [Modal](<../../app/(workspace)/modal.tsx>). Mudanças de fuso, critérios de média ou escopo de histórico atingem Hoje e o painel. Os registros têm tabelas próprias e não pontuam tarefas.

Em [Avaliações de Treinos](treinos.md#avaliações-e-recuperação), selecione hábitos existentes como contexto de sono e hidratação do dia. A tela e a consulta esportiva consultam a marcação já registrada para a data do registro de recuperação.

**Teste.** [test/tasks.test.mjs](../../test/tasks.test.mjs) cobre marcação, notas, médias, datas, RLS e independência dos pontos. Na UI, crie um hábito, marque/desmarque Hoje, edite uma nota pelo painel e confira as médias e a contagem de dias avaliados.

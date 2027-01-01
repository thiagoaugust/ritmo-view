# Componentes e estilos

| Caminho | Símbolos e uso |
| --- | --- |
| [app/(workspace)/modal.tsx](<../app/(workspace)/modal.tsx>) | `Modal` compartilha `<dialog>`, título acessível e fechamento por botão/Escape. Respeita `busy` |
| [app/(workspace)/workspace.tsx](<../app/(workspace)/workspace.tsx>) | `Ritmo` alterna sessão e `Login`. `Workspace` monta a navegação e as telas, com `Brand` em ambas as interfaces |
| Mesmo arquivo | `TaskEditor`, `TaskEffortSelect`, `CategorySelect`, `CatalogEditor` e as funções internas `tasks`, `section` e `quickTaskForm` reaproveitam formulários e listas |
| Mesmo arquivo | `PeriodSummary`, `CompletionReport` e `PeriodTotals` compõem resumos. `CategoryReport` e `ProjectGrid` exibem listas agrupadas. `Milestones`, `MilestoneSection`, `MilestoneEditor` e `MilestoneSentiment` compõem os registros anuais |
| [app/(workspace)/habits.tsx](<../app/(workspace)/habits.tsx>) | `Habits` serve Hoje e o painel. `HabitDashboard` exibe histórico e comparação |
| [app/(workspace)/treinos/training.tsx](<../app/(workspace)/treinos/training.tsx>) | `Training` apresenta Visão geral e Calendário semanal ou mensal. `TrainingDetail` usa `Modal` para consultar a prescrição e registrar a execução |
| [training-schedule.tsx](<../app/(workspace)/treinos/training-schedule.tsx>) | Consulta paginada e lista de sessões compartilhadas por Hoje, Consultar data, Visão geral e Calendário, com ações para abrir o treino original |
| [TrainingProfile](<../app/(workspace)/treinos/training-profile.tsx>) e [TrainingPlanning](<../app/(workspace)/treinos/training-planning.tsx>) | Consulta de versões, edição de perfil e rascunho de planejamento com gravação e reversão |
| [training-calendar.ts](<../app/(workspace)/treinos/training-calendar.ts>) | Seleciona a regra aplicável ao dia e calcula os conflitos do calendário esportivo |
| [training-running.tsx](<../app/(workspace)/treinos/training-running.tsx>) | Formulário de prescrição e campos e detalhes de execução por corrida, bloco e repetição |
| [training-library.tsx](<../app/(workspace)/treinos/training-library.tsx>) e [training-strength.tsx](<../app/(workspace)/treinos/training-strength.tsx>) | Biblioteca, fichas, prescrições de musculação e fortalecimento, séries realizadas e histórico por exercício |
| [training-assessments.tsx](<../app/(workspace)/treinos/training-assessments.tsx>) | Atalho de recuperação na Visão geral, histórico paginado de Avaliações, formulários de recuperação e entrevista e decisões da entrevista |
| [training-evolution.tsx](<../app/(workspace)/treinos/training-evolution.tsx>) | Navegação semanal, totais e cobertura por modalidade, recuperação, resultados esportivos e histórico por exercício |
| [library.tsx](<../app/(workspace)/biblioteca/library.tsx>) e [library-forms.tsx](<../app/(workspace)/biblioteca/library-forms.tsx>) | Estante, detalhe e formulários de obras, ciclos, sessões e metas da Biblioteca. Usam `Modal`, `ProgressBar`, `ActionMenu` e `Loading` |
| [library-integrations.tsx](<../app/(workspace)/biblioteca/library-integrations.tsx>) | `TaskReading` vincula obras e registra sessões no shell. `ReadingAchievements` exibe conclusões anuais. Consultas paginadas em `library-data.ts` |
| [library-stats.tsx](<../app/(workspace)/biblioteca/library-stats.tsx>) | Metas, distribuição mensal, comparação anual e destaques. Os cálculos vêm de `library-model.ts` |
| [app/(workspace)/project-progress.tsx](<../app/(workspace)/project-progress.tsx>) | `ProjectProgress` renderiza a pista, legenda, tempo estimado e celebrações com o cálculo de [app/project-progress.ts](../app/project-progress.ts) |
| [app/design-tokens.css](../app/design-tokens.css) e [app/styles.css](../app/styles.css) | Temas, escalas e densidade em tokens. Shell, controles, listas, diálogos e relatórios em CSS global |
| [ui.tsx](<../app/(workspace)/ui.tsx>) e [ui-icon.tsx](<../app/(workspace)/ui-icon.tsx>) | Menu de ações com popover, indicador de progresso, estado de carregamento e ícones |
| [appearance-controls.tsx](<../app/(workspace)/appearance-controls.tsx>) | Atalho de tema e diálogo de aparência |

Para alterar um componente compartilhado, confira seus outros usos e preserve foco, rótulos, avisos por `role="status"` ou `role="alert"` e comportamento em telas estreitas. Consulte o [Design System](../DESIGN_SYSTEM.md).

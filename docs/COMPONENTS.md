# Componentes e estilos

| Caminho | Símbolos e uso |
| --- | --- |
| [app/(workspace)/modal.tsx](<../app/(workspace)/modal.tsx>) | `Modal` compartilha `<dialog>`, título acessível e fechamento por botão/Escape. Respeita `busy` |
| [app/(workspace)/workspace.tsx](<../app/(workspace)/workspace.tsx>) | `Ritmo` alterna sessão e `Login`. `Workspace` monta a navegação e as telas, com `Brand` em ambas as interfaces |
| Mesmo arquivo | `TaskEditor`, `TaskEffortSelect`, `CategorySelect`, `CatalogEditor` e as funções internas `tasks`, `section` e `quickTaskForm` reaproveitam formulários e listas |
| Mesmo arquivo | `PeriodSummary`, `CompletionReport` e `PeriodTotals` compõem resumos. `CategoryReport` e `ProjectGrid` exibem listas agrupadas. `Milestones`, `MilestoneSection`, `MilestoneEditor` e `MilestoneSentiment` compõem os registros anuais |
| [app/(workspace)/habits.tsx](<../app/(workspace)/habits.tsx>) | `Habits` serve Hoje e o painel. `HabitDashboard` exibe histórico e comparação |
| [app/(workspace)/project-progress.tsx](<../app/(workspace)/project-progress.tsx>) | `ProjectProgress` renderiza a pista, legenda e celebrações com o cálculo de [app/project-progress.ts](../app/project-progress.ts) |
| [app/styles.css](../app/styles.css) | Variáveis em `:root`, layout, estilos de controles, listas, diálogos, prioridades, projetos, relatórios e hábitos. Breakpoints em 900 e 700 px e tratamento de movimento reduzido |

Para alterar um componente compartilhado, confira seus outros usos e preserve foco, rótulos, avisos por `role="status"` ou `role="alert"` e comportamento em telas estreitas.

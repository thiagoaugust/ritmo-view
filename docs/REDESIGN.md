# Relatório do redesign do Ritmo

## Alterações

- A interface anterior combinava um único tema, títulos serifados grandes e cores específicas em listas, formulários e estados. O redesign usa Geist Sans, superfícies neutras, índigo para orientar ações, cores semânticas e dimensões compartilhadas. Dia, Noite e Automático funcionam desde a primeira pintura. Tema, densidade e fonte são guardados separadamente no navegador.
- O shell organiza Entrada, Hoje, Projetos, Hábitos, Treinos, Marcos e Feitos, Categorias e Planejamento. A navegação lateral é recolhível no desktop e abre por botão em telas estreitas. As configurações de aparência ficam no cabeçalho do workspace e também estão disponíveis no acesso.
- Hoje apresenta próxima tarefa, criação rápida, pontos, conclusões e esforço restante. O modo foco mostra uma tarefa de hoje por vez e usa a conclusão existente. Atrasadas, Amanhã e Entrada são recolhíveis. Hábitos, Treinos e Consultar data ficam na área de apoio.
- Cada linha destaca o título e usa metadados disponíveis, como prioridade, esforço, horário, categoria, projeto e pontos já registrados para a tarefa quando o evento está no snapshot. Ações como edição, refino, reagendamento, cancelamento, categorização, transferência e exclusão ficam no menu da linha.
- Semana, Mês e Ano combinam a tabela existente com barras de evolução dos pontos. O relatório por categoria apresenta esforço estimado conhecido. Histórico de hábitos, progresso da tartaruga, calendário de Treinos e registros anuais usam os mesmos tokens.
- As ações continuam usando os contratos de sessão, API e Supabase existentes. A preferência visual tem escopo de navegador. O layout prioriza uma ação por vez e mantém as listas contidas em monitores largos.

## Arquivos

| Área | Alterações |
| --- | --- |
| Fundação | [layout.tsx](../app/layout.tsx), [design-tokens.css](../app/design-tokens.css), [styles.css](../app/styles.css), [icon.svg](../app/icon.svg) e [fonte local](../app/fonts/OFL.txt) |
| Preferências | [appearance-preferences.ts](../app/appearance-preferences.ts) e [appearance-controls.tsx](<../app/(workspace)/appearance-controls.tsx>) |
| Componentes | [modal.tsx](<../app/(workspace)/modal.tsx>), [ui.tsx](<../app/(workspace)/ui.tsx>) e [ui-icon.tsx](<../app/(workspace)/ui-icon.tsx>) |
| Telas | [workspace.tsx](<../app/(workspace)/workspace.tsx>) e [training.tsx](<../app/(workspace)/treinos/training.tsx>) |
| Testes | [appearance.test.mjs](../test/appearance.test.mjs) cobre opções independentes, valores inválidos e armazenamento indisponível |
| Referências | [Design System](../DESIGN_SYSTEM.md), [índice](INDEX.md), [arquitetura](ARCHITECTURE.md), [componentes](COMPONENTS.md), fichas de [tarefas](features/tarefas.md), [agenda](features/agenda-pontuacao.md) e [relatório por categoria](features/relatorio-categorias.md), [changelog](CHANGELOG.md) |

## Validação

| Verificação | Resultado |
| --- | --- |
| Build de produção e TypeScript | `npm run build` e `npm run typecheck` passaram |
| Lint | ESLint com a configuração oficial do Next.js, aplicado a `app/` e ao teste de aparência. Zero erros e avisos. O repositório não tem script `lint` |
| Suíte Node e PGlite | `npm test -- "test/*.test.mjs"` passou com 59 testes, incluindo regras de tarefa, pontuação, permissões, importação e Treinos |
| Chrome | Com dados de teste isolados, verificou primeira pintura com JavaScript da aplicação bloqueado, alternância automática pelo sistema, persistência após recarregar, quatro tamanhos de fonte e três densidades |
| Interação | Validou Tab e Enter no menu da tarefa, Escape e retorno do foco no diálogo, conclusão pelo modo foco, criação rápida, consulta por data e navegação pelas telas |
| Responsividade | Validou ausência de rolagem horizontal da página Hoje entre 320 e 3.440 px, reflow equivalente a 200% em uma janela de 1.440 px e calendário em 320 px |
| Acessibilidade | Axe-core sem violações nas 22 combinações de telas, estados e temas avaliadas. Em 40 pares de tokens por tema, os menores contrastes foram 5,02:1 para texto e 3,28:1 para controles e gráficos |
| Capturas | Acesso, Hoje, Projetos, Categorias, Hábitos, Semana, Relatórios, Marcos e Feitos e Treinos em Dia e Noite, além de Hoje mobile, Modo foco e Aparência |

Referência de acessibilidade. [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

## Pendências de validação

A leitura manual com NVDA ou VoiceOver e a comparação em Safari e Firefox ficam pendentes. Os testes de interface usaram respostas isoladas para o Supabase. O roteiro `test:api` que grava um lote em uma conta remota ficou fora da validação, e os testes automatizados cobriram a rota HTTP e as migrações em ambiente local.

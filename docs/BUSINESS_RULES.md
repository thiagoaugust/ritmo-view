# Regras de negócio

## Datas e pontuação

- O banco define hoje em `America/Sao_Paulo`. Datas civis usam `YYYY-MM-DD` e o cliente formata em `pt-BR` com UTC para preservar o dia. Horário de tarefa depende de data.
- P1 a P4 rendem respectivamente 4, 3, 2 e 1 ponto base na conclusão. P0 rende 5 e vem do reagendamento de tarefa atrasada. Concluir tarefa de amanhã dá 1,5× na base e registra o evento em hoje.
- E1 a E8 acrescentam 1 a 8 pontos após o multiplicador. Sem estimativa, o bônus é zero. Tempos de E1 a E8 em ordem: 15 min, 30 min, 1 h, 2 h, 3 h, 4 h, 6 h e 8 h. O cálculo vigente é `ritmo_private.task_completion_half_points`. [Migração de esforço](../supabase/migrations/20261228000000_ritmo_task_effort.sql)
- Refinar uma tarefa sem data atribuindo a primeira data rende 1 ponto. Criar já com data, reagendar ou cancelar gera zero ponto. Os eventos usam unidades de meio ponto e são únicos por tarefa e tipo. Importação histórica registra a conclusão no dia informado, com a base sem multiplicador.

## Encerramento e exclusão

- Cancelar tarefa ou projeto preserva pontos e histórico. Excluir uma tarefa concluída apaga seus pontos. Excluir o projeto propaga a remoção às tarefas, aos seus pontos e aos marcos do projeto.
- As condições de encerramento, o efeito de engavetar e a data de conclusão estão em [Projetos](features/projetos.md). Para atribuição de categoria e restrição de exclusão, veja [Categorias](features/categorias.md).
- A comparação de notas de [Hábitos](features/habitos.md) e os registros de [Marcos e feitos](features/marcos-e-feitos.md) mantêm indicadores próprios. As visões de [agenda e pontuação](features/agenda-pontuacao.md) agregam apenas eventos de tarefas.

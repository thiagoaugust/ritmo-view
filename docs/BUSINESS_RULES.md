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

## Treinos

- Uma sessão nasce Planejada. Edição, início e reagendamento partem desse estado. Planejado e Em andamento podem passar para Não realizado ou Cancelado. Registrar ou corrigir a execução define Concluído ou Parcialmente concluído e preserva a prescrição. O dia efetivo é informado pelo usuário e deve ser de hoje ou anterior em `America/Sao_Paulo`. Valores ausentes ficam nulos e zero é um valor informado.
- Reagendado vem de um evento de reagendamento que permanece válido. A operação conserva UUID e estado. A agenda original e a anterior ficam no histórico.
- Desfazer é uma nova alteração e exige a versão atual e o último evento elegível da sessão. Uma execução registrada impede a reversão. Um vínculo dependente à sessão ativa impede desfazer sua criação. A reversão de criação retira a sessão da agenda e mantém o histórico acessível pelo UUID. O próprio evento de reversão encerra essa sequência de reversão.
- A corrida tem blocos ordenados. Seus resultados podem incluir apenas parte dos blocos e das repetições prescritas. O banco confere as posições e registra a versão da sessão usada na primeira execução. Correções preservam essa versão e a prescrição. As métricas podem ser omitidas e o zero informado é preservado.
- Na musculação e no fortalecimento, a sessão recebe uma cópia da ficha e mantém os UUIDs dos exercícios originais. Revisões da ficha ou do catálogo convivem com a prescrição histórica. Corrigir a execução atualiza as séries da prescrição correspondente. No fortalecimento, cada lado pode ter seu próprio resultado para o mesmo número de série.
- O número da série é único dentro de cada posição de exercício da sessão. Aquecimento e trabalho são tipos de série. Peso corporal, assistência, pesos livres, máquina e resistência de elástico são modos de carga distintos.

- O perfil vigente usa a maior data de início até o dia de São Paulo. Em caso de empate, vale a maior versão. Salvar um perfil cria uma versão completa e preserva as anteriores.
- A exceção de disponibilidade substitui a regra semanal na sua data. O calendário indica indisponibilidade, excesso de sessões ou duração, treino fora da janela e sobreposição de horários conhecidos. Preferências de descanso e modalidade aparecem como contexto.
- Um mesociclo fica dentro de um macrociclo, e um microciclo dentro de um mesociclo. O ciclo prioriza um objetivo ou modalidade e pode apontar para uma prova. Um treino vinculado deve estar ativo e ter a agenda dentro do ciclo. Para retirar o treino ou reagendá-lo para fora do ciclo, remova seu vínculo primeiro.
- A gravação de planejamento valida o lote inteiro antes de produzir uma versão visível. A reversão da última gravação cria uma versão que recupera o conjunto anterior se os vínculos daquele conjunto ainda forem válidos.
- Cada conta tem uma recuperação vigente por dia em São Paulo, inclusive nos dias sem treino. Editar cria uma versão completa. Nas escalas de 0 a 10, zero é um valor informado e campo vazio é ausência de informação. Use horas para sono, bpm para FC de repouso e milissegundos para HRV.
- Uma entrevista conserva seu UUID e a ordem das respostas. Cada decisão aponta para a versão avaliada e guarda uma justificativa. Ajustes e decisão são gravados juntos. A reversão de cada ajuste segue a versão e a elegibilidade do evento original.

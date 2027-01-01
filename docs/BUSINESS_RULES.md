# Regras de negócio

## Datas e pontuação

- O banco define hoje em `America/Sao_Paulo`. Datas civis usam `YYYY-MM-DD` e o cliente formata em `pt-BR` com UTC para preservar o dia. Horário de tarefa depende de data.
- P1 a P4 rendem respectivamente 40, 30, 20 e 10 pontos base na conclusão. P0 rende 50 e vem do reagendamento de tarefa atrasada.
- E1 a E8 somam 1 a 8 pontos. Sem estimativa, o bônus é zero. Os tempos estimados são, em ordem, 15 min, 30 min, 1 h, 2 h, 3 h, 4 h, 6 h e 8 h. Concluir uma tarefa de amanhã soma 1 ponto e registra o evento em hoje. A soma dos bônus fica abaixo dos 10 pontos entre prioridades vizinhas. [Migração de pontuação](../supabase/migrations/20261229000000_ritmo_task_scoring.sql)
- Refinar uma tarefa sem data atribuindo a primeira data rende 1 ponto. Criar já com data, reagendar ou cancelar gera zero ponto. Os eventos usam unidades de meio ponto e são únicos por tarefa e tipo. Importação histórica registra a conclusão no dia informado com pontos de prioridade e esforço. Eventos já registrados conservam a pontuação original.

## Encerramento e exclusão

- Cancelar tarefa ou projeto preserva pontos e histórico. Excluir uma tarefa concluída apaga seus pontos. Excluir o projeto propaga a remoção às tarefas, aos seus pontos e aos marcos do projeto.
- As condições de encerramento, o efeito de engavetar e a data de conclusão estão em [Projetos](features/projetos.md). Para atribuição de categoria e restrição de exclusão, veja [Categorias](features/categorias.md).
- A comparação de notas de [Hábitos](features/habitos.md) e os registros de [Marcos e feitos](features/marcos-e-feitos.md) mantêm indicadores próprios. As visões de [agenda e pontuação](features/agenda-pontuacao.md) agregam apenas eventos de tarefas.

## Biblioteca

- A estante usa o último ciclo criado de cada obra. Releitura cria outro ciclo, com posição, avaliação e anotações próprias.
- O histórico usa o ano da conclusão, inclusive para uma leitura iniciada no ano anterior. Conclusão com apenas o ano integra aquele período. Conclusão sem ano aparece na trajetória e no acumulado.
- Obras distintas usam o UUID da obra. Leituras concluídas usam o UUID de cada ciclo com status `completed`. Arquivar retira a obra da estante e mantém os dois totais. Excluir definitivamente remove a obra e seus ciclos. [Biblioteca](features/biblioteca.md)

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
- No calendário esportivo, uma tarefa aberta com horário representa um ponto no próprio dia. Há coincidência quando esse ponto é igual ao início de um treino ou está antes do seu fim previsto, após o início. Tarefas sem horário e treinos cancelados ou não realizados ficam fora desse aviso.
- A exclusão de projeto remove seu vínculo dos objetivos esportivos em todas as versões e preserva a agenda e o histórico dos treinos. As marcações de sono e hidratação vêm dos hábitos do dia. Gravar recuperação guarda as medidas esportivas e os vínculos escolhidos naquele dia.

### Evolução semanal

- A semana começa na segunda-feira. A aderência conta cada UUID uma vez pela data planejada vigente. Exclui sessões canceladas ou retiradas. Agendas futuras entram quando a sessão já tem desfecho. A proporção divide concluídas por elegíveis e apresenta parciais separadamente. A frequência inclui as duas formas de execução pela data efetiva.
- A carga interna de cada sessão é duração efetiva em minutos × PSE realizada. O total da semana e a distribuição por modalidade somam as sessões com ambos os campos. Duração e PSE usam suas próprias amostras, e o total exibe a cobertura. Um zero registrado entra na amostra. Correções substituem os valores vigentes. A recuperação usa o registro vigente por dia, com médias de fadiga física e disposição e os relatos regionais.
- Sessões intensas têm PSE realizada a partir de 7. A análise mostra o intervalo entre inícios consecutivos na semana e também entre inícios consecutivos de estímulos intensos identificados nos membros inferiores. A identificação usa corrida ou região/grupo descrito na prescrição da série com resultado. O intervalo usa horas em São Paulo quando ambos os horários existem e dias civis nos demais casos.
- A quilometragem soma a distância geral registrada. Pace e FC são médias por corrida com dados. O pace em s/km usa o valor informado ou, quando ausente, o tempo geral dividido pela distância positiva. A comparação usa a faixa prescrita para o bloco e o pace do bloco ou da repetição. Para tempo em zonas, priorize o registro geral, seguido pelo bloco ou por suas repetições quando o nível agregado estiver ausente.
- A série de longões e a eficiência abrangem oito semanas até o fim da semana selecionada. A eficiência usa distância em metros ÷ batimentos estimados pela FC média e o tempo. Compare ao menos duas corridas concluídas do mesmo tipo, entre regenerativo, leve, moderado e longão, com distância, tempo e FC positivos e subida registrada. As faixas têm 10 minutos de duração e 10 metros de subida por quilômetro. Os recordes usam a maior distância concluída e o menor tempo nos resultados gerais de 1, 5, 10, 21,0975 ou 42,195 km registrados exatamente nessas distâncias, até o fim da semana selecionada.
- Na musculação, o volume de carga soma carga × repetições registradas nas séries de trabalho com pesos livres ou máquina, inclusive séries parciais. Exercício, modo e unidade definem subtotais próprios. Séries de trabalho concluídas ou com repetições informadas entram na frequência por grupo, que conta sessões distintas e separa os nomes dos grupos prescritos por vírgula, ponto e vírgula ou quebra de linha. A 1RM estimada usa Epley, carga × (1 + repetições/30), em série de trabalho concluída com peso livre, carga positiva, 2 a 10 repetições e RIR zero. Uma repetição nessa condição usa a própria carga.
- No fortalecimento, o volume regional soma repetições, duração, isometrias e contatos registrados. A frequência conta sessões distintas com série concluída ou algum desses resultados por região. O histórico mantém lados, resistências, unidades e notas por série, com dificuldade numérica da prescrição identificada como prevista. As observações de execução podem relatar dificuldades encontradas.

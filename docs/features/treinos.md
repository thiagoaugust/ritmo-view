# Treinos

O núcleo do módulo cobre Corrida (`running`), Musculação (`strength`) e Fortalecimento para corrida (`running_strength`). A sessão guarda a prescrição e tem UUID próprio. A execução é registrada separadamente e usa o UUID da sessão. Duas sessões da mesma conta podem compartilhar data e horário.

## Interface

Abra **Treinos** na navegação ou acesse `/treinos` com a conta do Ritmo. A Visão geral lista os treinos de hoje e a próxima sessão planejada ou em andamento. Para a próxima sessão, contam treinos futuros e treinos de hoje com horário a partir do momento da consulta ou sem horário. O Calendário alterna entre a semana de segunda a domingo e o mês civil. O filtro de modalidade vale para as duas áreas.

Em **Detalhes**, confira a prescrição, a execução e a agenda anterior de um treino reagendado. Use **Registrar execução** ou **Corrigir execução** para informar o resultado e a data efetiva. Horário, duração, PSE e observações são opcionais. O campo vazio fica ausente e zero é registrado. A gravação preserva a prescrição.

As consultas usam o dia de São Paulo e são renovadas ao voltar à aba, a cada minuto com a aba visível, ao usar **Atualizar treinos** e depois de salvar uma execução. Os resultados ficam em memória enquanto a rota está aberta.

### Integrações com a agenda

Em **Hoje** ou **Consultar data**, use **Detalhes** em **Treinos agendados**. O link `/treinos?session=<UUID>` abre a prescrição e a execução originais. Se a consulta esportiva falhar, as tarefas continuam disponíveis e a lista de treinos oferece uma nova tentativa.

No **Calendário** esportivo, as tarefas abertas agendadas aparecem no seu dia, exceto as de projetos engavetados. A tarefa com hora marca um ponto no dia. O calendário avisa se esse ponto coincide com o início de um treino ou cai dentro da duração prevista. Os avisos consideram todas as modalidades e excluem treinos cancelados ou não realizados.

## Corrida estruturada

Use **Nova corrida** para escolher o tipo e prescrever os blocos na ordem em que devem ser feitos. Use **Subir bloco** para mudar a ordem. Em uma corrida planejada, **Editar prescrição** permite revisar essa sequência. As corridas criadas antes da migração podem receber tipo e blocos enquanto estiverem planejadas. Em **Planejamento**, vincule o treino a um ciclo com a prova e o objetivo correspondentes.

Na execução, abra **Resultado geral da corrida** ou um bloco para informar as métricas disponíveis. Em um bloco repetido, escolha os números das repetições realizadas. Se fez apenas parte do treino, selecione **Parcialmente concluído**. Os detalhes mostram a prescrição, a versão usada e os resultados gerais, de bloco e de repetição. Campos de métrica vazios ficam ausentes e um zero informado continua visível.

O terminal usa as mesmas tabelas e ações. Consulte os [campos da prescrição e da execução](../API.md#corrida-estruturada).

## Biblioteca e musculação

Em **Biblioteca**, cadastre um exercício e marque as modalidades às quais ele se aplica. Para montar uma **Ficha de musculação**, escolha exercícios da biblioteca, ajuste a ordem e preencha os parâmetros de cada um. Use **Nova musculação** para prescrever diretamente ou copiar a versão vigente de uma ficha. A sessão guarda seus próprios parâmetros e o UUID dos exercícios, inclusive depois que a ficha ou o nome do exercício mudar.

Em **Registrar execução**, abra cada exercício e adicione as séries realizadas. Informe o número e o tipo, aquecimento ou trabalho, e marque a conclusão por série. Informe carga, assistência ou resistência no modo e unidade correspondentes. A execução pode ter séries extras de aquecimento e séries de trabalho parciais. Para consultar as séries e a prescrição usada, abra **Histórico de séries** no exercício da biblioteca.

Os campos e operações estão no [contrato de biblioteca e musculação](../API.md#biblioteca-e-musculação).

### Galeria de revisão dos exercícios

Abra [a galeria](../../public/exercises-preview.html) diretamente no navegador ou acesse `/exercises-preview.html` com o Next.js em execução. Busque pelo nome em português ou inglês, alterne o tema e pause as animações se precisar observar as posições sem movimento. O botão **Aprovar** registra a decisão no navegador.

O [catálogo de mídia](../../public/exercises.json) lista os 13 exercícios e aponta para os GIFs em `/assets/exercises/`. Um registro com `image: null` e `validated: false` documenta uma pendência e aponta para uma alternativa. Ao atualizar o catálogo, sincronize o bloco JSON embutido no HTML, usado também quando a página é aberta como arquivo local.

Os 11 GIFs entregues somam 3.932.007 bytes. Dez têm múltiplos quadros em loop. A prancha lateral usa um quadro estático, conforme o critério para isometrias. A elevação de panturrilha usa uma cadeira para equilíbrio. A remada invertida mostra três poses em sequência e o retorno. O GIF de paralelas conserva o crédito sobreposto da fonte.

| Fonte | Imagens e condições |
| --- | --- |
| [stickfit](https://github.com/hammaadworks/stickfit/blob/main/LICENSE-ANIMATIONS.md) | Barra fixa, canoinha, panturrilha, flexão, ponte e prancha frontal. CC BY 4.0 com crédito a Hammaad. |
| [SportsReflector](https://sportsreflector.com/animations/bw-dip) | Paralelas. CC BY 4.0 com crédito e indicação de recorte e conversão para GIF. |
| [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Bodyweight_Squats.gif) | Agachamento livre de Danielflefil. O GIF otimizado mantém a CC BY-SA 4.0 e indica as alterações. |
| [Workout Guide](https://bryllim.github.io/workout-guide/exercises/inverted-row/) | Remada invertida por Bryl Lim, com um quadro derivado de Everkinetic. O GIF montado mantém a CC BY-SA 4.0. |
| [Open Exercise Illustrations](https://github.com/hitmanrepo/open-exercise-illustrations#license) | Prancha lateral, ilustração estática convertida para GIF sob CC0 1.0. |
| [DVIDS](https://www.dvidshub.net/about/copyright) | Afundo reverso de Capt. Matthew Holfinger. Obra indicada como domínio público nos EUA, com crédito e aviso de ausência de endosso no catálogo e na galeria. |

As pendências são **agachamento búlgaro sem carga**, com opção [3D sob licença comercial](https://www.exerciseanimatic.com/product-page/bulgarian-split-squat-left-bodyweight-side-view) ou uma [ilustração estática CC BY-SA 4.0](https://wger.de/en/exercise/988/view/base), e **elevação dos braços em W de bruços**, com [vídeo oficial de referência](https://www.youtube.com/watch?v=t4k4KfQYK84) e [fotos no manual oficial](https://www.moore.army.mil/tenant/wtc/content/pdf/FM%207-22.pdf#page=118). Para incluir esses movimentos em GIF com o ciclo completo, use um original com download e redistribuição autorizados ou faça uma gravação própria.

Afundo reverso e agachamento livre são os arquivos mais pesados. Para uso móvel futuro, mantenha os GIFs como alternativa e teste MP4 em loop para as filmagens ou WebP animado para as ilustrações, preservando os créditos e as licenças. A galeria carrega imagens sob demanda.

## Fortalecimento para corrida

Na **Biblioteca**, marque **Musculação** e **Fortalecimento para corrida** no mesmo exercício quando ele se aplicar às duas modalidades. Use os campos de categorias para registrar a região ou o tipo de estímulo. Crie uma **Ficha de fortalecimento** ou escolha os exercícios diretamente em **Novo fortalecimento**.

Na prescrição, informe os parâmetros do exercício, como objetivo funcional, região corporal, duração, tempo de isometria, resistência, lateralidade e dificuldade. Use o filtro **Fortalecimento para corrida** na Visão geral ou no Calendário para abrir o treino.

Ao registrar a execução, use o mesmo número de série com **Esquerdo** e **Direito** para guardar resultados separados. Preencha a duração, a isometria, a resistência e os contatos pliométricos quando houver dados. O **Histórico de séries** reúne as duas modalidades e mostra a versão da prescrição usada em cada treino. Os campos e códigos estão no [contrato de fortalecimento](../API.md#fortalecimento-para-corrida).

## Perfil, planejamento e disponibilidade

- Em **Perfil esportivo**, salve uma nova versão com a data de vigência. Consulte uma versão anterior pelo número, ou abra o perfil vigente. Para editar, parta da versão mais recente. Os campos registram dados pessoais e parâmetros de corrida, musculação e fortalecimento. Os grupos Recordes, Zonas e Cargas de referência aceitam linhas estruturadas. Pace usa segundos por quilômetro.
- Em **Planejamento**, inclua regras de disponibilidade, objetivos, provas, ciclos e vínculos em um rascunho. Crie os ciclos superiores antes de selecioná-los como pai. Para vincular um treino existente, selecione seu dia, o treino e o ciclo que contém essa data. Use **Salvar planejamento** para gravar o conjunto e **Desfazer última gravação** para recuperar a versão anterior quando os vínculos ainda forem válidos.
- Ao editar um objetivo, escolha um **Projeto (opcional)** da sua conta. Excluir o projeto remove o vínculo e preserva o objetivo, as provas, as sessões e os resultados esportivos.
- Cadastre uma janela por dia da semana. Uma exceção substitui toda a regra recorrente no dia indicado. Marque **Dia indisponível** para bloquear a disponibilidade e **Preferir descanso** para indicar uma preferência. A duração máxima é a soma prevista no dia. O calendário apresenta as janelas, as preferências, as provas e o ciclo dos treinos vinculados. Os avisos usam os treinos de todas as modalidades daquele dia, inclusive com filtro ativo. A sobreposição exige horários e durações positivas conhecidos. Sessões canceladas ou não realizadas ficam fora dos avisos.

## Avaliações e recuperação

Na **Visão geral**, use **Registrar recuperação** para lançar ou corrigir os dados de um dia, mesmo sem treino. Informe sono, disposição, fadiga, estresse, motivação, dores, sintomas e medições disponíveis. As listas por região permitem registrar intensidades separadas.

Em **Hábitos do dia**, selecione os hábitos de sono e hidratação que deseja associar a esse registro. A tela lê a marcação existente na data selecionada e distingue um dia sem marcação de um dia anterior ao início do hábito. Horas de sono e as demais medidas esportivas são registradas nos campos de recuperação.

Em **Avaliações**, filtre o histórico por período e abra um registro para editar. Em **Nova entrevista**, informe tipo, data e horário, acrescente perguntas e respostas e vincule sessões pela data planejada. Depois de salvar, reabra a entrevista para consultar suas decisões ou registrar a justificativa para manter o plano. Ajustes de treino justificados e reversões usam o [contrato de avaliações](../API.md#recuperação-entrevistas-e-decisões).

## Evolução

Abra **Evolução**, navegue por semana e use o filtro de modalidade. A área apresenta frequência, aderência, duração, PSE, carga interna e cobertura. A distribuição integrada e a recuperação abrangem as três modalidades. Em cada execução, **Detalhes** abre o treino original.

Nos painéis de modalidade, consulte distância, zonas, comparação de pace, longões, eficiência e recordes da corrida, volume de carga e séries por grupo na musculação e resultados por região no fortalecimento. Abra um exercício com séries na semana para consultar carga, resistência, repetições, RIR, isometria, contatos e registros por lado conforme os campos disponíveis. **Histórico completo** usa o mesmo histórico paginado da Biblioteca. [Regras e unidades](../BUSINESS_RULES.md#evolução-semanal).

## Consultas

- Consulte `training_sessions` por `id` ou por intervalo de `scheduled_on`. Filtre por `modality` para restringir o calendário. Consulte `training_executions` por `session_id` ou por intervalo de `performed_on` para buscar resultados.
- `ritmo_training_history(session_id)` lista os eventos da própria conta em ordem de versão. A data original vem de `scheduled_on_after` no evento `create`. Para o rótulo Reagendado, use o último evento com `is_effective_reschedule = true` e leia `scheduled_on_before` e `scheduled_time_before` para exibir a agenda anterior. `undoes_operation_id` identifica o evento desfeito.
- `ritmo_training_context` reúne perfil vigente, planejamento, recuperação e treinos com resultados resumidos por intervalo. As consultas de recuperação e entrevistas também permitem abrir uma versão e paginar o histórico. Veja os [argumentos de avaliações](../API.md#recuperação-entrevistas-e-decisões).
- Use a sessão da conta e a chave publicável. Consulte os [argumentos das RPCs](../API.md#treinos) e as [permissões do banco](../DATABASE.md#permissões).

## Terminal do Codex

No checkout do Ritmo, use `$treinador-pessoal` para conduzir entrevistas, prescrever nas três modalidades e registrar decisões. O Codex lê as sessões e a recuperação pelo terminal, faz uma pergunta por vez e verifica o resultado após gravar na mesma conta usada pela interface. [Skill treinador-pessoal](../../.agents/skills/treinador-pessoal/SKILL.md).

Use Node.js 22 e `scripts/ritmo.mjs` da skill `ritmo` instalada. Na configuração carregada pelo terminal e pelo frontend, aponte `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` para a mesma instalação. Use a mesma conta no navegador e em `RITMO_EMAIL` e `RITMO_PASSWORD`, em `RITMO_TEST_EMAIL` e `RITMO_TEST_PASSWORD` ou via `RITMO_ACCESS_TOKEN`. Os nomes abaixo são exemplos de arquivos.

```powershell
node --env-file="<arquivo-de-ambiente>" "<skill-ritmo>/scripts/ritmo.mjs" rpc ritmo_training "<operacao.json>"
node --env-file="<arquivo-de-ambiente>" "<skill-ritmo>/scripts/ritmo.mjs" rest GET "training_sessions?scheduled_on=eq.2026-12-28&select=id,name,modality,status,version"
node --env-file="<arquivo-de-ambiente>" "<skill-ritmo>/scripts/ritmo.mjs" rest GET "training_executions?session_id=eq.00000000-0000-4000-8000-000000000001"
node --env-file="<arquivo-de-ambiente>" "<skill-ritmo>/scripts/ritmo.mjs" rpc ritmo_training_history "<consulta.json>"
node --env-file="<arquivo-de-ambiente>" "<skill-ritmo>/scripts/ritmo.mjs" rpc ritmo_training_profile "<versao.json>"
node --env-file="<arquivo-de-ambiente>" "<skill-ritmo>/scripts/ritmo.mjs" rpc ritmo_save_training_profile "<perfil.json>"
node --env-file="<arquivo-de-ambiente>" "<skill-ritmo>/scripts/ritmo.mjs" rpc ritmo_training_plan
node --env-file="<arquivo-de-ambiente>" "<skill-ritmo>/scripts/ritmo.mjs" rpc ritmo_save_training_plan "<planejamento.json>"
node --env-file="<arquivo-de-ambiente>" "<skill-ritmo>/scripts/ritmo.mjs" rpc ritmo_training_context "<intervalo.json>"
node --env-file="<arquivo-de-ambiente>" "<skill-ritmo>/scripts/ritmo.mjs" rpc ritmo_save_training_assessment "<avaliacao.json>"
```

Em `operacao.json`, informe os argumentos de [Treinos](../API.md#treinos) com `origin: "codex"`. A consulta do histórico recebe um objeto com `session_id`. Para desfazer, leia a versão vigente e informe `action: "undo"`, um novo `operation_id` e o `undo_operation_id` do evento elegível. Em falha de confirmação, mantenha os argumentos e o UUID para reenvio.

Para consultar o perfil vigente, execute `ritmo_training_profile` sem arquivo. Para o histórico, informe `{"profile_version": 1}`. Para salvar o planejamento, use o retorno de `ritmo_training_plan` como base, preserve os UUIDs e envie as cinco coleções em `data`. Use `version` como `expected_version`. Os argumentos e as unidades estão no [contrato de perfil e planejamento](../API.md#perfil-e-planejamento).

Para consultar evolução, use o mesmo comando `rpc ritmo_training_context` e envie `{"metrics_week":"2026-12-28","metrics_modality":null}` em `intervalo.json`. O resultado tem os totais e as coberturas da interface. A consulta depende da migração de métricas. [Argumentos e retorno](../API.md#evolução-e-métricas).

Para consultar os vínculos e as marcações de um dia fictício, envie `{"start_on":"2026-12-28","end_on":"2026-12-28"}`. Leia `goals[].project_id` e `recovery[].habit_context`. Para conferir o treino aberto da agenda, use o UUID do link em `training_sessions` e `training_executions`. [Integrações no contrato](../API.md#perfil-e-planejamento).

O script instalado precisa permitir `ritmo_training_context`, `ritmo_save_training_assessment`, `ritmo_strength_history` e `ritmo_save_strength_catalog`. Para conferência no terminal, permita somente `GET` em `training_exercises`, `training_strength_templates`, `training_strength_prescriptions`, `training_strength_items`, `training_strength_sets`, `training_recovery_current`, `training_recovery`, `training_interviews_current`, `training_interviews`, `training_interview_sessions`, `training_decisions` e `training_decision_changes`. Use a migração de 4A no ambiente configurado antes de operar avaliações. [Fluxo de registro, conflito e reversão](../../.agents/skills/treinador-pessoal/references/contrato-ritmo.md).

## Verificação

`npm.cmd test -- test/tasks.test.mjs test/training-calendar.test.mjs` aplica as migrações no PGlite e verifica o calendário, as três modalidades, as versões e a recuperação diária. Os testes de integração conferem a exclusão do vínculo ao projeto, a preservação esportiva, a leitura das marcações e o isolamento entre contas. Para o aceite da interface, use um ambiente de teste com as migrações aplicadas e os cenários do [plano de Treinos](../PLANO-TREINOS.md).

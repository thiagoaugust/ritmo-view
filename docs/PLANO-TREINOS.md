# Plano de implementação de Treinos

Treinos é um módulo pessoal do Ritmo para planejar e registrar **Corrida**, **Musculação** e **Fortalecimento para corrida**. O Supabase do Ritmo é a fonte única dos dados. O frontend armazena e apresenta os registros. O Codex conduz as entrevistas, interpreta os dados e prescreve pelo terminal com a skill `treinador-pessoal`. O Ritmo segue sem chatbot e sem integração com APIs de LLM.

## Como iniciar uma sessão

1. Escolha uma sessão na tabela e verifique suas dependências no [registro de retomada](#registro-de-retomada). Uma fase pode ocupar mais de uma conversa.
2. Abra `AGENTS.md`, as [regras comuns](#regras-comuns), a seção da sessão escolhida e as referências que ela cita. Para localizar as seções com suas linhas, use `rg -n '^## ' docs/PLANO-TREINOS.md`. Leia o restante sob demanda.
3. Use o estado do checkout e os contratos já publicados como referência. Se uma dependência estiver incompleta, registre o bloqueio e o resultado das verificações que conseguiu fazer.
4. Marque os itens verificados, preencha a retomada com as mudanças e os resultados e encerre a sessão. Abra outra conversa para a próxima.

Use este prompt em uma nova conversa.

> Execute somente a sessão 1A de `docs/PLANO-TREINOS.md`. Leia `AGENTS.md`, as regras comuns, o registro de retomada e a seção 1A. Atualize o checklist com as verificações e deixe a retomada no arquivo ao encerrar.

| Fase | Sessão | Entrega | Depende de |
| --- | --- | --- | --- |
| 1 | [1A](#1a--banco-e-contrato-base) | Banco e contrato base | — |
| 1 | [1B](#1b--frontend-e-acesso-do-codex) | Frontend e acesso do Codex | 1A |
| 2 | [2A](#2a--perfil-disponibilidade-e-ciclos) | Perfil, disponibilidade e ciclos | 1B |
| 2 | [2B](#2b--corrida-estruturada) | Corrida estruturada | 2A |
| 3 | [3A](#3a--biblioteca-e-musculação) | Biblioteca e musculação | 2A |
| 3 | [3B](#3b--fortalecimento-específico) | Fortalecimento específico | 3A |
| 4 | [4A](#4a--recuperação-entrevistas-e-decisões) | Recuperação, entrevistas e decisões | 2B, 3B |
| 4 | [4B](#4b--skill-treinador-pessoal) | Skill `treinador-pessoal` | 4A |
| 5 | [5A](#5a--evolução-e-métricas) | Evolução e métricas | 4A |
| 5 | [5B](#5b--integrações-e-aceite-final) | Integrações e aceite final | 4B, 5A |

As sessões compartilham arquivos de migração, testes e documentação. Use a ordem da tabela ao trabalhar no mesmo checkout. O documento registra o plano para revisão. A execução de cada sessão começa quando o usuário a solicitar.

## Diagnóstico do checkout

| Área | Constatação e referência |
| --- | --- |
| Frontend | Next.js 16.5.3 App Router, React 19.3.1 e TypeScript. `app/(workspace)/layout.tsx` monta `Ritmo` e `Workspace`. As visões de `/` usam estado React. `/marcos-e-feitos` usa uma rota própria no mesmo layout. [Arquitetura](ARCHITECTURE.md) |
| Interface | CSS global com variáveis, listas, formulários, pontos de quebra e foco visível. `Modal`, `Habits` e `ProjectProgress` já existem. [Componentes](COMPONENTS.md) |
| Estado e persistência | Snapshot `ritmo_snapshot` e consultas específicas no cliente. O cache de pontuação usa memória e `sessionStorage`. Os registros da aplicação são persistidos no Supabase, sem `localStorage` ou IndexedDB como fonte de dados de domínio. [Banco](DATABASE.md) |
| Backend, APIs e acesso | Supabase Auth por e-mail e senha, PostgreSQL, RLS e PostgREST. A interface usa o SDK. O Next.js expõe `POST /api/tasks` para importação e `GET /api/health`. O menu da conta oferece saída e a instalação é configurada pelo ambiente. [Autenticação](features/autenticacao.md), [API](API.md), [Dependências](DEPENDENCIES.md) |
| Recursos existentes | Hoje reúne tarefas e hábitos. Consultar data apresenta tarefas agendadas. Semana, Mês e Ano são relatórios de pontos com utilitários de data reaproveitáveis. Projetos organizam tarefas e marcos. Hábitos guardam marcações diárias e notas. [Tarefas](features/tarefas.md), [Agenda e pontuação](features/agenda-pontuacao.md), [Projetos](features/projetos.md), [Hábitos](features/habitos.md) |
| Testes e ferramentas | `node:test`, PGlite, checagem de tipos e build na CI. A skill `ritmo`, instalada no ambiente, usa `ritmo.mjs` em Node 22 com autenticação na mesma instalação Supabase. A conexão real entre Codex e frontend será verificada em 1B. [Convenções](CONVENTIONS.md), [Deploy e saúde](features/deploy-saude.md) |

## Regras comuns

- **Arquitetura.** Conservar o shell, a conta e o Supabase existentes. O módulo usa consultas próprias por data, ID e período. `ritmo_snapshot` continua atendendo aos dados de tarefas. Implementar as telas dentro da rota `/treinos`, com filtros de modalidade nas áreas comuns.
- **Persistência.** Usar colunas tipadas para IDs, vínculos, estados, datas e valores consultáveis. Reservar JSONB validado para estruturas variáveis, como respostas e zonas. Um registro referenciado em outra área mantém o mesmo UUID. A UI e o Codex usam as mesmas operações de domínio.
- **Integridade.** Derivar o proprietário de `auth.uid()`. Usar RLS, vínculos que conferem a conta e permissões mínimas. Validar limites, unidades, estados e referências no banco. Nas RPCs privilegiadas, usar `search_path` vazio e validar o proprietário explicitamente. Gravar mudanças compostas e seus eventos em uma transação. Usar versão esperada e UUID da operação para detectar concorrência e reenvios.
- **Datas e histórico.** Usar `America/Sao_Paulo` para o dia da agenda. Prescrição tem data e hora opcional. Execução tem data efetiva e hora quando conhecida. Eventos de alteração usam timestamp com fuso. Preservar o planejado associado ao executado. Campo ausente representa dado indisponível. Zero representa um valor informado.
- **Privacidade.** Usar sessão da conta e chave publicável. Credenciais ficam no ambiente, sem chave de serviço no frontend ou no script. Consultas retornam o mínimo de perfil e saúde necessário. Evitar cópias sensíveis em cache persistente, logs, exemplos, histórico de comandos e artefatos de CI. Verificações de gravação usam ambiente de teste com dados fictícios.
- **Documentação e checks.** Colocar o resumo operacional em `docs/features/treinos.md` e atualizar as referências afetadas em `ARCHITECTURE.md`, `DATABASE.md`, `API.md`, `BUSINESS_RULES.md`, `CHANGELOG.md` e `README.md` conforme a entrega. Seguir o guia do Next em `node_modules/next/dist/docs/` antes de editar código. Rodar os testes pertinentes e registrar comando e resultado na retomada. O aceite final inclui `npm.cmd test`, `npm.cmd run typecheck` e `npm.cmd run build`.

## 1A — Banco e contrato base

Consulte [Banco](DATABASE.md), [API](API.md), `supabase/migrations/20261228000000_ritmo_task_effort.sql` e `test/tasks.test.mjs`.

- [x] Criar migração do núcleo esportivo. Sessão com UUID, modalidade, nome, data, horário opcional, duração e PSE previstas, objetivo, status, observações, orientações, justificativa, origem, criação, atualização e versão. O vínculo a ciclo entra em 2A. Permitir mais de uma sessão no mesmo dia.
- [x] Separar a execução da prescrição. Gravar data e hora efetivas, duração, PSE e observações realizadas na execução vinculada.
- [x] Implementar estados Planejado, Em andamento, Concluído, Parcialmente concluído, Não realizado e Cancelado. Reagendado é um rótulo derivado de evento, com data original e anterior recuperáveis e UUID preservado.
- [x] Expor leitura e as escritas iniciais. Registrar alvo, origem declarada, horário, motivo, versões e dados suficientes para reverter as mudanças. Desfazer gera outro evento e falha se sobrescrever execução, versão posterior ou vínculo dependente. Limitar a exposição de dados sensíveis no histórico.
- [x] Exercitar o SQL com PGlite seguindo a estrutura atual. Cobrir isolamento entre duas contas, bloqueio de anônimo, vínculo inválido, versões divergentes, reenvio idempotente, rollback e reversão. Atualizar a sequência de migrações exercitada pelo teste de tarefas.

### Aceite de 1A

Duas sessões coexistem na mesma data. Registrar execução preserva a prescrição. Reagendar, repetir a requisição e desfazer preservam o ID e o histórico. A segunda conta e o papel anônimo ficam sem acesso.

## 1B — Frontend e acesso do Codex

Consulte [Arquitetura](ARCHITECTURE.md), [Componentes](COMPONENTS.md), `app/(workspace)/workspace.tsx` e a skill instalada `ritmo`.

- [x] Criar `app/(workspace)/treinos/page.tsx` e os componentes do módulo. Adicionar Treinos na navegação principal com seleção, navegação direta e retorno às visões de `/`. Reaproveitar sessão, CSS, `Modal`, feedback e utilitários de `app/agenda.mjs`.
- [x] Entregar Visão geral com hoje e próxima sessão, e Calendário semanal com passado, futuro e filtros de modalidade. O detalhe reúne prescrição e execução. Tratar carregamento, ausência de registros, erro e atualização depois de gravações externas.
- [x] Reutilizar `ritmo.mjs` da skill `ritmo` com as RPCs de Treinos na lista de permissões. Esse script fica na skill instalada, fora do checkout. A pasta `scripts/` da raiz é ignorada pelo Git. Documentar o caminho de uso e os contratos em `docs/features/treinos.md` e nas referências pertinentes. O [catálogo de operações](#catálogo-de-operações-do-codex) tem os nomes para a skill.
- [x] Validar que o terminal e o frontend de teste apontam para a mesma instalação e a mesma conta. Conferir navegação direta, teclado, telas estreitas, saída, estados vazios e atualizações vindas do terminal.

### Aceite da fase 1

Criar duas sessões para o mesmo dia pelo Codex e vê-las no frontend. Registrar execução na interface, consultá-la no terminal e desfazer uma alteração elegível. Testar com dados fictícios. Registrar se a integração real ficou bloqueada e por quê.

## 2A — Perfil, disponibilidade e ciclos

Consulte `docs/features/treinos.md`, [Banco](DATABASE.md), [Projetos](features/projetos.md) e o contrato entregue em 1A.

- [x] Criar perfil esportivo com versões, vigência e origem. Dados pessoais incluem nascimento, sexo, peso, altura, lesões, restrições e limitações atuais.
- [x] Registrar na corrida experiência, volume habitual, pace confortável, recordes, FC máxima, de repouso e de limiar, pace de limiar, VO₂ máx. e zonas. Na musculação, guardar experiência, objetivos, exercícios conhecidos, cargas de referência, equipamentos, restrições e divisão preferida. No fortalecimento, registrar dificuldades, mobilidade, assimetrias, regiões de atenção e equipamentos.
- [x] Modelar disponibilidade recorrente por dia e horário, duração máxima, possibilidade de duas sessões no dia, preferência por descanso e modalidade e exceções por data.
- [x] Cadastrar objetivos com modalidade e prioridade, e provas com data, distância, altimetria, tempo-alvo e prioridade. O vínculo de objetivo a projeto entra em 5B.
- [x] Permitir macro, meso e microciclos com intervalos hierárquicos e prioridade de objetivo ou modalidade. Cobrir recuperação, bloco específico, polimento e pós-prova. Vincular sessões a ciclos. Gravar planejamentos compostos em operações atômicas e reversíveis.
- [x] Criar áreas de Perfil esportivo e Planejamento. No Calendário, adicionar visão mensal, disponibilidade e conflitos que possam ser constatados pelos horários conhecidos.

### Aceite de 2A

Consultar uma versão anterior dos parâmetros e planejar um ciclo com prioridade e prova. Uma exceção de disponibilidade aparece no calendário. Um lote inválido fica sem gravação parcial.

## 2B — Corrida estruturada

Consulte o contrato de sessão de 1A, o perfil e planejamento de 2A, e `app/agenda.mjs` se houver alteração de calendário.

- [x] Tipar corrida como regenerativo, rodagem leve ou moderada, longão, intervalado, fartlek, progressivo, limiar, subida, educativos, teste ou competição.
- [x] Prescrever blocos ordenados com tipo, distância, duração, repetições, faixa de pace, FC-alvo, zona, recuperação, PSE e instruções.
- [x] Permitir resultado geral, por bloco e por repetição com distância, tempo, pace, FC, cadência, potência, altimetria e tempo em zonas quando informados.
- [x] Expor as operações de corrida no fluxo de criação, edição e execução. Testar execução parcial, métricas ausentes e consistência entre os blocos realizados e a versão prescrita.

### Aceite da fase 2

Montar um plano com prova, ciclo prioritário e intervalado. Consultar a prescrição original e os resultados individuais depois de registrar só parte das repetições.

## 3A — Biblioteca e musculação

Consulte o contrato do módulo, o modelo de sessão de 1A e [Componentes](COMPONENTS.md).

- [x] Criar uma biblioteca com nome, descrição, categorias, modalidades, grupos musculares, equipamento, execução, mídia opcional por link, alternativas, progressões, regressões e notas. O mesmo exercício pode participar de mais de uma modalidade.
- [x] Criar fichas reutilizáveis e sessões de musculação. Cada sessão guarda a prescrição usada e referencia o exercício original para consulta do histórico, mesmo após editar a ficha.
- [x] Prescrever ordem, grupos principal e secundários, séries, faixa de repetições, carga e unidade, descanso, RIR, cadência, técnica, instruções e alternativas. Distinguir peso corporal, assistências, pesos livres, máquinas e resistência de elástico conforme o dado informado.
- [x] Registrar cada série por número, aquecimento ou trabalho, carga, repetições, RIR, intervalo, conclusão e notas. Permitir consultar o histórico por exercício e identificar a prescrição correspondente.

### Aceite de 3A

Editar uma ficha sem mudar sessões anteriores. Registrar aquecimento e trabalho, consultar as séries pelo exercício e preservar a diferença entre carga, assistência e resistência.

## 3B — Fortalecimento específico

Consulte o catálogo, a prescrição e as séries entregues em 3A.

- [x] Reutilizar a biblioteca e a estrutura de séries. Categorizar panturrilhas, sóleo, tibial anterior, glúteos, quadril, posteriores de coxa, quadríceps, core, pés e tornozelos, estabilidade unilateral, equilíbrio, mobilidade, isometria, excêntricos e pliometria.
- [x] Adicionar objetivo funcional, região corporal, séries, repetições, duração, tempo de isometria, carga, resistência, lateralidade, intervalo, dificuldade e orientações técnicas conforme o exercício.
- [x] Registrar execução separada por lado e dados opcionais para isometrias, resistências e contatos pliométricos. Expor Fortalecimento no filtro e no detalhe compartilhados.

### Aceite da fase 3

Usar um mesmo exercício em musculação e fortalecimento, com um único registro no catálogo. Salvar resultados diferentes por lado, consultar a ficha original e conferir o histórico por exercício.

## 4A — Recuperação, entrevistas e decisões

Consulte o modelo de alterações de 1A, a disponibilidade de 2A, os resultados de 2B e 3B e [Hábitos](features/habitos.md).

- [x] Registrar recuperação por conta e dia, inclusive sem treino. Campos incluem horas e qualidade do sono, disposição, fadiga física e muscular por região, estresse, motivação, dores musculares e localizadas com intensidade, sintomas, FC de repouso, HRV e observações.
- [x] Modelar entrevistas com tipo, data e hora, perguntas/respostas ordenadas, dados estruturados, observações, resumo e interpretação. Permitir edição e referência a uma ou mais sessões. Cobrir avaliação inicial, pré-treino, pós-treino de cada modalidade, recuperação diária, revisão semanal, avaliação mensal, revisão de objetivos e retorno após interrupção.
- [x] Registrar decisões com justificativa e operações relacionadas. Uma avaliação pode terminar com manutenção do plano. Para alterações, registrar as versões e permitir reversão conforme as regras comuns.
- [x] Criar Avaliações com histórico e edição de recuperação e entrevistas. Expor na Visão geral a ação de registrar recuperação. O vínculo opcional com hábitos entra em 5B.
- [x] Expor consulta consolidada por intervalo com perfil vigente, objetivos, disponibilidade, ciclos, provas, treinos das três modalidades, recuperação e resultados recentes. Para detalhes e históricos longos, usar consultas por ID ou período, com paginação.

### Aceite de 4A

Lançar recuperação em dia sem sessão e salvar uma entrevista com perguntas adicionais, sessões relacionadas e decisão de manter o plano. Uma alteração de treino fica ligada à decisão que a motivou e pode ser revertida quando elegível.

## 4B — Skill treinador-pessoal

Consulte o contrato entregue até 4A, a skill `ritmo` e a skill de autoria de skills disponível no ambiente.

- [x] Criar `.agents/skills/treinador-pessoal/SKILL.md` com o fluxo de consulta, entrevista, decisão, registro e verificação. Fazer uma pergunta por vez e aprofundar conforme a resposta. Verificar o contexto real antes de recomendar e reler dados quando houver conflito de versão.
- [x] Criar referências `perfil-esportivo.md`, `metodologia-corrida.md`, `metodologia-musculacao.md`, `metodologia-fortalecimento.md`, `treinamento-concorrente.md` e `periodizacao.md`.
- [x] Criar referências `entrevista-inicial.md`, `entrevista-pre-treino.md`, `entrevista-pos-corrida.md`, `entrevista-pos-musculacao.md`, `entrevista-pos-fortalecimento.md` e `revisao-semanal.md`. Cobrir também recuperação diária, avaliação mensal, revisão de objetivos e retorno após interrupção.
- [x] Criar `criterios-de-ajuste.md`, `recuperacao.md`, `seguranca.md` e `contrato-ritmo.md`. Incluir objetivo prioritário, disponibilidade, resultados, proximidade de prova, sobreposição de estímulos, fadiga cardiovascular e localizada. Registrar limites relatados, evitar diagnóstico e interromper recomendações de exercício diante de sinais de alerta relevantes. Usar exemplos fictícios e o script compartilhado da skill `ritmo`.
- [x] Exercitar cenários de manter o plano, ajustar a semana, desfazer um ajuste e encerrar recomendações por relato de alerta. Documentar as operações que serão completadas em 5A e 5B conforme forem entregues.

### Aceite da fase 4

A skill consulta as três modalidades, conduz entrevista adaptativa, grava uma decisão justificada e verifica o estado resultante por meio dos mesmos registros acessíveis na interface.

## 5A — Evolução e métricas

Consulte [Regras de negócio](BUSINESS_RULES.md), `app/agenda.mjs`, as consultas de histórico e os contratos das três modalidades.

- [x] Entregar Evolução com recortes por modalidade, métricas integradas e histórico do exercício. Compartilhar as definições das métricas entre frontend e Codex a partir das execuções originais.
- [x] Nas métricas gerais, incluir frequência e duração semanais, aderência, PSE, fadiga, recuperação e carga interna por sessão, semana e modalidade. Usar **duração realizada em minutos × PSE realizada**. Informar cobertura e deixar dados incompletos fora da soma. Na aderência, usar a data planejada vigente das sessões elegíveis, excluir canceladas, contar reagendadas uma vez e informar parciais à parte. Agrupar o realizado pela data efetiva.
- [x] Na corrida, apresentar quilometragem, pace e FC, eficiência aeróbica em sessões comparáveis com amostra informada, intensidade por zonas, pace previsto versus realizado, evolução de longões e recordes.
- [x] Na musculação, apresentar volume de carga por exercício e unidade, séries de trabalho e frequência por grupo muscular, cargas, repetições, RIR e estimativa de 1RM onde o método documentado for aplicável.
- [x] No fortalecimento, apresentar frequência por região, volume, resistência, isometrias, resultados por lado, dificuldades e contatos pliométricos quando registrados.
- [x] Na análise integrada, apresentar carga interna total, distribuição por modalidade, recuperação muscular e proximidade entre estímulos intensos, incluindo membros inferiores. Apresentar intervalos em horas quando houver horários suficientes, em dias quando houver apenas datas. Preservar as unidades de cada modalidade. O Codex usa o conjunto de métricas e relatos para interpretar recuperação e progressão.
- [x] Testar semanas, fuso, status, dados incompletos, correções de execução, unidades distintas e consistência entre a leitura do Codex e a visualização.

### Aceite de 5A

Validar uma semana fictícia das três modalidades com resultado esperado para carga, aderência e volumes. A interface e o terminal retornam os mesmos totais e informam a cobertura dos dados usados.

## 5B — Integrações e aceite final

Consulte [Tarefas](features/tarefas.md), [Projetos](features/projetos.md), [Hábitos](features/habitos.md), `app/(workspace)/workspace.tsx` e o contrato de Treinos.

- [x] Exibir treinos em Hoje e em Consultar data, com ações que abrem a sessão original. Uma falha na consulta de Treinos permite continuar usando tarefas. No Calendário esportivo, apresentar tarefas agendadas e coincidências de horário quando houver dados suficientes. Uma tarefa só com horário indica um compromisso naquele ponto.
- [x] Permitir vínculo opcional entre objetivo esportivo e projeto. Excluir o projeto remove o vínculo e preserva sessões, objetivos, provas e resultados.
- [x] Permitir selecionar hábitos existentes de sono e hidratação e ler suas marcações como contexto da recuperação. Medidas esportivas permanecem no registro de recuperação.
- [x] Manter sincronização de conclusão de tarefas como evolução optativa. Uma implementação depende de solicitação específica e de vínculo explícito, com as regras de data, versão, encerramento e pontuação da operação `ritmo_task`. Exercícios e séries ficam na sessão esportiva.
- [x] Conferir as áreas Visão geral, Calendário, Planejamento, Biblioteca, Avaliações, Evolução e Perfil. Corrida, Musculação e Fortalecimento estão acessíveis por filtro e pelo detalhe de sessão. Revisar foco, estados vazios, erros, logout e telas estreitas.
- [x] Atualizar a ficha de Treinos, as referências afetadas, os exemplos fictícios do Codex e o changelog. Rodar `npm.cmd test`, `npm.cmd run typecheck` e `npm.cmd run build`. Registrar resultados e pendências ambientais.

### Aceite da fase 5

Um treino aberto a partir de Hoje mantém o mesmo UUID e resultado visto em Treinos e no Codex. Excluir projeto preserva o histórico esportivo. Consultar hábitos usa marcações existentes. Os testes de tarefas, projetos, hábitos e Treinos passam.

## Catálogo de operações do Codex

Os nomes abaixo identificam as capacidades da skill. Agrupar operações afins em RPCs com argumentos explícitos. A implementação começa pela extensão da lista de permissões do `ritmo.mjs` instalado e usa PostgREST com a sessão da conta. Avaliar REST próprio no Next.js, CLI dedicada ou MCP caso surja uma necessidade de integração que o terminal atual não cubra.

| Área | Operações |
| --- | --- |
| Contexto e agenda | `consultar_contexto_esportivo`, `consultar_perfil`, `consultar_objetivos`, `consultar_disponibilidade`, `consultar_calendario`, `consultar_treinos` |
| Acompanhamento | `consultar_resultados`, `consultar_exercicios`, `consultar_historico_exercicio`, `consultar_metricas`, `consultar_recuperacao`, `consultar_entrevistas` |
| Planejamento e catálogo | `criar_planejamento`, `criar_treino_corrida`, `criar_treino_musculacao`, `criar_treino_fortalecimento`, `criar_exercicio` |
| Execução e avaliação | `registrar_execucao`, `registrar_serie`, `registrar_entrevista`, `registrar_recuperacao`, `registrar_avaliacao`, `registrar_decisao` |
| Alterações | `alterar_treino`, `reagendar_treino`, `cancelar_treino`, `desfazer_alteracao` |

As escritas retornam IDs, versões e o identificador da operação. Em caso de timeout, conferir o estado e reaproveitar o identificador no reenvio. Em caso de conflito, consultar a versão atual antes de reavaliar a mudança.

## Registro de retomada

Acrescente uma linha ao fim de cada sessão. Indique arquivos ou contratos úteis para a retomada, comandos com seus resultados e o item que ainda depende de trabalho. Use caminhos e exemplos fictícios.

| Sessão | Estado | Arquivos e decisões | Verificações | Pendência ou próxima sessão |
| --- | --- | --- | --- | --- |
| Planejamento | Registrado para revisão | `docs/PLANO-TREINOS.md` | Diagnóstico por leitura do checkout | 1A, quando solicitada |
| 1A | Concluída no checkout | `supabase/migrations/20261228000001_ritmo_training.sql`, `test/tasks.test.mjs`, `docs/features/treinos.md`, `docs/INDEX.md`, `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, `docs/API.md`, `docs/BUSINESS_RULES.md`, `docs/CHANGELOG.md`, `README.md` e este plano. `ritmo_training` grava com versão e UUID da operação. `ritmo_training_history` expõe a agenda e os metadados de cada versão. | `npm.cmd test -- test/tasks.test.mjs` passou (19 testes). `npm.cmd test` passou (47 testes). `npm.cmd run typecheck` e `git diff --check` passaram. | 1B — Frontend e acesso do Codex. Aplicação da migração e integração com Supabase de teste ficam para 1B. O teste de build faz parte do aceite final. |
| 1B | Bloqueada na verificação das dependências | Apenas `docs/PLANO-TREINOS.md` alterado. A migração de 1A está no checkout. A sessão foi interrompida antes de implementar o frontend e ampliar a lista de permissões do `ritmo.mjs`. | `npm.cmd test -- test/tasks.test.mjs` passou (19 testes). O conector Supabase confirmou que o único projeto disponível é o mesmo configurado em `.env.local`, sem branch de desenvolvimento e sem a migração `20261228000001` no histórico remoto. `docker info` não encontrou o daemon local. | Retomar 1B quando houver um Supabase de teste para aplicar a migração e fazer o aceite com dados fictícios. Depois de concluir 1B, a próxima sessão é 2A — Perfil, disponibilidade e ciclos. |
| 1B | Concluída com aceite local | `app/(workspace)/treinos/page.tsx`, `app/(workspace)/treinos/training.tsx`, `app/(workspace)/workspace.tsx`, `app/(workspace)/supabase.ts`, `app/styles.css`, `<skill-ritmo>/scripts/ritmo.mjs`, `docs/features/treinos.md`, `docs/features/autenticacao.md`, `docs/INDEX.md`, `docs/ARCHITECTURE.md`, `docs/COMPONENTS.md`, `docs/API.md`, `docs/CHANGELOG.md`, `README.md` e este plano. Visão geral e calendário consultam Treinos por conta, com atualização por foco, temporizador e botão. | A migração de 1A foi aplicada no Supabase local em Docker. Edge com Playwright e a skill passaram no mesmo banco e conta fictícia. O terminal criou dois treinos para hoje. A interface registrou a execução parcial e o terminal confirmou o UUID e o resultado. O terminal desfez um reagendamento elegível. Passaram também acesso direto, teclado e retorno de foco, 375 px, filtro, semanas anterior e futura, saída, estados vazios, erro e recuperação, atualização externa, conflito de versão e reenvio sem novo evento. `npm.cmd test` passou (47 testes). `npm.cmd run typecheck`, `npm.cmd run build`, `node --check` do script da skill e `git diff --check` passaram. | 2A — Perfil, disponibilidade e ciclos. A publicação e a aplicação da migração no ambiente remoto ficam pendentes para o deploy. |
| 2A | Concluída com aceite local | `supabase/migrations/20261228000002_ritmo_training_planning.sql`, `app/(workspace)/treinos/training.tsx`, `training-calendar.ts`, `training-fields.tsx`, `training-profile.tsx`, `training-planning.tsx` na mesma pasta, `app/styles.css`, `<skill-ritmo>/scripts/ritmo.mjs`, `test/tasks.test.mjs`, `test/training-calendar.test.mjs`, `README.md`, `docs/features/treinos.md`, `docs/INDEX.md`, `docs/ARCHITECTURE.md`, `docs/COMPONENTS.md`, `docs/DATABASE.md`, `docs/API.md`, `docs/BUSINESS_RULES.md`, `docs/CHANGELOG.md` e este plano. Uma janela por dia ou exceção. A última gravação de planejamento pode ser revertida se os vínculos anteriores continuarem válidos. | Dependência 1B conferida pelo registro de aceite, pelo checkout e pelo teste de base (19 testes). `npm.cmd test -- test/tasks.test.mjs test/training-calendar.test.mjs` passou (22 testes). `npm.cmd test` passou (50 testes). `npm.cmd run typecheck`, `npm.cmd run build`, `node --check` da skill e `git diff --check` passaram. Chromium a 375 px e a skill usaram a mesma sessão fictícia em PostgreSQL/PostgREST local. Passaram consulta de versão anterior, planejamento com objetivo prioritário, prova e treino vinculado, exceção e conflito no calendário mensal, rollback de lote inválido e reversão. | Próxima sessão 2B — Corrida estruturada. A aplicação das migrações de Treinos no ambiente remoto fica pendente para o deploy. |
| 2B | Concluída com aceite local | `supabase/migrations/20261228000003_ritmo_running.sql`, `app/(workspace)/treinos/training-running.tsx`, `training.tsx` e `training-fields.tsx` na mesma pasta, `test/tasks.test.mjs`, `README.md`, `docs/features/treinos.md`, `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/BUSINESS_RULES.md`, `docs/COMPONENTS.md`, `docs/DATABASE.md`, `docs/CHANGELOG.md` e este plano. Corrida amplia `ritmo_training` e as tabelas já acessíveis pela skill `ritmo`. A execução preserva a versão prescrita nas correções. | Dependência 2A conferida pelo registro de aceite, pelo checkout e pelos 22 testes de base. `npm.cmd test -- test/tasks.test.mjs test/training-calendar.test.mjs` passou (23 testes). `npm.cmd test` passou (51 testes). `npm.cmd run typecheck`, `npm.cmd run build`, `node --check` da skill e `git diff --check` passaram. Chromium a 375 px e a skill usaram a mesma sessão fictícia em PostgreSQL/PostgREST descartável. Foi possível criar, editar e reordenar blocos de um intervalado, vinculá-lo a um ciclo prioritário com prova, registrar parte das repetições e consultar prescrição, versão e métricas, incluindo zero e campos ausentes. | Próxima sessão 3A — Biblioteca e musculação. A aplicação das migrações de Treinos no ambiente remoto fica pendente para o deploy. |
| 4B | Bloqueada na verificação das dependências | Atualização do checklist e da retomada neste plano. A criação da skill e o aceite de 4B aguardam o contrato de 4A. | O último aceite registrado é o de 2B e o checklist de 4A está em aberto. `rg --files supabase/migrations` e a busca com `rg` na implementação, nos testes, na ficha de Treinos, na API e em `<skill-ritmo>/scripts/ritmo.mjs` confirmaram a ausência das operações de 4A. `git diff --check` passou para este plano. | A próxima sessão pendente é 3A — Biblioteca e musculação. Concluir 3A e 3B antes de 4A. Retomar 4B após o aceite de 4A. |
| 3A | Concluída com aceite local | `supabase/migrations/20261228000004_ritmo_strength.sql`, `app/(workspace)/treinos/training-library.tsx`, `training-strength.tsx`, `training.tsx`, `training-fields.tsx` e `training-running.tsx` na mesma pasta, `test/tasks.test.mjs`, ficha de Treinos e referências de API, banco, regras, componentes e arquitetura. Cada sessão mantém uma revisão imutável da prescrição, com vínculo ao exercício original. | Dependência 2A conferida pelo registro de aceite, pelo checkout e pelos 23 testes de base. `npm.cmd test -- test/tasks.test.mjs test/training-calendar.test.mjs` passou (24 testes), assim como `npm.cmd test` (52 testes), `npm.cmd run typecheck`, `npm.cmd run build` e `git diff --check`. Chromium a 375 px e PostgREST sobre PostgreSQL descartável confirmaram a reutilização da ficha, a preservação da carga prescrita após edição, as séries de aquecimento e trabalho e a consulta do histórico por exercício. | Próxima sessão 3B — Fortalecimento específico. A migração remota fica para o deploy. Para usar as novas operações no script instalado de Ritmo, a revisão automática exige autorização explícita para ampliar sua lista de acesso. |
| 3B | Concluída com aceite local | `supabase/migrations/20261228000005_ritmo_running_strength.sql`, `app/(workspace)/treinos/training-library.tsx`, `training-strength.tsx` e `training.tsx` na mesma pasta, `test/tasks.test.mjs`, ficha de Treinos e referências de API, banco, regras, componentes e arquitetura. As duas modalidades compartilham catálogo e histórico. Cada ficha tem modalidade própria e as séries de fortalecimento distinguem o lado. | Dependência 3A conferida pelo aceite, pelo checkout e pelos 24 testes de base. `npm.cmd test -- test/tasks.test.mjs test/training-calendar.test.mjs` passou (25 testes). `npm.cmd test` passou (53 testes), assim como `npm.cmd run typecheck`, `npm.cmd run build` e `git diff --check`. Edge a 375 px com PostgreSQL/PostgREST descartável confirmou o exercício compartilhado, o filtro, resultados diferentes no mesmo número de série e a prescrição original após a revisão da ficha. | Próxima sessão 4A — Recuperação, entrevistas e decisões. Migração `ritmo_running_strength` aplicada e verificada no Supabase de produção, com versão remota `20261229020032`. |
| 4A | Concluída com aceite local | `supabase/migrations/20261228000006_ritmo_training_assessments.sql`, `app/(workspace)/treinos/training-assessments.tsx`, `training.tsx` e `training-fields.tsx` na mesma pasta, `test/tasks.test.mjs`, ficha de Treinos e referências afetadas. `ritmo_save_training_assessment` grava avaliações, decisões e ajustes. `ritmo_training_context` consulta o intervalo. | Dependências 2B e 3B conferidas pelos aceites registrados, pelos commits e pelos 25 testes de base. `npm.cmd test -- test/tasks.test.mjs test/training-calendar.test.mjs` passou (26 testes). `npm.cmd test` passou (53 testes), assim como `npm.cmd run typecheck`, o build do Next.js e `git diff --check`. Edge a 375 px e PostgREST sobre PostgreSQL 18 descartável confirmaram recuperação em dia sem treino, entrevista editável com duas sessões e perguntas adicionais, manutenção do plano, ajuste vinculado à decisão e reversão. | Próxima sessão 4B — Skill `treinador-pessoal`. Migração `ritmo_training_assessments` aplicada em produção como `20261229020801`. A consulta de contexto e as permissões foram verificadas no Supabase. |
| 4B | Concluída com aceite local | `.agents/skills/treinador-pessoal/` com 16 referências, `<skill-ritmo>/scripts/ritmo.mjs` instalado, ficha de Treinos, índice, changelog e este plano. O script permite as novas RPCs e leituras previstas no contrato. | Dependência 4A conferida no commit `0a6cb42`. `quick_validate.py`, conferência dos links locais da skill, `node --check` do script instalado, `git diff --check`, `npm.cmd test` (53 testes), `npm.cmd run typecheck` e o build do Next.js passaram. O roteiro temporário `node tmp/check-4b.mjs`, com Edge a 375 px e PostgREST sobre PostgreSQL 18 descartável, confirmou a consulta das três modalidades, uma entrevista com perguntas de seguimento, manutenção, reagendamento, conflito de versão, reenvio idempotente e reversão, com decisões do terminal visíveis na interface. A revisão guiada por um relato fictício de alerta confirmou a interrupção da prescrição e a prioridade do atendimento antes de qualquer gravação. | Próxima sessão 5A — Evolução e métricas. A migração de avaliações 4A está aplicada no Supabase de produção como `20261229020801`. |
| 5A | Concluída com aceite local | `supabase/migrations/20261228000007_ritmo_training_metrics.sql`, `app/(workspace)/treinos/training-evolution.tsx`, histórico da Biblioteca, `test/tasks.test.mjs`, ficha de Treinos e referências afetadas. A tela e o terminal usam `ritmo_training_context` com `metrics_week` e `metrics_modality`, pela lista de permissões já instalada. | Dependência 4A conferida no commit `0a6cb42`, no checkout e nos 26 testes de base. Com 5A, `npm.cmd test -- test/tasks.test.mjs test/training-calendar.test.mjs` passou (27 testes), assim como `npm.cmd test` (55 testes), `npm.cmd run typecheck`, `node --check` do script instalado e `git diff --check`. O roteiro temporário `node tmp/check-5a.mjs` compilou o Next.js e confirmou no Edge a 375 px e no terminal, sobre PostgreSQL 18 descartável e PostgREST, carga 530 com cobertura de 2/3, aderência de 2/3 com uma parcial, volumes de 120 kg × rep e 200 lb × rep e 50 s de isometria. Também confirmou filtro, navegação, foco no histórico e no treino original e atualização da carga para 570 após correção. | Próxima sessão 5B — Integrações e aceite final. Migração de métricas aplicada em produção como `20261229130945`. |
| 5B | Concluída com aceite local | `supabase/migrations/20261228000008_ritmo_training_integrations.sql`, `app/(workspace)/workspace.tsx`, `app/(workspace)/treinos/`, testes e documentação de Treinos, Tarefas, Projetos e Hábitos. A agenda abre a sessão por UUID. O vínculo com projeto é limpo em todas as versões na exclusão. Os vínculos com hábitos pertencem ao registro diário de recuperação e a consulta lê as marcações existentes. | Dependências 4B (`17b21e6`) e 5A (`38adbde`) conferidas no checkout, no script instalado e nos 55 testes de base. Passaram `npm.cmd test -- test/tasks.test.mjs test/training-calendar.test.mjs` (30), `npm.cmd test` (58), `npm.cmd run typecheck`, `npm.cmd run build`, `node --check` do script instalado e `git diff --check`. `node tmp/check-5b.mjs` confirmou no Edge a 375 px e no terminal, sobre PostgreSQL 18 descartável e PostgREST, UUID e execução compartilhados, calendário e filtros, recuperação com hábitos, remoção do vínculo de projeto, estados vazios, falha de consulta com tarefas acessíveis, foco e saída. | 5B encerra o plano. O commit `1b9d69d` foi publicado na `main` e implantado em produção. Migração de integrações aplicada como `20261229131015`. |
| Produção 5A e 5B | Aplicadas e verificadas | Supabase de produção confirmou `ritmo_training_metrics` (`20261229130945`) seguido de `ritmo_training_integrations` (`20261229131015`). | O catálogo confirmou as FKs de projeto e hábitos, o isolamento da recuperação e as permissões das RPCs. Os avisos de segurança do Supabase permaneceram os mesmos. `node --env-file=.env.local tmp/check-5b-production.mjs` confirmou as consultas autenticadas de métricas, contexto, planejamento, recuperação, hábitos, tarefas e agenda. No Edge a 375 px, passaram Hoje, Evolução, Calendário, Recuperação e saída. `npm.cmd run validate:deploy -- https://ritmo-view.vercel.app` e os 30 testes de Tarefas e calendário passaram. As gravações e exclusões foram verificadas nos testes locais com dados fictícios. | Sem sessão seguinte. |
| Deploy de produção | Verificado na `main` | Workflow do commit `50a17c3`. O procedimento de renovação do token e conferência do deploy está na [ficha de deploy](features/deploy-saude.md#renovar-o-token-do-supabase). | **Apply Supabase migrations** passou e registrou `Nenhuma migração pendente no Supabase.`. **Deploy to Vercel** publicou em produção e **Validate deployed health endpoint** confirmou a versão `1.0.1`. [Execução no GitHub Actions](https://github.com/thiagoaugust/ritmo-view/actions/runs/52620571762/job/162834340832). | Sem sessão seguinte. |

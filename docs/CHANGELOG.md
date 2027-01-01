# Changelog técnico

A versão declarada é `1.0.1`. Os itens anteriores à documentação seguem os commits do repositório.

## Em desenvolvimento

- Na Biblioteca, o painel **Filtros** da estante começa fechado e mantém as seleções ao ser recolhido.

- Biblioteca com total de páginas junto ao título no formulário e percentual junto à página atual na estante e no detalhe.

- [Aceite integrado da Biblioteca](PLANO-BIBLIOTECA.md#aceite-integrado-da-fase-4) com duas contas no Supabase local, incluindo isolamento de capas, vínculos e reenvio de sessões.
- Biblioteca com anotações e exportação Markdown por leitura, consulta por ISBN, capas privadas, sessões após concluir tarefas e conquistas anuais em Marcos e feitos.

- Biblioteca pessoal no menu, com cadastro de obras e ciclos, estante, histórico anual, releituras e trajetória por ano, década, categoria, autoria ou avaliação.
- Sessões de leitura em páginas ou áudio, metas anuais, visão geral, indicadores de progresso e comparação entre anos na Biblioteca.

- Tempo total estimado das tarefas concluídas no detalhe de cada projeto.
- Pontuação de conclusão com faixas por prioridade, bônus crescente de esforço e 1 ponto por antecipação. A regra também vale para novas importações de tarefas concluídas.
- Dias da visão semanal em ordem crescente, de segunda a domingo.
- Atalhos Hoje e Amanhã no refinamento de tarefas, junto ao calendário.
- Redesign com temas Dia, Noite e Automático, dimensões e fonte configuráveis, painel Hoje com modo foco, listas com menu de ações e visualização de pontos e esforço.
- Índice seletivo, referências transversais e fichas técnicas por módulo.
- Núcleo de Treinos com prescrição e execução separadas, escrita versionada e idempotente, histórico e reversão sob controle de acesso por conta.
- Página de Treinos com visão geral, calendário semanal, filtros e registro de execução. A skill `ritmo` usa o mesmo contrato de Treinos no terminal.
- Perfil esportivo com versões e vigência, planejamento reversível de objetivos, provas e ciclos e calendário mensal com disponibilidade e conflitos.
- Prescrição de corrida com tipos e blocos ordenados, resultados parciais por bloco e repetição e referência à versão prescrita.
- Biblioteca de exercícios, fichas versionadas de musculação e histórico por exercício com séries de aquecimento e trabalho vinculadas à prescrição usada.
- Galeria independente de revisão com GIFs licenciados, catálogo de exercícios e registro das pendências de mídia.
- Fortalecimento para corrida com catálogo compartilhado, fichas versionadas, prescrição específica e séries por lado no histórico do exercício.
- Avaliações com recuperação diária, entrevistas versionadas, decisões vinculadas a ajustes de treino e consulta consolidada de contexto esportivo por intervalo.
- Skill `treinador-pessoal` no Codex para entrevista adaptativa, prescrição nas três modalidades, acompanhamento da recuperação e registro verificável de decisões pelo terminal do Ritmo.
- Evolução semanal de Treinos com aderência, carga interna e cobertura, recuperação, corridas comparáveis, resultados de musculação e fortalecimento e histórico por exercício. A tela e o terminal usam a mesma consulta.
- Agenda de Treinos em Hoje e Consultar data, tarefas com avisos de coincidência no calendário esportivo, objetivos vinculáveis a projetos e marcações de hábitos na recuperação.
- Validação de saúde no domínio público de produção após conferir o deploy associado na Vercel.
- Aplicação de migrações pendentes do Supabase antes da publicação na Vercel, com continuação pelo histórico remoto.

## Histórico

| Data | Mudança | Commit |
| --- | --- | --- |
| 2026-12-28 | Health check, validação pós-deploy e Relatórios em submenu | `5594f76` |
| 2026-12-28 | Esforço estimado E1–E8 e bônus de conclusão | `4c99923` |
| 2026-12-28 | Pista da tartaruga para progresso dos projetos | `872d3c6` |
| 2026-12-27 | Checklist, histórico e comparação de notas de hábitos | `fb73222` |
| 2026-12-27 | Marcos de projeto, transferência de tarefas e encerramento de ciclos | `79ff552` |
| 2026-12-27 | Cotas de importação/criação, validação do endpoint, cabeçalhos e checagens da CI | `8815a4c`, `188c881` |
| 2026-12-27 | Ordenação de projetos concluídos, cores de status e rota de Marcos e feitos | `82868a3`, `fd27c82`, `1b4c3fe` |
| 2026-12-24 | Base do Ritmo e configuração inicial do deploy | `d26ea35`, `40b4582` |

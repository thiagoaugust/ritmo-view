# Plano de implementação da Biblioteca do Ritmo

A Biblioteca é a estante pessoal do Ritmo. Ela reúne livros, acompanha a leitura em andamento e preserva o histórico de vida, inclusive releituras e conclusões antigas com data incompleta. As capas são o elemento principal da estante, com lista compacta como alternativa.

Este arquivo registra o [brief da Biblioteca do Ritmo](https://chatgpt.com/space/page_21c68401ba2481918cb83f43f1f37abb) para execução por agentes distintos. Cada agente recebe uma fase e usa as mudanças entregues pelas fases anteriores. A implementação de cada fase começa quando for solicitada.

## Delegação

| Fase | Entrega | Depende de |
| --- | --- | --- |
| [1](#fase-1--biblioteca-e-histórico) | Banco inicial, cadastro, estante, status, histórico e releituras | Checkout atual |
| [2](#fase-2--sessões-metas-e-estatísticas) | Sessões, progresso de áudio, metas, visão geral, estatísticas e comparação anual | Fase 1 |
| [3](#fase-3--anotações-capas-e-integrações) | Anotações e exportação, upload de capas, metadados e integrações | Fases 1 e 2 |
| [4](#fase-4--aceite-e-documentação) | Verificação integrada, correção de regressões e documentação final | Fases 1 a 3 |

> Execute somente a fase N de `docs/PLANO-BIBLIOTECA.md`. Leia `AGENTS.md`, as regras comuns, a seção da fase e o registro de passagem. Confirme que as dependências estão no seu checkout. Entregue a fase pelos fluxos normais do Ritmo, rode as verificações da seção e registre os resultados antes de encerrar.

Passe para o agente seguinte o branch ou commit que contém a entrega, além do registro de passagem. Fases dependentes usam o checkout que já inclui a anterior. Se houver bloqueio, o agente registra o que conseguiu verificar e o que falta para retomar.

## Regras comuns

- Começar pelo [índice técnico](INDEX.md) e ler os guias pertinentes de `node_modules/next/dist/docs/` antes de alterar código. Usar a implementação e as migrações vigentes como referência.
- Usar Treinos como referência de uma rota no shell autenticado. A proposta é expor `/biblioteca` pelo menu principal e manter consultas da Biblioteca com a sessão Supabase compartilhada. Reaproveitar `Modal`, `ActionMenu`, `ProgressBar`, estados de carregamento e tokens de aparência. Ver [Arquitetura](ARCHITECTURE.md), [Componentes](COMPONENTS.md), [Design System](../DESIGN_SYSTEM.md) e [Treinos](features/treinos.md).
- Preservar dados, autenticação e comportamento das funcionalidades existentes. Fazer migrações versionadas e aditivas. Usar RLS e vínculos com integridade entre contas, seguindo o padrão de chaves compostas do projeto. Proteger escritas com múltiplas operações contra falha parcial e, quando aplicável, reenvios. Indexar os acessos frequentes conforme as consultas reais. Ver [Banco](DATABASE.md) e [Autenticação](features/autenticacao.md).
- Cobrir carregamento, erro, ausência de registros e confirmação de exclusão. Garantir navegação por teclado, foco visível, responsividade e modos claro e escuro. Usar exemplos fictícios apenas em testes ou documentação.
- Em cada fase, atualizar a ficha da Biblioteca e as referências que a entrega tornar necessárias. Atualizar o índice quando a rota for adicionada e o changelog para mudanças relevantes. Registrar no fim da fase as verificações de fato executadas.

## Decisões de produto

- **Obra e ciclo.** Uma obra pode ter vários ciclos. Cada ciclo guarda status, progresso, datas, avaliação e anotações próprios. Iniciar uma releitura preserva integralmente os ciclos anteriores.
- **Conclusão histórica.** Uma conclusão aceita dia exato, apenas o ano ou ano desconhecido. O histórico anual usa o ano da conclusão, inclusive quando a leitura começou em dezembro e terminou em janeiro. Uma conclusão com apenas o ano entra no total daquele ano. O mês fica em aberto. Conclusões sem ano ficam em **Ano desconhecido** e entram nos totais acumulados.
- **Meta de livros.** Contar obras distintas com conclusão no ano. Duas conclusões da mesma obra no mesmo ano somam uma obra à meta e duas leituras concluídas ao histórico. A obra conta uma vez em cada ano em que tiver uma conclusão.
- **Meta de páginas.** Contar páginas avançadas nas sessões, pela data da sessão. O avanço rápido atualiza a posição atual. O total de páginas das obras concluídas no período é um indicador separado, associado ao ano de conclusão dos ciclos.
- **Tempo e dias.** Somar a duração efetivamente registrada nas sessões e contar datas distintas de sessão para a meta de dias. Separar sessões por suas próprias datas, mesmo nos ciclos que atravessam o ano. Esforço de tarefa continua sendo uma estimativa.
- **Retirada da estante.** Arquivar é a ação padrão e mantém ciclos, sessões e notas no histórico e nas estatísticas. A exclusão definitiva é uma ação separada e confirma a remoção dos dados vinculados. Tarefas vinculadas são preservadas e seu vínculo com o livro ou a sessão é removido quando aplicável.

## Contratos de dados propostos

Os nomes a seguir descrevem responsabilidades. Adapte tabelas e operações às convenções do repositório e registre o contrato efetivamente entregue para o próximo agente.

| Entidade | Responsabilidade | Fase |
| --- | --- | --- |
| Obra | Título, subtítulo, autoria, capa, ISBN, editora, ano de publicação, páginas, categoria, tags, idioma, formato, favorito, acervo pessoal e arquivamento. Avaliar tabelas de autoria e categoria conforme os filtros e agregações. | 1 |
| Ciclo de leitura | Obra, status, início, conclusão com precisão explícita, posição atual, avaliação e anotações básicas. Criar obra e primeiro ciclo juntos no cadastro rápido. | 1 |
| Sessão de leitura | Ciclo, data, posição inicial e final, duração real e observações. A origem em uma tarefa pode ser acrescentada na integração. | 2 e 3 |
| Meta anual | Conta, ano e valores opcionais para livros, páginas, horas e dias de leitura. Calcular o realizado a partir dos ciclos e das sessões. | 2 |
| Nota | Ciclo, conteúdo pessoal e referências opcionais a páginas. A estrutura final deve preservar as anotações básicas já cadastradas na fase 1. | 3 |

## Fase 1 — Biblioteca e histórico

**Entrega.** Módulo no menu principal, com **Minha estante** como experiência central, **Histórico anual**, **Minha vida em livros** e detalhes da obra. A fase 2 acrescenta **Visão geral** e **Estatísticas** quando seus dados estiverem disponíveis.

- Criar as migrações do catálogo e dos ciclos, suas políticas RLS e a escrita transacional de cadastro. Permitir consulta, edição, arquivamento e exclusão explícita. O cadastro rápido exige título e status. O completo usa os campos do contrato, com formatos físico, e-book, audiolivro e HQ ou mangá.
- Implementar **Quero ler**, **Lendo**, **Pausado**, **Concluído** e **Abandonado**. Permitir alteração pela estante, pausa e retomada, avanço rápido e releitura. Na transição de início ou conclusão, sugerir a data atual e permitir editar. Permitir conclusão retroativa com a precisão conhecida. Guardar avaliação de 1 a 5 estrelas e anotações de cada ciclo.
- Exibir prateleiras de leitura atual, próximas leituras, pausados, concluídos, favoritos e abandonados. Cards mostram capa, título, autoria e, quando houver, progresso, avaliação e favorito. Entregar capa alternativa, lista compacta, busca por título, autor ou ISBN e filtros ou ordenação pertinentes por título, autor, categoria, status, ano de leitura, avaliação, cadastro, conclusão e favoritos. Os detalhes concentram os dados completos e as ações.
- No histórico anual, selecionar o ano e ver as capas e os totais básicos. Em Minha vida em livros, reunir obras lidas, agrupamentos por ano, década, categoria, autor ou avaliação, linha do tempo e seção Ano desconhecido. Exibir desde já a quantidade de obras distintas e a de ciclos concluídos.

**Aceite.** Cadastrar como Quero ler, iniciar, avançar, pausar, retomar e concluir pelo fluxo normal. Registrar uma conclusão de 2010 e outra sem ano. Reler preservando dados anteriores e registrar duas conclusões da mesma obra no mesmo ano. Concluir em janeiro uma leitura iniciada em dezembro, consultar um período e a trajetória completa. Arquivar preservando o histórico. Usar duas contas para exercitar leitura, escrita e vínculos proibidos entre usuários. Conferir estante e formulário em tela móvel e nos dois temas.

**Passagem.** Registrar migrações, tipos e operações de obra e ciclo, representação da precisão da data, como identificar conclusões e como a posição atual é atualizada. Indicar a rota e os componentes reutilizáveis na fase 2.

A migração [20270101000000_ritmo_library.sql](../supabase/migrations/20270101000000_ritmo_library.sql) cria `library_books` e `library_cycles`. A RPC `ritmo_add_library_cycle` cria a obra e o primeiro ciclo juntos ou acrescenta uma releitura com UUID próprio. As edições usam o `id` e a `version` do registro. O [contrato da Biblioteca](features/biblioteca.md#contrato) descreve os campos e o helper `completionYear`. Para a fase 2, use `status = 'completed'` como origem do histórico, `cycle_number` para localizar o ciclo mais recente e `position` para a página atual. O avanço rápido atualiza apenas essa coluna.

A rota `/biblioteca` monta [Library](<../app/(workspace)/biblioteca/library.tsx>) dentro da sessão do Ritmo. [library-forms.tsx](<../app/(workspace)/biblioteca/library-forms.tsx>) oferece `BookForm`, `CycleForm` e `PositionField`. A coleção `areas` é o ponto de entrada das próximas visões. Os componentes do shell reutilizados são `Modal`, `ActionMenu`, `ProgressBar` e `Loading`.

## Fase 2 — Sessões, metas e estatísticas

**Entrega.** Sessões e métricas calculadas a partir dos registros de origem, com Visão geral, Estatísticas e comparação de anos.

- Criar as migrações de sessões e metas. Registrar livro e ciclo, data, posição inicial e final, tempo e observações. Preservar o avanço rápido como caminho próprio. Em audiolivros, aceitar progresso por duração ou percentual.
- Derivar páginas avançadas, percentual concluído, páginas restantes, média por sessão, velocidade e estimativa de conclusão quando houver dados suficientes. Usar a unidade adequada do formato e manter explícita a diferença entre posição atual, páginas efetivamente registradas e total de páginas das obras.
- Entregar metas opcionais de livros, páginas, horas e dias de leitura, com resultado, percentual, quantidade restante e ritmo necessário. Usar mensagens neutras. A Visão geral mostra totais, leitura atual com avanço rápido, últimas conclusões, próximas leituras, evolução mensal e categorias.
- Completar o histórico anual com páginas das obras, tempo registrado, média mensal, autores, categorias, favoritos, maior avaliação e distribuição mensal. Permitir comparar dois anos. Completar os acumulados da trajetória com páginas, horas, autores, categorias e destaques de ano, autor e releitura. Reutilizar os mesmos cálculos em todas as telas que mostram a mesma métrica.

**Aceite.** Conferir duas conclusões no mesmo ano contando uma vez para a meta de livros. Verificar avanço rápido sem efeito na meta de páginas, dias únicos com múltiplas sessões, separação de janeiro e dezembro por métrica, ano desconhecido, dados insuficientes para previsão e progresso de áudio por duração ou percentual. Verificar RLS e os testes pertinentes.

**Passagem.** Registrar o contrato de criação da sessão, como derivar métricas e atualizar a posição, as unidades de progresso e os pontos de entrada para criar uma sessão após concluir uma tarefa.

A migração [20270101000001_ritmo_library_sessions.sql](../supabase/migrations/20270101000001_ritmo_library_sessions.sql) acrescenta `library_sessions`, `library_goals` e os campos de áudio. A RPC `ritmo_add_library_session(book_id, cycle_id, session_id, expected_version, entry)` recebe o UUID da sessão gerado no cliente e atualiza o marcador na mesma transação. Sessões retroativas anteriores à última sessão do ciclo preservam o marcador. O reenvio com o mesmo UUID para a mesma obra e ciclo mantém o registro inicial. Consulte [API](API.md#biblioteca-pessoal), [unidades](features/biblioteca.md#contrato) e [fórmulas](BUSINESS_RULES.md#biblioteca).

Para o fluxo de tarefas na fase 3, a rota da Biblioteca usa `addSession({ book, cycle })` para montar o modo `session` em [library.tsx](<../app/(workspace)/biblioteca/library.tsx>). Reaproveite `ProgressFields` e `readSession` de [library-forms.tsx](<../app/(workspace)/biblioteca/library-forms.tsx>) com a mesma RPC e a versão atual do ciclo. A fase 3 liga esse ponto ao fluxo de conclusão em `completeTask` do shell, mantendo o UUID da sessão em tentativas da mesma gravação.

## Fase 3 — Anotações, capas e integrações

**Entrega.** Conhecimento por leitura, capas enviadas pelo usuário e ligação da Biblioteca com Tarefas e Marcos e feitos.

- Completar no detalhe as anotações de resumo, aprendizados, trechos, reflexões, ideias para aplicar e referências de página. Exportar em Markdown legível pelo Obsidian com os dados do livro e do ciclo escolhido.
- Validar Supabase Storage para capas privadas, com autorização por conta, limites e tratamento de falhas de envio, troca e remoção. Testar com duas contas. Preservar cadastro manual, upload e capa alternativa. Avaliar Google Books ou Open Library para buscar metadados e capa e permitir revisão antes de preencher. Registrar a evidência se a busca externa não for viável.
- Permitir associar tarefa e livro. A partir de `completeTask` no shell, oferecer registro opcional do avanço e do tempo após a conclusão da tarefa. Usar a sessão como origem do tempo efetivo, com proteção contra duplicação em reenvios. Preservar a pontuação e o esforço estimado das tarefas. Ver [Tarefas](features/tarefas.md) e [Relatório por categoria](features/relatorio-categorias.md).
- Apresentar conquistas de leitura na área anual aplicável. Usar os ciclos como fonte para evitar duplicar registros manuais em Marcos e feitos. Exibir as conclusões com apenas o ano sem criar uma data fictícia. Avaliar o encaixe com projetos, categorias, metas, planejamento anual, registro de tempo e relatórios. Implementar os vínculos compatíveis com as rotinas existentes e registrar o resultado de cada avaliação. Ver [Marcos e feitos](features/marcos-e-feitos.md), [Projetos](features/projetos.md), [Categorias](features/categorias.md) e [Agenda e pontuação](features/agenda-pontuacao.md).

**Aceite.** Exportar as notas de uma releitura com acentos e referências. Enviar uma capa e verificar que outra conta não pode ler, substituir nem apagar o arquivo. Concluir uma tarefa pelos fluxos de lista e foco, registrar sessões sem duplicar minutos e conferir que remover um vínculo preserva a tarefa. Abrir a visão anual e verificar que cada conquista elegível aparece uma vez com a precisão disponível.

**Passagem.** Registrar políticas de Storage, configuração por nome de variável quando houver, contrato de vínculo com Tarefas, origem da conquista anual e resultado da avaliação de metadados e demais integrações.

A [migração de integrações](../supabase/migrations/20270101000002_ritmo_library_integrations.sql) preserva `notes` e acrescenta seis campos por ciclo. O [contrato](features/biblioteca.md#contrato) descreve o bucket privado, as notas e o vínculo. A política de Storage permite ler e apagar somente na pasta da conta e exige obra própria para inserir ou substituir. O arquivo ocupa o caminho da obra e não há ponteiro de arquivo para sincronizar. A remoção confirmada precede a exclusão da obra. A Open Library retornou HTTP 200 e permitiu CORS. A busca por ISBN oferece revisão antes de aplicar título, autoria e URL de capa. Nenhuma variável adicional.

| Integração avaliada | Resultado |
| --- | --- |
| Tarefas e projetos | Menu de tarefas abertas, inclusive as de projeto. Uma obra por tarefa via `library_task_links`. O projeto mantém seus marcos e seu progresso por tarefa. |
| Categorias | A tarefa mantém sua categoria avulsa ou herdada do projeto. O texto de gênero da obra continua independente do cadastro de categorias. |
| Metas | As sessões da tarefa entram nas metas de páginas, horas e dias pela data da sessão. A meta de livros continua por obra concluída no ano. |
| Planejamento anual | A agenda anual agrega pontos e tarefas. Marcos e feitos apresenta `library_achievements` em seção própria, uma linha por ciclo com ano conhecido, sem inserir marcos manuais. |
| Registro de tempo | `completeTask` oferece o último ciclo da obra ativa. `ritmo_task_reading` reutiliza a RPC de sessões, com o UUID da tarefa como chave estável. Somente a sessão registra tempo efetivo. |
| Relatórios | Esforço, pontos e totais por categoria permanecem derivados de tarefas. Estatísticas de leitura usam sessões e ciclos. Excluir uma tarefa concluída pelo relatório preserva a sessão. |

## Fase 4 — Aceite e documentação

**Entrega.** Rodada integrada sobre as três fases anteriores, com regressões corrigidas e documentação técnica atualizada.

- Repetir os aceites das fases pelo fluxo normal do Ritmo. Cobrir as cinco áreas da Biblioteca, estados vazios e de erro, desktop e móvel, teclado e claro/escuro. Exercitar RLS de leitura e escrita, vínculos entre contas e capas com dois usuários em um ambiente Supabase de teste.
- Verificar todas as migrações em sequência com dados pré-existentes. Rodar `npm test`, `npm run typecheck` e `npm run build`. No PowerShell, usar `npm.cmd` se necessário. O checkout atual não tem script de lint. Registrar comandos, resultados e limitações de ambiente.
- Conferir a ficha do módulo, índice, referências de arquitetura, banco, API e regras de negócio afetadas, além do changelog. Documentar nomes de variáveis e exemplos fictícios quando necessários. Entregar o resumo final com arquivos, migrações, verificações e pendências.

**Aceite.** Os cenários das fases 1 a 3 passam no ambiente de teste e a Biblioteca funciona pelo menu principal. O relatório de entrega permite localizar todas as migrações e reproduzir as verificações disponíveis.

## Registro de passagem

Preencha a linha da fase ao entregá-la. Registre decisões de contrato na seção da fase quando afetarem o trabalho seguinte.

| Fase | Branch ou commit | Arquivos, migrações e contratos | Verificações e resultado | Pendências |
| --- | --- | --- | --- | --- |
| 1 | `biblioteca-fase-1` | [Ficha e contrato](features/biblioteca.md#contrato), [migração](../supabase/migrations/20270101000000_ritmo_library.sql), rota `/biblioteca` e [testes](../test/library.test.mjs). Base confirmada em `1fb1840`. | `npm.cmd test -- "test/*.test.mjs"` (64 passaram), `npm.cmd run typecheck` e `npm.cmd run build` (passaram). Aceite em Chromium sobre a aplicação compilada e a migração em PGlite. Dois papéis autenticados exercitaram RLS, escritas e FK composta no banco. | Repetir o aceite de integração com Auth e PostgREST de um Supabase de teste. O aceite local simulou essas duas interfaces. |
| 2 | `biblioteca-fase-2` | [Migração de sessões, metas e áudio](../supabase/migrations/20270101000001_ritmo_library_sessions.sql), [contrato](features/biblioteca.md#contrato), Visão geral, Histórico anual, Estatísticas e trajetória na rota `/biblioteca`. Dependência confirmada em `88d44c7`. | `npm.cmd test -- "test/*.test.mjs"` (66 passaram), `npm.cmd run typecheck`, `npm.cmd run build` e `git diff --check` passaram. Aceite em Chromium sobre a aplicação compilada, com Auth e PostgREST simulados e escritas em PGlite. | Repetir o aceite com Auth e PostgREST de um Supabase de teste. |
| 3 | `biblioteca-fase-3` | Fases 1 e 2 confirmadas em `88d44c7` e `2fa16ad`. [Migração, integrações e decisões](#fase-3--anotações-capas-e-integrações), [ficha](features/biblioteca.md#contrato) e [componentes](COMPONENTS.md). | 68 testes, typecheck, build e verificação do diff passaram. [Aceite em Chromium com Supabase local](#aceite-local-da-fase-3). | Sem pendências do aceite da fase 3. Aplicação remota da migração fica para o deploy. |
| 4 | `main` sobre `91b5572` | Fases 1 a 3 presentes. [Ficha](features/biblioteca.md), arquitetura, banco, API, changelog e este registro. Sem nova migração. | [Aceite integrado aprovado](#aceite-integrado-da-fase-4), 68 testes versionados, typecheck, build e diff passaram. | Sem pendências de aceite. Deploy fora da fase. |

### Aceite local da fase 1

- Pelo menu principal, cadastrei uma obra em **Quero ler**, iniciei em dezembro, avancei a página, pausei, retomei e concluí em janeiro. Registrei uma releitura com apenas o ano de 2010 e outra obra com ano desconhecido.
- No histórico de 2010, conferi uma obra distinta e duas conclusões da mesma obra. Na trajetória, conferi dois títulos distintos, três ciclos concluídos, agrupamentos, linha do tempo e Ano desconhecido. A data, a posição, a avaliação e as anotações do primeiro ciclo foram preservadas. O arquivamento retirou a obra da estante ativa e manteve os totais. O navegador exercitou o cancelamento da exclusão e o teste SQL verificou a cascata da exclusão efetiva.
- Em PGlite, testei rollback do cadastro inválido, reenvio do mesmo UUID, edição desatualizada, leitura e escrita isoladas, vínculo proibido pela RPC e pela FK, e acesso anônimo recusado. A suíte principal aplicou a migração na sequência das anteriores, com dados preexistentes.
- Em Chromium, conferi estante preenchida e formulário em 390 px nos temas Dia e Noite, navegação pelo menu, abertura por Enter, fechamento por Escape, restauração de foco e tentativa de recarregar após falha.

### Aceite local da fase 2

- Pelo menu principal, registrei sessões em dezembro e janeiro no mesmo ciclo e duas sessões no mesmo dia. Conferi dias únicos, páginas e horas pela data da sessão. Depois usei avanço rápido pela Visão geral e conferi que a meta de páginas ficou igual. Apliquei e editei metas pelos formulários.
- Concluí duas leituras da mesma obra no mesmo ano, uma com dia exato e outra com apenas o ano. A meta contou uma obra, o histórico contou duas conclusões e a distribuição mensal manteve a segunda sem mês. Registrei uma conclusão sem ano, conferi sua presença na trajetória e comparei dezembro com janeiro pelos totais anuais.
- No detalhe, conferi a mensagem de dados insuficientes para previsão. No audiolivro, registrei uma sessão em minutos de áudio e outra em percentual. Conferi a conversão sugerida com a duração total conhecida, o tempo efetivo e a exclusão das sessões de áudio da meta de páginas.
- Em PGlite, apliquei a migração sobre dados da fase 1. Testei isolamento de sessões e metas entre usuários, acesso anônimo recusado, vínculo composto, rollback, reenvio, versão desatualizada, posição preservada com sessão anterior, arquivamento, cascata e cálculo de previsão com dados suficientes.
- Em Chromium, conferi duas contas com dados separados, formulário e comparação em 390 px, temas Dia e Noite, Enter, Escape, restauração de foco e nova tentativa após erro de consulta.

### Aceite local da fase 3

- Apliquei as migrações em uma instância local descartável do Supabase com Auth, PostgreSQL, PostgREST e Storage. Executei o Ritmo compilado em Chromium. A consulta por ISBN retornou título, autores e capa, mantendo o formulário intacto até aplicar a sugestão.
- Cadastrei uma obra e uma releitura. Editei as seis seções da segunda leitura e conferi o arquivo Markdown baixado, os acentos, a referência de página e a separação das notas do primeiro ciclo.
- Enviei, substituí e removi uma capa pela interface. Com a segunda conta tentei baixar, sobrescrever e apagar o arquivo via SDK. Conferi os bytes originais com a primeira conta. O bucket recusou tipo não permitido e tamanho acima de 2 MiB. Uma imagem corrompida foi recusada antes da troca. Conferi o detalhe a 390 px.
- Vinculei, desvinculei e vinculei novamente sem perder a tarefa. Concluí pela lista e pelo foco. Simulei resposta perdida após gravar e reenviei pelo formulário. Duas sessões distintas de 12 minutos somaram 24. Em Marcos e feitos apareceram duas leituras da mesma obra, uma com dia e outra só com ano.
- `npm.cmd test -- "test/*.test.mjs"` passou com 68 testes. PGlite verificou RLS, vínculo entre contas recusado, preservação de pontos e esforço, exclusões, ano desconhecido e reenvios. `npm.cmd run typecheck`, `npm.cmd run build` e `git diff --check` passaram.

### Aceite integrado da fase 4

Checkout conferido em 01/01/2027. As três entregas estão em `main`, na ordem [obras e ciclos](../supabase/migrations/20270101000000_ritmo_library.sql) (`88d44c7`), [sessões e metas](../supabase/migrations/20270101000001_ritmo_library_sessions.sql) (`2fa16ad`) e [integrações](../supabase/migrations/20270101000002_ritmo_library_integrations.sql) (`91b5572`). A rodada não revelou regressões no aplicativo. Índice e regras de negócio conferidos e mantidos.

**Como repetir**

1. Com as dependências instaladas, rode `npm.cmd test` e `npm.cmd run typecheck`. Passaram 69 testes locais, incluindo um arquivo temporário alheio à Biblioteca. O recorte reproduzível `npm.cmd test -- "test/*.test.mjs"` passou com 68. [tasks.test.mjs](../test/tasks.test.mjs) aplicou os 29 SQL em sequência no PGlite com tarefas inseridas após a quarta migração e [Storage simulado](../test/storage.sql). [library.test.mjs](../test/library.test.mjs) verificou também dados de fases anteriores. Não há script de lint.
2. Com Docker e Supabase CLI, crie uma pasta vazia `tmp/biblio4`, rode `supabase init --workdir tmp/biblio4` e copie [migrations](../supabase/migrations/) para `tmp/biblio4/supabase/migrations`. Rode `supabase start --workdir tmp/biblio4 -x imgproxy,mailpit,postgres-meta,studio,edge-runtime,logflare,vector,supavisor`. As 29 migrações passaram também nessa base nova, com Auth, PostgreSQL, PostgREST e Storage reais.
3. No terminal de teste, use a URL da API e a chave pública local de `supabase status --workdir tmp/biblio4` em `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` antes de compilar. Rode `npm.cmd run build` e `npm.cmd run start -- --hostname 127.0.0.1`. O build passou. O aceite usou Chrome headless com roteiros temporários de Playwright e o servidor Next em portas locais separadas.
4. Repita os roteiros das [fases 1](#aceite-local-da-fase-1), [2](#aceite-local-da-fase-2) e [3](#aceite-local-da-fase-3) com pares de contas fictícias novas. Entre pelo menu principal. Para testar recuperação, intercepte a consulta de obras com HTTP 403, libere a consulta e escolha **Tentar novamente**. Para testar reenvio, descarte a primeira resposta de `ritmo_task_reading` após sucesso no servidor e reenvie no formulário.
5. Encerre o servidor e rode `supabase stop --workdir tmp/biblio4 --no-backup` apenas nessa instância descartável. Verifique as alterações com `git diff --check`.

**Resultados observados**

- Nas cinco áreas, com dados e vazias, a navegação por teclado funcionou sem transbordamento horizontal a 390 e 1.340 px nos temas Dia e Noite. Enter abriu o formulário, Escape devolveu o foco e a nova tentativa recuperou a consulta.
- Quero ler, início em dezembro, avanço, pausa, retomada e conclusão em janeiro de 2010 preservaram o primeiro ciclo após releitura e arquivamento. A trajetória incluiu a conclusão sem ano. Duas conclusões da mesma obra em 2024 valeram uma obra na meta. A comparação separou 20 páginas em dezembro de 2023 e 10 em janeiro de 2024. Duas sessões no mesmo dia contaram um dia. Avanço rápido e áudio não somaram páginas. A previsão indicou dados insuficientes e 30 de 120 minutos de áudio sugeriram 25%.
- A busca por ISBN só alterou o formulário após confirmação. O Markdown da releitura manteve acentos e referência de página sem incluir notas do primeiro ciclo. Upload, substituição e remoção funcionaram. A segunda conta não conseguiu baixar, sobrescrever nem apagar a capa e os bytes originais permaneceram intactos. A leitura e a edição de registros alheios não retornaram linhas. A RPC recusou ciclo em obra alheia. RLS bloqueou tarefa alheia e a FK composta recusou obra alheia em tarefa aberta da própria conta.
- Desvincular preservou a tarefa. Lista e foco geraram duas sessões de 12 minutos, total de 24 mesmo após reenvio. Marcos e feitos mostrou uma conquista por ciclo elegível, com dia exato ou apenas ano.

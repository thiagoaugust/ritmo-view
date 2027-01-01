# Biblioteca

Abra **Biblioteca** no menu do Ritmo ou acesse `/biblioteca`. Para cadastrar, informe título e status. Expanda **Dados da obra** para autoria, capa por URL HTTPS, ISBN, editora, formato e outros metadados. A estante oferece prateleiras por status e favoritos, lista compacta, busca e filtros. Quando a URL está vazia ou indisponível, a obra ganha uma capa com o próprio título.

Preencha **Total de páginas** abaixo do título ao cadastrar ou em **Editar obra**. Informe a página atual pelo **Avanço rápido** ou registre uma sessão. A estante e o detalhe mostram o progresso de cada leitura, por exemplo, **Página 75 de 120 · 62,5%**. O percentual só aparece quando o total e a posição são conhecidos.

Em **Minha estante**, abra **Filtros** para buscar, ordenar e filtrar as obras. O painel começa fechado. Recolhê-lo mantém a busca e os filtros aplicados.

Use o menu do card para iniciar, pausar, retomar, concluir, alterar status ou registrar avanço rápido. A abertura de um ciclo e a conclusão sugerem a data atual de São Paulo. A conclusão aceita dia, ano ou ano desconhecido. No detalhe, revise os metadados da obra e os dados de cada leitura. **Iniciar releitura** abre outro ciclo após concluir ou abandonar o anterior.

Escolha **Registrar sessão** no menu da obra em leitura ou no detalhe do ciclo. Informe data, posições inicial e final e tempo efetivo em minutos. As observações são opcionais. Para audiolivros, a posição pode ser em minutos de áudio ou percentual. A duração total de áudio fica nos dados da obra e é opcional. **Avanço rápido** altera a posição atual sem registrar uma sessão.

**Visão geral** reúne metas opcionais por ano, leitura atual, últimas conclusões com ano, próximas leituras, categorias e evolução mensal. **Histórico anual** mostra as capas e os indicadores do ano. **Estatísticas** compara dois anos. No detalhe do ciclo, consulte as sessões, a posição, o avanço restante, a média e a velocidade na unidade em uso e a previsão quando houver dados suficientes.

**Minha vida em livros** reúne os acumulados, destaques, agrupamentos, linha do tempo das datas conhecidas e a seção **Ano desconhecido**. Arquive pelo detalhe ou pelo menu do card para preservar ciclos, sessões e estatísticas. A estante pode alternar para obras arquivadas e restaurá-las. A exclusão definitiva exige confirmação e remove as sessões em cascata.

## Anotações, capas e integrações

No detalhe, escolha **Editar leitura** no ciclo desejado para acrescentar resumo, aprendizados, trechos, reflexões, ideias para aplicar e referências de página. Cada campo aceita até 4.000 caracteres. **Exportar Markdown** baixa um arquivo UTF-8 com os dados da obra, a leitura escolhida e suas seções preenchidas, inclusive anotações anteriores. Abra o arquivo no cofre do Obsidian.

Em **Dados da obra**, informe o ISBN e acione a busca para consultar a Open Library. Revise título, autoria e link da capa antes de aplicar. A consulta envia apenas o ISBN normalizado como dado da obra. A imagem sugerida usa URL pública externa. É possível preencher ou corrigir tudo manualmente.

No detalhe da obra salva, envie uma capa privada JPEG, PNG ou WebP de até 2 MiB. A substituição usa o mesmo caminho no Storage. A remoção exige confirmação e volta a usar a URL ou a capa com título. Remova o arquivo antes da exclusão definitiva da obra. Se uma operação falhar, atualize a Biblioteca para conferir o estado e tente novamente.

No menu de uma tarefa aberta, escolha **Vincular livro** e selecione uma obra ativa. Para desfazer, escolha **Sem vínculo** e confirme. Após concluir na lista ou no foco, registre a sessão no ciclo mais recente ou pule. Obras arquivadas ficam fora da oferta. [Marcos e feitos](marcos-e-feitos.md) exibe as leituras concluídas no ano em seção própria.

## Contrato

- A [migração de integrações](../../supabase/migrations/20270101000002_ritmo_library_integrations.sql) mantém `notes` e acrescenta `summary`, `lessons`, `excerpts`, `reflections`, `ideas` e `page_refs` na edição versionada do ciclo. `readingMarkdown` gera a exportação.
- O bucket privado `library-covers` usa o caminho `<user_id>/<book_id>`. A view `library_covers` expõe os metadados sob RLS. O SDK baixa a imagem autenticada e a interface libera a URL local ao desmontar. A busca externa e o Storage dispensam variáveis adicionais.
- `library_task_links` associa uma tarefa a uma obra por conta. `ritmo_task_reading` valida a conclusão e o vínculo, usa o UUID da tarefa como UUID da sessão e grava `library_sessions.task_id` na mesma transação. Excluir a tarefa preserva a sessão com origem nula. Excluir a obra preserva a tarefa e remove os vínculos. O fluxo manual segue disponível.
- `library_books` guarda a obra. `library_cycles` guarda os ciclos. `Book`, `Cycle` e os tipos de gravação estão em [library-model.ts](<../../app/(workspace)/biblioteca/library-model.ts>). Use `cycle_number` para identificar o ciclo mais recente. A FK usa a conta e a obra.
- Os status são `want`, `reading`, `paused`, `completed` e `abandoned`. As conclusões são os ciclos com status `completed`. `completion_precision` recebe `day` com `completed_on`, `year` com `completed_year` ou `unknown` com ambos os campos nulos. Nos outros status, os três campos de conclusão ficam nulos. `completionYear` é a referência para as agregações do cliente.
- `position` guarda a página atual inteira, inclusive zero. `audio_unit` e `audio_position` guardam o marcador de áudio em `minutes` ou `percent` (inteiro de 0 a 100). `audio_minutes` guarda a duração total opcional na obra e permite converter entre as unidades de áudio. O campo `duration_minutes` da sessão mede o tempo efetivo, inclusive para audiolivros. Avaliação de 1 a 5 e anotações básicas ficam no ciclo.
- `library_sessions` guarda o intervalo efetivamente registrado e `library_goals` guarda metas por ano. A gravação da sessão usa `ritmo_add_library_session` com UUID do cliente e versão do ciclo. Metas em branco ficam nulas. [API](../API.md#biblioteca-pessoal)
- `authors` e `tags` são listas de texto e `category` é texto do catálogo da obra. Os agrupamentos usam os metadados atuais da obra. No agrupamento por autoria, uma obra com coautoria aparece nas entradas de cada autor. Os totais da trajetória continuam distintos por UUID.
- [Banco](../DATABASE.md#permissões) e [Regras de negócio](../BUSINESS_RULES.md#biblioteca) descrevem as permissões, o comportamento das sessões retroativas e a origem das métricas.

## Código e verificação

[library.tsx](<../../app/(workspace)/biblioteca/library.tsx>) monta as visões e consulta o Supabase na sessão do Ritmo. `addSession({ book, cycle })` abre o formulário `ProgressFields` no modo sessão. [library-forms.tsx](<../../app/(workspace)/biblioteca/library-forms.tsx>) oferece os campos e `readSession`. [library-model.ts](<../../app/(workspace)/biblioteca/library-model.ts>) calcula os indicadores reaproveitados pelas visões de [library-stats.tsx](<../../app/(workspace)/biblioteca/library-stats.tsx>). A interface reaproveita `Modal`, `ActionMenu`, `ProgressBar` e `Loading`.

Rode `npm test -- test/library.test.mjs` para os contratos de banco, histórico, sessões e metas. A suíte de [tarefas](../../test/tasks.test.mjs) também aplica as migrações da Biblioteca depois das anteriores, com dados preexistentes. O [aceite integrado](../PLANO-BIBLIOTECA.md#aceite-integrado-da-fase-4) reúne as migrações, os comandos e o roteiro para repetir a verificação no Supabase local.

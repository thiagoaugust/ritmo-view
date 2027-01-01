# Biblioteca

Abra **Biblioteca** no menu do Ritmo ou acesse `/biblioteca`. Para cadastrar, informe título e status. Expanda **Dados da obra** para autoria, capa por URL HTTPS, ISBN, editora, páginas, formato e outros metadados. A estante oferece prateleiras por status e favoritos, lista compacta, busca e filtros. Quando a URL está vazia ou indisponível, a obra ganha uma capa com o próprio título.

Use o menu do card para iniciar, pausar, retomar, concluir, alterar status ou registrar avanço rápido. A abertura de um ciclo e a conclusão sugerem a data atual de São Paulo. A conclusão aceita dia, ano ou ano desconhecido. No detalhe, revise os metadados da obra e os dados de cada leitura. **Iniciar releitura** abre outro ciclo após concluir ou abandonar o anterior.

**Histórico anual** mostra as conclusões do ano selecionado e os totais de obras distintas e ciclos. **Minha vida em livros** reúne as conclusões, com agrupamentos, linha do tempo das datas conhecidas e seção **Ano desconhecido**. Arquive pelo detalhe ou pelo menu do card para preservar esse histórico. A estante pode alternar para obras arquivadas e restaurá-las. A exclusão definitiva exige confirmação no detalhe.

## Contrato

- `library_books` guarda a obra. `library_cycles` guarda os ciclos. `Book`, `Cycle` e os tipos de gravação estão em [library-model.ts](<../../app/(workspace)/biblioteca/library-model.ts>). Use `cycle_number` para identificar o ciclo mais recente. A FK usa a conta e a obra.
- Os status são `want`, `reading`, `paused`, `completed` e `abandoned`. As conclusões são os ciclos com status `completed`. `completion_precision` recebe `day` com `completed_on`, `year` com `completed_year` ou `unknown` com ambos os campos nulos. Nos outros status, os três campos de conclusão ficam nulos. `completionYear` é a referência para as agregações do cliente.
- `position` guarda a página atual inteira, inclusive zero. O campo é opcional. O avanço rápido atualiza a posição do ciclo sob controle de versão. Avaliação de 1 a 5 e texto de anotações ficam no mesmo ciclo. O progresso por duração ou percentual de áudio entra na fase 2.
- `authors` e `tags` são listas de texto e `category` é texto do catálogo da obra. Os agrupamentos usam os metadados atuais da obra. No agrupamento por autoria, uma obra com coautoria aparece nas entradas de cada autor. Os totais da trajetória continuam distintos por UUID.
- [Banco](../DATABASE.md#permissões) e [API](../API.md#biblioteca-pessoal) descrevem as permissões, a transação de criação, o reenvio e as edições por versão.

## Código e verificação

[library.tsx](<../../app/(workspace)/biblioteca/library.tsx>) monta as visões e consulta o Supabase na sessão do Ritmo. [library-forms.tsx](<../../app/(workspace)/biblioteca/library-forms.tsx>) implementa os campos de obra, leitura e avanço rápido. A interface reaproveita `Modal`, `ActionMenu`, `ProgressBar` e `Loading`.

Rode `npm test -- test/library.test.mjs` para os contratos de banco e histórico. A suíte de [tarefas](../../test/tasks.test.mjs) também aplica a migração da Biblioteca depois das anteriores, com dados preexistentes. O [registro de passagem](../PLANO-BIBLIOTECA.md#registro-de-passagem) registra o aceite e o ambiente usado.

# Ritmo

Gerenciador pessoal de tarefas com Entrada, Hoje, Semana, Mês e Ano. Semana, Mês e Ano mostram pontos e tarefas concluídas por prioridade, com totais do período. O detalhamento é por dia na visão Semana, por semana de segunda a domingo na visão Mês e por mês na visão Ano.

## Configuração

1. Use Node.js 22 e execute `npm ci`.
2. Crie um projeto no Supabase e aplique [as migrações SQL](supabase/migrations) em ordem pelo SQL Editor ou pela CLI.
3. Copie `.env.example` para `.env.local` e preencha a URL do projeto e a chave publicável do Supabase.
4. Habilite o provedor de e-mail no Supabase Auth e configure a URL do site e as URLs de redirecionamento. Para desenvolvimento, inclua `http://localhost:3000`. Para usar nos dois dispositivos, publique o app em HTTPS e use a mesma conta em ambos.
5. Execute `npm run dev` e abra [localhost:3000](http://localhost:3000).

[Configuração de autenticação por e-mail no Supabase](https://supabase.com/docs/guides/auth/passwords)

## Importar tarefas pela interface

Após entrar no Ritmo, clique em **Importar JSON**, selecione um arquivo no formato de [tarefas.exemplo.json](tarefas.exemplo.json) e clique em **Importar tarefas**. Para registrar uma atividade já feita, use `"status": "completed"` e informe a data em que a concluiu em `scheduled_on`. As conclusões e os pontos aparecem nos totais de **Semana**, **Mês** e **Ano** do período correspondente. O arquivo pode conter de 1 a 100 tarefas e ter até 256 KiB.

## Criar tarefas por API

Use `POST /api/tasks` com `Authorization: Bearer <access_token>`. Use o `access_token` da sessão da conta que receberá as tarefas. Com o SDK do Supabase, ele vem em `data.session.access_token` após `signInWithPassword`. [Autenticação com e-mail e senha](https://supabase.com/docs/reference/javascript/auth-signinwithpassword)

```sh
curl http://localhost:3000/api/tasks \
  -H "Authorization: Bearer $RITMO_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  --data '{"tasks":[{"title":"Revisar anotações"},{"title":"Preparar relatório","priority":2}]}'
```

Envie de 1 a 100 tarefas por requisição, com um corpo de até 256 KiB. `title` é obrigatório e aceita até 160 caracteres. `priority` aceita de `1` a `4` e usa `4` por padrão. `scheduled_on` usa o formato `AAAA-MM-DD` e as regras de data seguem o fuso de São Paulo. `scheduled_time` aceita `HH:MM` ou `HH:MM:SS` e requer uma data.

- `status: "open"` é o padrão. Aceita agendamento a partir de hoje. Sem data, a tarefa entra em **Entrada**.
- `status: "completed"` exige a data de conclusão em `scheduled_on`, que pode ser hoje ou qualquer dia anterior. A conclusão recebe a pontuação normal da prioridade no dia informado.

A resposta `200` contém `{"ids":[...]}` na ordem do envio. Para reenviar um lote sem duplicar tarefas, gere um UUID diferente no campo `id` de cada tarefa e reutilize esses UUIDs nas tentativas seguintes. Um UUID que já pertence à conta retorna o mesmo ID. Quando o `id` é omitido, a API gera um novo UUID a cada envio.

O lote é gravado inteiro ou revertido. A API retorna `400` para JSON inválido, `401` para token ausente ou inválido, `403` para acesso negado, `413` para um corpo acima do limite, `415` para um tipo de conteúdo diferente de `application/json`, `422` para tarefas ou lotes inválidos e `503` se o serviço estiver indisponível.

Em uma instalação existente, aplique [a migração de importação de tarefas concluídas](supabase/migrations/20261223000003_ritmo_import_completed_tasks.sql) no Supabase. Ela requer [a migração da API em lote](supabase/migrations/20261223000001_ritmo_create_tasks.sql).

Se receber `503` indicando que a função de lotes está indisponível, execute `select to_regprocedure('public.ritmo_create_tasks(jsonb)');` no SQL Editor do projeto configurado no `.env.local`. Se o resultado for `NULL`, aplique a migração da API. Se a função aparecer, execute `notify pgrst, 'reload schema';` no mesmo editor e teste novamente. [Como atualizar o cache do PostgREST](https://supabase.com/kb/troubleshooting/refresh-postgrest-schema)

Para importar tarefas por script no Windows, adicione o e-mail e a senha da sua conta no Ritmo ao `.env.local`.

```dotenv
RITMO_TEST_EMAIL="voce@example.com"
RITMO_TEST_PASSWORD="sua-senha"
```

Edite [scripts/tarefas.json](scripts/tarefas.json) e, com o Ritmo rodando em `http://localhost:3000`, execute em outro terminal.

```powershell
npm.cmd run test:api
```

O script envia a lista `tasks` do arquivo e imprime os IDs devolvidos pela API. Para importar outro arquivo, use `npm.cmd run test:api -- ".\outro arquivo.json"`.

## Verificação

`npm test` aplica as migrações em PostgreSQL embarcado para verificar pontuação, reagendamento, cancelamento, gravação em lote, repetição de solicitações e isolamento entre contas. `npm run typecheck` verifica os tipos. `npm run build` gera a versão de produção.

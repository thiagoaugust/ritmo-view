# Ritmo

[Índice da documentação técnica](docs/INDEX.md)

Gerenciador pessoal de tarefas com Entrada, Hoje, Semana, Mês e Ano. Semana, Mês e Ano mostram pontos e tarefas concluídas por prioridade, com totais do período. O detalhamento é por dia na visão Semana, por semana de segunda a domingo na visão Mês e por mês na visão Ano.

Em [Treinos](docs/features/treinos.md), consulte a agenda esportiva, prescreva corridas, musculação e fortalecimento para corrida, cadastre exercícios e fichas na biblioteca e registre as execuções. Use o perfil esportivo e o planejamento para organizar disponibilidade, objetivos, provas e ciclos. Em Evolução, acompanhe a aderência, a carga interna e os resultados semanais de cada modalidade.

Na [Biblioteca](docs/features/biblioteca.md), organize sua estante, atualize as leituras em andamento e acompanhe o histórico de conclusões e releituras.

Abra o treino original por **Hoje** ou **Consultar data**. O calendário esportivo inclui tarefas agendadas e destaca coincidências de horário. Vincule um objetivo a um projeto no Planejamento e consulte as marcações de sono e hidratação na recuperação.
Em Avaliações, acompanhe a recuperação diária, revise entrevistas e consulte as decisões sobre o plano.

## Esforço estimado

Defina o esforço ao criar, editar ou refinar uma tarefa. A lista exibe a duração estimada ao lado da prioridade. Na conclusão, o nível soma ao total a mesma quantidade de pontos, de +1 no E1 a +8 no E8.

| Nível | Tempo estimado |
| --- | --- |
| E1 | 15 min |
| E2 | 30 min |
| E3 | 1 h |
| E4 | 2 h |
| E5 | 3 h |
| E6 | 4 h |
| E7 | 6 h |
| E8 | 8 h |

A base da conclusão é de 50, 40, 30, 20 ou 10 pontos para P0 a P4, respectivamente. Concluir com antecedência soma 1 ponto. Uma P2 com E6 rende 36 pontos no dia ou 37 com antecedência. [Regras de pontuação](docs/BUSINESS_RULES.md#datas-e-pontuação)

## Configuração

1. Use Node.js 22 e execute `npm ci`.
2. Crie um projeto no Supabase e aplique [as migrações SQL](supabase/migrations) em ordem pelo SQL Editor ou pela CLI.
3. Crie `.env.local` com `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Se houver um `.env.example` local, use-o como modelo.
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
  --data '{"tasks":[{"title":"Revisar anotações"},{"title":"Preparar relatório","priority":2,"effort_level":6}]}'
```

Envie de 1 a 100 tarefas por requisição, com um corpo de até 256 KiB. `title` é obrigatório e aceita até 160 caracteres. `priority` aceita de `1` a `4` e usa `4` por padrão. `scheduled_on` usa o formato `AAAA-MM-DD` e as regras de data seguem o fuso de São Paulo. `scheduled_time` aceita `HH:MM` ou `HH:MM:SS` e requer uma data.

- `effort_level` é opcional e aceita um inteiro de `1` a `8`. Omitir o campo ou enviar `null` cria a tarefa sem estimativa.
- `status: "open"` é o padrão. Aceita agendamento a partir de hoje. Sem data, a tarefa entra em **Entrada**.
- `status: "completed"` exige a data de conclusão em `scheduled_on`, que pode ser hoje ou qualquer dia anterior. A pontuação da prioridade e o bônus de esforço são registrados no dia informado.

A resposta `200` contém `{"ids":[...]}` na ordem do envio. Para reenviar um lote sem duplicar tarefas, gere um UUID diferente no campo `id` de cada tarefa e reutilize esses UUIDs nas tentativas seguintes. Um UUID que já pertence à conta retorna o mesmo ID. Quando o `id` é omitido, a API gera um novo UUID a cada envio.

O lote é gravado inteiro ou revertido. A API retorna `400` para JSON inválido, `401` para token ausente ou inválido, `403` para acesso negado, `413` para um corpo acima do limite, `415` para um tipo de conteúdo diferente de `application/json`, `422` para tarefas ou lotes inválidos, `429` ao atingir uma cota e `503` se o serviço estiver indisponível.

Cada conta pode enviar até 12 requisições de importação por janela de 1 minuto e criar até 1.000 tarefas por janela de 24 horas. A cota de criação inclui tarefas cadastradas pela interface e pela API. Reenviar um lote com os mesmos IDs usa uma requisição, mas só tarefas novas contam para a cota de criação. Em resposta a `429`, aguarde o tempo em segundos indicado por `Retry-After`.

O [workflow de produção](docs/features/deploy-saude.md) aplica as migrações pendentes antes da publicação na Vercel. Para instalações independentes, aplique as [migrações pendentes](supabase/migrations) em ordem antes de publicar. A rota usa a [migração das cotas](supabase/migrations/20261223000010_ritmo_task_quotas.sql).

Se receber `503` indicando que a função de lotes está indisponível, confira `ritmo_create_tasks(jsonb)` e `ritmo_reserve_task_import()` com `to_regprocedure` no SQL Editor. Com as funções instaladas, execute `notify pgrst, 'reload schema';` e teste novamente. [Como atualizar o cache do PostgREST](https://supabase.com/kb/troubleshooting/refresh-postgrest-schema)

Para importar tarefas por script no Windows, use os arquivos locais `scripts/test-api.ps1` e `scripts/tarefas.json`. A pasta `scripts/` é ignorada pelo Git. Se você tem esses arquivos, adicione o e-mail e a senha da sua conta no Ritmo ao `.env.local`.

```dotenv
RITMO_TEST_EMAIL="voce@example.com"
RITMO_TEST_PASSWORD="sua-senha"
```

Edite `scripts/tarefas.json` e, com o Ritmo rodando em `http://localhost:3000`, execute em outro terminal.

```powershell
npm.cmd run test:api
```

O script envia a lista `tasks` do arquivo e imprime os IDs devolvidos pela API. Para importar outro arquivo, use `npm.cmd run test:api -- ".\outro arquivo.json"`.

## Verificação

`npm test` aplica as migrações em PostgreSQL embarcado para verificar pontuação, reagendamento, cancelamento, gravação em lote, repetição de solicitações e isolamento entre contas. `npm run typecheck` verifica os tipos. `npm run build` gera a versão de produção.

`GET /api/health` retorna HTTP 200 com `status: "ok"` e `version` igual à versão do aplicativo. O GitHub Actions confirma pela API da Vercel que o domínio público de produção aponta para o deploy recém-publicado e valida a versão nesse domínio.

```sh
npm run validate:deploy -- https://url-do-deploy.vercel.app
```

Para validar manualmente uma URL `.vercel.app` protegida, disponibilize o segredo de automação como `VERCEL_AUTOMATION_BYPASS_SECRET` no ambiente do script. [Vercel Deployment Protection](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/protection-bypass-automation)

# APIs e integrações

## POST /api/tasks

Implementação em [app/api/tasks/route.ts](../app/api/tasks/route.ts). Envie `Authorization: Bearer <access_token>`, `Content-Type: application/json` e um objeto com `tasks` de 1 a 100 itens. Limite do corpo de 256 KiB aplicado durante a leitura do stream. Exemplo em [tarefas.exemplo.json](../tarefas.exemplo.json).

| Campo do item | Contrato |
| --- | --- |
| `id` | UUID opcional. Omissão ou `null` gera UUID. IDs repetidos no lote são rejeitados. Reenvio com o mesmo ID da conta reaproveita a tarefa existente |
| `title` | String obrigatória, aparada, com conteúdo e até 160 caracteres |
| `priority` | Inteiro de 1 a 4, padrão 4 |
| `effort_level` | Inteiro opcional de 1 a 8. Omissão ou `null` deixa sem estimação |
| `scheduled_on` | Data válida `YYYY-MM-DD`. Tarefa aberta aceita hoje ou depois e pode ficar sem data. Para concluída, é obrigatória e vai até hoje |
| `scheduled_time` | `HH:MM` ou `HH:MM:SS`, sempre com data |
| `status` | `open` por padrão ou `completed` |

Campos extras por item são rejeitados. A rota reserva uma requisição antes de ler o JSON, depois chama a RPC de criação em lote. A criação é atômica e a resposta `200` retorna `{ ids: [...] }` na ordem do envio. A reserva da requisição ocorre separadamente da transação do lote.

| Resposta de erro | Motivo |
| --- | --- |
| `400` | JSON inválido |
| `401` | Sessão ausente ou inválida, com `WWW-Authenticate: Bearer` |
| `403` | Acesso negado pelo Supabase |
| `413` | Corpo acima do limite |
| `415` | Tipo de conteúdo incompatível |
| `422` | Lote, item ou caracteres inválidos |
| `429` | Cota excedida, com `Retry-After` quando o banco fornece segundos válidos |
| `503` | Configuração ausente, RPC indisponível ou falha do serviço |

As cotas por conta são 12 requisições por janela de 1 min e 1.000 tarefas novas por 24 h. Só inserções efetivas consomem a cota de criação, compartilhada com o cadastro na interface. Veja [importação](features/importacao.md).

## GET /api/health

[app/api/health/route.ts](../app/api/health/route.ts) retorna `200`, `Cache-Control: no-store` e `{ status: "ok", version }` com a versão de [package.json](../package.json). Endpoint público sem consulta ao Supabase. Veja [deploy e saúde](features/deploy-saude.md).

## RPC e acesso a dados

O SDK usa a chave publicável e a sessão do usuário. As operações de escrita e suas permissões estão em [Banco](DATABASE.md#permissões).

| RPC pública vigente | Responsabilidade | Definição |
| --- | --- | --- |
| `ritmo_snapshot(selected_project_id?)` | Hoje, tarefas abertas, pontos do dia e catálogos. Com projeto, inclui histórico e marcos do detalhe | [Marcos de projeto](../supabase/migrations/20261227000000_ritmo_project_milestones.sql) |
| `ritmo_task(action, task_id, ...)` | Criar, editar, reagendar, concluir, cancelar, categorizar ou mover | [Esforço](../supabase/migrations/20261228000000_ritmo_task_effort.sql) |
| `ritmo_create_tasks(tasks)`, `ritmo_reserve_task_import()` | Criar lote e reservar cota de requisição | [Esforço](../supabase/migrations/20261228000000_ritmo_task_effort.sql), [cotas](../supabase/migrations/20261223000010_ritmo_task_quotas.sql) |
| `ritmo_category`, `ritmo_create_project` | Criar/excluir categoria e criar projeto | [Catálogos](../supabase/migrations/20261223000004_ritmo_projects.sql) |
| `ritmo_cancel_project`, `ritmo_archive_project`, `ritmo_project_milestone` | Cancelar, engavetar/desengavetar, criar/fechar marco | [Marcos de projeto](../supabase/migrations/20261227000000_ritmo_project_milestones.sql) |
| `ritmo_delete_project`, `ritmo_delete_completed_task` | Excluir projeto ou tarefa concluída | [Engavetamento](../supabase/migrations/20261223000013_ritmo_archive_projects.sql) |
| `ritmo_milestones(start_on, end_on)` | Listar registros pessoais no intervalo, sem carregar descrição | [Registros pessoais](../supabase/migrations/20261223000005_ritmo_milestones.sql) |
| `ritmo_habit_snapshot`, `ritmo_set_habit_done`, `ritmo_set_day_rating` | Ler painel e dia selecionado, gravar marcação ou nota | [Hábitos](../supabase/migrations/20261227232257_ritmo_habits.sql) |

Consultas diretas usam `score_events` no relatório de período e `tasks` no relatório por categoria. A interface grava detalhes em `milestones` e cria hábitos em `habits` diretamente pelo SDK, sob RLS.

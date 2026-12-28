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
| `ritmo_training`, `ritmo_training_history` | Gravar sessão e execução, desfazer alterações, consultar histórico | [Treinos](../supabase/migrations/20261228000001_ritmo_training.sql) |

Consultas diretas usam `score_events` no relatório de período e `tasks` no relatório por categoria. A interface grava detalhes em `milestones` e cria hábitos em `habits` diretamente pelo SDK, sob RLS.

### Treinos

`ritmo_training` recebe `action`, `session_id` e `operation_id` (UUIDs gerados pelo cliente), `origin` (`interface` ou `codex`), `expected_version` (obrigatória após `create`), `data` (objeto, padrão `{}`), `reason` (texto opcional, até 4.000 caracteres) e `undo_operation_id` (UUID do evento, obrigatório em `undo`). O banco identifica a conta pela sessão autenticada. A origem é declarada pelo cliente.

| `action` | Campos de `data` |
| --- | --- |
| `create` | Obrigatórios `modality`, `name` e `scheduled_on`. Opcionais `scheduled_time`, `planned_duration_minutes`, `planned_pse`, `objective`, `notes`, `instructions`, `justification` |
| `edit` | Campos de `create` exceto `scheduled_on` e `scheduled_time`. Omitir mantém o valor. `null` limpa um campo opcional |
| `reschedule` | `scheduled_on` obrigatório. `scheduled_time` omitido ou `null` deixa a sessão sem horário |
| `record_execution` | `status` (`completed` ou `partially_completed`) e `performed_on` obrigatórios. `performed_time`, `duration_minutes`, `pse` e `notes` opcionais. Uma correção substitui a execução e deixa os campos opcionais omitidos como ausentes |
| `start`, `miss`, `cancel`, `undo` | `{}` |

Use `YYYY-MM-DD` para datas e `HH:MM` ou `HH:MM:SS` para horários. O nome aceita até 160 caracteres. Os demais textos da prescrição e execução aceitam até 4.000. Durações usam minutos inteiros de 0 a 10.080 e PSE aceita valores de 0 a 10. Modalidades e consultas estão na [ficha de Treinos](features/treinos.md).

A resposta `{ session_id, operation_id, version }` identifica a versão gravada. Após timeout, reenvie a mesma operação com os mesmos argumentos para recuperar a resposta original. Alterar os argumentos com o mesmo `operation_id` é inválido. Em `409` (`PT409`), releia o estado antes de decidir se cabe uma nova operação. A projeção de `ritmo_training_history(session_id)` retorna ação, origem, horário do evento, versões, agenda anterior e posterior, `undoes_operation_id` e `is_effective_reschedule`.

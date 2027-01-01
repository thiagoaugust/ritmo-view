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

Uma nova tarefa com `status: "completed"` recebe os pontos vigentes de prioridade e esforço na data informada. [Regras de pontuação](BUSINESS_RULES.md#datas-e-pontuação)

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
| `ritmo_training`, `ritmo_training_history` | Gravar sessão, execução e corrida estruturada, desfazer alterações, consultar histórico | [Treinos](../supabase/migrations/20261228000001_ritmo_training.sql), [Corrida](../supabase/migrations/20261228000003_ritmo_running.sql) |
| `ritmo_training_profile`, `ritmo_save_training_profile`, `ritmo_training_plan`, `ritmo_save_training_plan` | Consultar e versionar perfil e planejamento esportivo | [Perfil e planejamento](../supabase/migrations/20261228000002_ritmo_training_planning.sql) |
| `ritmo_save_strength_catalog`, `ritmo_strength_history` | Gravar exercícios e fichas e consultar séries por exercício | [Musculação](../supabase/migrations/20261228000004_ritmo_strength.sql), [Fortalecimento](../supabase/migrations/20261228000005_ritmo_running_strength.sql) |
| `ritmo_save_training_assessment`, `ritmo_training_context` | Versionar recuperação e entrevistas, registrar decisões e consultar contexto esportivo por intervalo | [Avaliações](../supabase/migrations/20261228000006_ritmo_training_assessments.sql) |
| `ritmo_training_context` com `metrics_week` | Consultar evolução semanal integrada e resultados por modalidade | [Evolução](../supabase/migrations/20261228000007_ritmo_training_metrics.sql) |
| `ritmo_add_library_cycle(book_id, cycle_id, cycle, book?, previous_cycle_id?)` | Cadastrar obra com primeiro ciclo ou iniciar releitura | [Sessões e metas da Biblioteca](../supabase/migrations/20270101000001_ritmo_library_sessions.sql) |
| `ritmo_task_reading(source_task, book_id, cycle_id, expected_version, entry)` | Registrar uma sessão por tarefa concluída e vinculada | [Integrações da Biblioteca](../supabase/migrations/20270101000002_ritmo_library_integrations.sql) |
| `ritmo_add_library_session(book_id, cycle_id, session_id, expected_version, entry)` | Registrar sessão e atualizar a posição do ciclo em uma transação | [Sessões e metas da Biblioteca](../supabase/migrations/20270101000001_ritmo_library_sessions.sql) |

Consultas diretas usam `score_events` no relatório de período e `tasks` no relatório por categoria. A interface grava detalhes em `milestones` e cria hábitos em `habits` diretamente pelo SDK, sob RLS.

### Biblioteca pessoal

`ritmo_task_reading(source_task, book_id, cycle_id, expected_version, entry)` recebe a mesma entrada de `ritmo_add_library_session`. Requer tarefa concluída vinculada à obra da conta. Retorna o UUID da tarefa como identificador estável da sessão. O menu grava `task_id` e `book_id` em `library_task_links` enquanto a tarefa está aberta. [Migração](../supabase/migrations/20270101000002_ritmo_library_integrations.sql)

`ritmo_add_library_cycle` recebe UUIDs gerados pelo cliente e retorna o UUID do ciclo. Para cadastro, envie o objeto `book` com `title` e os metadados opcionais, além de `cycle` com `status` e os campos da leitura. Para releitura, envie `previous_cycle_id` do último ciclo concluído ou abandonado e omita `book`. Reenvie os mesmos UUIDs em caso de falha de transporte. Um ciclo já criado para a mesma obra é devolvido sem reaplicar o pedido.

O SDK lê `library_books`, `library_cycles`, `library_sessions` e `library_goals` sob RLS. Edição, arquivamento e exclusão da obra usam filtro por `id` e `version`. A edição e o avanço rápido do ciclo usam o mesmo filtro em `library_cycles`. O cadastro da obra também aceita `book.audio_minutes` como duração total em minutos. Um resultado vazio em uma edição sinaliza registro indisponível ou versão desatualizada.

Em `ritmo_add_library_session`, envie `session_id` gerado no cliente, os UUIDs da obra e do ciclo e a versão atual do ciclo em `expected_version`. `entry` contém `read_on` (`YYYY-MM-DD` até hoje em São Paulo), `unit` (`pages`, `minutes` ou `percent`), `start_position`, `end_position` (inteiros em ordem crescente, podendo ser iguais), `duration_minutes` (1 a 1.440) e `notes` opcional (até 4.000 caracteres). O retorno é o UUID da sessão. Reenvie o mesmo UUID após falha de transporte. Um reenvio para a mesma obra e ciclo devolve a sessão existente sem registrar tempo nem alterar posição novamente. Uma versão desatualizada em uma sessão nova retorna `40001`.

Crie metas com `year` e valores opcionais `books`, `pages`, `hours` (até uma casa decimal) e `days`. Edite com filtro por `year` e `version`, enviando `null` para limpar uma meta. O banco identifica a conta pela sessão e incrementa a versão após edição. O [contrato da Biblioteca](features/biblioteca.md#contrato) descreve as unidades reaproveitáveis.

### Treinos

`ritmo_training` recebe `action`, `session_id` e `operation_id` (UUIDs gerados pelo cliente), `origin` (`interface` ou `codex`), `expected_version` (obrigatória após `create`), `data` (objeto, padrão `{}`), `reason` (texto opcional, até 4.000 caracteres) e `undo_operation_id` (UUID do evento, obrigatório em `undo`). O banco identifica a conta pela sessão autenticada. A origem é declarada pelo cliente.

| `action` | Campos de `data` |
| --- | --- |
| `create` | Obrigatórios `modality`, `name` e `scheduled_on`. Opcionais `scheduled_time`, `planned_duration_minutes`, `planned_pse`, `objective`, `notes`, `instructions`, `justification`. Na corrida, aceita `running_type` e `running_blocks` |
| `edit` | Campos de `create` exceto `scheduled_on` e `scheduled_time`. Omitir mantém o valor. `null` limpa um campo opcional |
| `reschedule` | `scheduled_on` obrigatório. `scheduled_time` omitido ou `null` deixa a sessão sem horário |
| `record_execution` | `status` (`completed` ou `partially_completed`) e `performed_on` obrigatórios. `performed_time`, `duration_minutes`, `pse` e `notes` opcionais. Uma correção substitui esses campos. Na corrida, `running_results` omitido preserva os resultados estruturados e `null` os limpa |
| `start`, `miss`, `cancel`, `undo` | `{}` |

Use `YYYY-MM-DD` para datas e `HH:MM` ou `HH:MM:SS` para horários. O nome aceita até 160 caracteres. Os demais textos da prescrição e execução aceitam até 4.000. Durações usam minutos inteiros de 0 a 10.080 e PSE aceita valores de 0 a 10. Modalidades e consultas estão na [ficha de Treinos](features/treinos.md).

A resposta `{ session_id, operation_id, version }` identifica a versão gravada. Após timeout, reenvie a mesma operação com os mesmos argumentos para recuperar a resposta original. Alterar os argumentos com o mesmo `operation_id` é inválido. Em `409` (`PT409`), releia o estado antes de decidir se cabe uma nova operação. A projeção de `ritmo_training_history(session_id)` retorna ação, origem, horário do evento, versões, agenda anterior e posterior, `undoes_operation_id` e `is_effective_reschedule`.

A rota `/treinos` lê `training_sessions` e `training_executions` e usa `ritmo_training` para criar ou editar prescrições de corrida, musculação e fortalecimento e registrar execuções. A skill `ritmo` permite leitura das duas tabelas e acesso a `ritmo_training` e `ritmo_training_history` com a mesma conta. Veja os [comandos de terminal](features/treinos.md#terminal-do-codex).

#### Corrida estruturada

- Em `create` e `edit`, `running_type` aceita `recovery`, `easy`, `moderate`, `long`, `interval`, `fartlek`, `progression`, `threshold`, `hills`, `drills`, `test` e `race`.
- `running_blocks` usa a ordem da lista e exige um `running_type`. Cada bloco tem `kind` (`warmup`, `work`, `recovery`, `cooldown` ou `drill`). Use quando disponíveis `distance_m`, `duration_seconds`, `repetitions` (1 a 100, padrão 1), o par `pace_min_seconds` e `pace_max_seconds` (s/km), `target_hr` (bpm), `zone` (nome), `recovery_seconds`, `pse` e `instructions`. A lista aceita até 50 blocos.
- `running_results` aceita métricas em `overall` e uma lista `blocks` de objetos `{block, metrics, repetitions}`. Cada repetição realizada usa `{repetition, metrics}`. `block` e `repetition` começam em 1, precisam corresponder à prescrição e aparecem uma única vez no nível correspondente. Envie somente os blocos e as repetições que deseja registrar. `metrics` é opcional.
- Cada conjunto de métricas aceita `distance_m`, `time_seconds`, `pace_seconds` (s/km), `hr` (bpm), `cadence_spm` (passos/min), `power_w`, `ascent_m`, `descent_m` e `zone_seconds` (objeto de nome de zona para segundos). Omita uma métrica indisponível. `running_prescription_version` em `training_executions` identifica a versão da sessão usada na primeira execução e permanece igual nas correções.

Exemplo de `data` para uma execução parcial.

```json
{
  "status": "partially_completed",
  "performed_on": "2026-12-28",
  "running_results": {
    "overall": { "distance_m": 2200, "ascent_m": 0 },
    "blocks": [{ "block": 2, "repetitions": [{ "repetition": 1, "metrics": { "time_seconds": 96 } }] }]
  }
}
```

### Biblioteca e musculação

- `ritmo_save_strength_catalog` recebe `kind` (`exercise` ou `template`), `item_id`, `expected_version` (0 na criação), `operation_id`, `origin`, `data` e `reason` opcional. Retorna `item_id`, `operation_id` e `version`. Reenvio e conflito seguem as regras de Treinos.
- O exercício guarda `name`, `modalities` (uma ou mais modalidades), `categories`, `muscle_groups`, `equipment`, `description`, `technique`, `media_url` (HTTP ou HTTPS), `alternatives`, `progressions`, `regressions` e `notes`. Modalidades são códigos e os outros campos são texto. Para salvar uma ficha, envie `name` e `items`.
- Em `ritmo_training`, use `modality: "strength"` na criação. Envie `strength_template: {id, version}` com a versão vigente da ficha ou `strength_items` para prescrever diretamente, inclusive ao editar uma sessão planejada. Os itens usam a ordem da lista, de 1 a 50. Cada item tem `exercise_id`, `set_count` e os opcionais `primary_group`, `secondary_groups`, `reps_min`, `reps_max`, `load_mode`, `load_amount`, `load_unit`, `rest_seconds`, `rir`, `tempo`, `technique`, `instructions` e `alternatives`. A faixa de repetições exige os dois limites em ordem.
- `load_mode` aceita `bodyweight`, `assistance`, `free_weight`, `machine` e `band`. Valor e unidade são enviados juntos quando conhecidos. Use `kg` ou `lb`, ou `level` inteiro para elástico ou assistência. Peso corporal usa apenas a modalidade de carga. O zero informado fica registrado.
- Em `record_execution`, `strength_sets` substitui a lista inteira em uma transação. Omita o campo para preservar as séries em uma correção. Cada série tem `position` do exercício previsto, `set_number` único dentro daquela posição, `kind` (`warmup` ou `work`) e `completed` booleano. `load_mode`, `load_amount`, `load_unit`, `reps`, `rir`, `rest_seconds` e `notes` são opcionais. A lista aceita até 500 registros.
- Consulte `training_exercises`, `training_strength_templates`, `training_strength_prescriptions`, `training_strength_items` e `training_strength_sets` com a sessão da conta. A coluna `strength_prescription_id` da sessão aponta para os itens vigentes. Em `ritmo_strength_history(exercise_id, page_offset)`, cada linha traz a sessão, a modalidade, a data efetiva, a série e o item da versão prescrita. O limite é de 50 linhas por página.

### Fortalecimento para corrida

- Em `ritmo_save_strength_catalog`, o exercício pode incluir `strength` e `running_strength` em `modalities`. A lista opcional `strengthening_categories` aceita `calves`, `soleus`, `tibialis_anterior`, `glutes`, `hip`, `hamstrings`, `quadriceps`, `core`, `feet_ankles`, `unilateral_stability`, `balance`, `mobility`, `isometrics`, `eccentrics` e `plyometrics`. Para limpar as categorias, envie uma lista vazia.
- Para criar uma ficha ou sessão de fortalecimento, envie `modality: "running_strength"`. A ficha mantém a modalidade nas revisões e pode ser copiada para uma sessão da mesma modalidade. O exercício deve incluir a modalidade do treino.
- Os itens de fortalecimento aceitam `functional_goal`, `body_region`, `duration_seconds`, `isometric_seconds`, `laterality` (`left`, `right`, `both` ou `per_side`) e `difficulty` (inteiro de 1 a 10), todos opcionais. Os parâmetros de séries, repetições, carga, resistência, intervalo e técnica usam os mesmos campos da musculação.
- As séries de fortalecimento aceitam `side` (`left`, `right` ou `both`), `duration_seconds`, `isometric_seconds` e `plyometric_contacts` (inteiro de 0 a 1000). O número da série é único por posição e lado. O lado omitido é retornado como `unspecified`. Os tempos em segundos aceitam inteiros de 0 a 86400. O histórico por exercício retorna essas medidas quando informadas.

### Perfil e planejamento

| RPC | Argumentos e retorno |
| --- | --- |
| `ritmo_training_profile` | `profile_version` opcional. Retorna `profile`, `latest_version` e metadados das últimas 50 versões. Sem argumento, `profile` contém a versão vigente no dia de São Paulo, se houver. Versões anteriores são acessíveis por número. |
| `ritmo_save_training_profile` | `expected_version`, `operation_id`, `origin` e `data`. `expected_version: 0` cria o primeiro perfil. `data` é a fotografia completa da nova versão com `effective_on` obrigatório. A versão anterior continua consultável. |
| `ritmo_training_plan` | Sem argumentos. Retorna `version`, `undoable_operation_id` e as cinco coleções do planejamento vigente, vazias antes da primeira gravação. |
| `ritmo_save_training_plan` | `expected_version`, `operation_id`, `origin` e `data` ou `undo_operation_id`. `data` substitui as cinco coleções em uma transação. Para desfazer, envie o `undoable_operation_id` como `undo_operation_id` e omita `data`. |

As gravações retornam `version` e `operation_id`. Use UUID novo por alteração, `origin: "interface"` ou `"codex"`, e a versão atual consultada. O mesmo UUID com os mesmos argumentos retorna o resultado original. `PT409` indica conflito de versão ou de vínculo. Confira a versão do servidor antes de reenviar uma alteração diferente. Datas usam `YYYY-MM-DD` e horários usam `HH:MM` ou `HH:MM:SS`.

Cada item de `goals` pode receber `project_id` de um projeto da própria conta. Omitir o campo em um objetivo já vinculado preserva a associação. Enviar `null` limpa o vínculo. A exclusão do projeto limpa a associação em todas as versões de planejamento.

No perfil, use `weight_kg`, `height_cm`, `usual_weekly_km`, `easy_pace_seconds`, `threshold_pace_seconds`, `max_hr`, `resting_hr`, `threshold_hr` e `vo2_max` nas unidades indicadas pelos nomes e pela tela. As listas `records`, `reference_loads` e `zones` usam itens `{distance_m, time_seconds}`, `{exercise, kg, reps}` e `{name, unit, min, max}`, respectivamente. `unit` aceita `bpm` e `seconds_per_km`. A [migração](../supabase/migrations/20261228000002_ritmo_training_planning.sql) lista os demais campos opcionais.

### Recuperação, entrevistas e decisões

`ritmo_save_training_assessment` recebe `kind`, `operation_id` (UUID do cliente), `origin` (`interface` ou `codex`), `expected_version` e `data`. Use versão `0` para criar recuperação no dia ou uma entrevista com UUID novo. Reenvie a mesma operação com os mesmos argumentos para recuperar a resposta original. Em `PT409`, consulte a versão atual.

| `kind` | Dados |
| --- | --- |
| `recovery` | `data.day` identifica a recuperação. Envie o registro completo com `sleep_hours`, `sleep_quality`, `readiness`, `physical_fatigue`, `stress`, `motivation`, `symptoms`, `resting_hr`, `hrv_ms`, `notes` e até 30 itens `{region, intensity}` em cada lista `muscle_fatigue`, `muscle_soreness` e `localized_pain`. |
| `interview` | Passe `interview_id` e até 30 UUIDs em `session_ids`. Em `data`, informe `day`, `interviewed_at`, `kind` e `answers` com até 30 pares `{question, answer}` na ordem da entrevista. Inclua `structured_data` como objeto de valores escalares e os textos `notes`, `summary` e `interpretation` conforme disponíveis. |
| `decision` | Passe `interview_id`, a versão avaliada em `expected_version` e `data.justification`. `changes` vazio mantém o plano. Cada ajuste em `changes` usa os argumentos de `ritmo_training`, com origem e motivo herdados da decisão. A RPC aceita até 20 ações `create`, `edit`, `reschedule`, `cancel` ou `undo` e grava a decisão e os eventos em conjunto. |

Os tipos de entrevista são `initial`, `pre_training`, `post_running`, `post_strength`, `post_running_strength`, `daily_recovery`, `weekly_review`, `monthly_assessment`, `goals_review` e `return_after_break`. Recuperação e entrevista usam datas até o dia atual em São Paulo. As escalas e intensidades da recuperação vão de 0 a 10. Valores vazios ficam ausentes.

Em `recovery`, `data.sleep_habit_id` e `data.hydration_habit_id` aceitam UUIDs de hábitos da conta. Omissão preserva o vínculo do dia e `null` limpa a associação. A consulta por intervalo inclui `recovery[].habit_context`, com entradas `sleep` e `hydration` quando vinculadas. Cada entrada traz `id`, `title` e `done`. `done` é `true` quando há marcação para o dia, `false` quando o hábito já começou e não foi marcado, e `null` quando o hábito ainda não tinha começado.

A gravação retorna `operation_id`, `version` e o identificador do registro (`day` ou `interview_id`). Uma decisão também retorna `decision_id` e `operations` com os UUIDs e versões das mudanças. Para desfazer uma mudança elegível, consulte `training_decision_changes` e envie o `operation_id` do ajuste como `undo_operation_id` e a versão vigente em `expected_version` para a ação `undo`. Uma nova decisão pode incluir essa operação com a justificativa da reversão.

Use `training_recovery_current` e `training_interviews_current` para ler versões vigentes por data. Para um histórico detalhado, pagine em `training_recovery` por dia e versão ou em `training_interviews` por UUID e versão. `training_interview_sessions` identifica os treinos de uma revisão. `training_decisions` lista as decisões e `training_decision_changes` lista seus ajustes com as versões anterior e posterior.

`ritmo_training_context(start_on, end_on, page_offset)` aceita um intervalo inclusivo de até 366 dias. O perfil usa a versão vigente ao fim do intervalo. O planejamento vigente traz objetivos, disponibilidade recorrente e exceções do período, ciclos sobrepostos e provas do período ou desses ciclos. A consulta seleciona treinos das três modalidades pela data planejada ou efetiva e traz duração, PSE, resultado geral da corrida e até dez séries por treino de musculação ou fortalecimento, incluindo o lado. `recovery` e `sessions` têm até 50 registros cada e compartilham o deslocamento, que começa em `0`. Consulte o treino ou a execução pelo UUID para acessar os resultados completos.

### Evolução e métricas

Chame `ritmo_training_context` com `{"metrics_week":"2026-12-28","metrics_modality":"strength"}`. A data seleciona a semana de segunda a domingo. `metrics_modality` aceita `running`, `strength`, `running_strength` ou `null` para todas as modalidades. Use os nomes dos argumentos para selecionar a consulta de evolução.

O retorno inclui `week_start`, `week_end`, `modality`, `total`, `by_modality`, `recovery_summary`, `recovery` e `intensity` para todas as modalidades. O filtro vale para `sessions`, `running`, `strength`, `strengthening` e `series`. As contagens `load_count`, `duration_count` e `pse_count` têm `frequency` como denominador. Para aderência, `eligible` é o denominador de `completed` e `partial` informa as parciais. Subtotais e médias sem amostra retornam `null`. As listas de séries usam `session_id`, `exercise_id`, `position`, `set_number` e `side` para identificar os registros. Os critérios e unidades estão nas [regras de evolução](BUSINESS_RULES.md#evolução-semanal).

| Coleção em `data` | Campos |
| --- | --- |
| `availability` | `weekday` (1 para segunda, 7 para domingo) ou `on_date`. `starts_at` e `ends_at` juntos quando há janela. `max_minutes` e `modality` opcionais. Informe `allow_two`, `prefer_rest` e `unavailable` como booleanos. |
| `goals` | `id`, `name`, `modality`, `priority` de 1 a 4. |
| `races` | `id`, `name`, `race_on`, `distance_m`, `priority`. `ascent_m` e `target_seconds` são opcionais. |
| `cycles` | `id`, `name`, `level` (`macro`, `meso`, `micro`), `phase` (`recovery`, `specific`, `taper`, `post_race`), `starts_on`, `ends_on` e uma prioridade por `goal_id` ou `modality`. `parent_id` é obrigatório em meso e micro. `race_id` é opcional. |
| `links` | `session_id` e `cycle_id`. Cada sessão ativa pode pertencer a um ciclo no planejamento vigente. |

Envie coleções vazias como `[]`. Cada coleção aceita até 500 registros e o lote aceita até 256 KiB na representação JSONB do banco. Para editar registros existentes, mantenha os UUIDs recebidos e envie também os registros que deseja preservar. Uma referência inválida invalida o lote inteiro.

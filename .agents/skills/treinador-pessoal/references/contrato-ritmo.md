# Operações de Treinos no Ritmo

Use Node.js 22 e o `scripts/ritmo.mjs` da skill `ritmo` instalada. Carregue a configuração pelo ambiente ou arquivo local da instalação. O terminal e `/treinos` usam o mesmo Supabase e a mesma conta. Consulte a [ficha de Treinos](../../../../docs/features/treinos.md#terminal-do-codex) para os nomes das variáveis e a [API](../../../../docs/API.md#treinos) para campos e unidades. Se faltar acesso, a migração de avaliações ou uma operação na lista do script, indique a dependência que falta e pause a operação.

```powershell
node --env-file="<arquivo-de-ambiente>" "<skill-ritmo>/scripts/ritmo.mjs" rpc ritmo_training_context "<intervalo.json>"
node --env-file="<arquivo-de-ambiente>" "<skill-ritmo>/scripts/ritmo.mjs" rpc ritmo_save_training_assessment "<avaliacao.json>"
node --env-file="<arquivo-de-ambiente>" "<skill-ritmo>/scripts/ritmo.mjs" rest GET "training_decisions?id=eq.00000000-0000-4000-8000-000000000010&select=id,interview_id,interview_version,outcome,justification"
```

Use filtros por UUID, data e versão com `select` limitado aos campos necessários. Mantenha credenciais no ambiente e evite deixar dados pessoais em saída, histórico de comandos ou arquivos persistentes. Se a gravação exigir um JSON temporário, preserve-o apenas enquanto necessário para confirmar ou repetir a operação e remova-o ao concluir. Use dados fictícios nos testes.

## Contexto e histórico

- Envie `start_on` e `end_on` em `YYYY-MM-DD`, inclusivos, com até 366 dias, e `page_offset` a partir de 0. Use o menor intervalo que cubra a decisão, incluindo a agenda a alterar. O retorno tem `profile`, `goals`, `availability`, `cycles`, `races`, `recovery` e `sessions`. Se `recovery` ou `sessions` tiver 50 registros e precisar continuar, some 50 ao deslocamento. Cada página repete perfil e planejamento.
- `training_sessions` e `training_executions` detalham a sessão e a execução pelo UUID. Para corrida, abra os blocos de `running_results` na execução. Para musculação e fortalecimento, use `training_strength_items` pelo `prescription_id` e `training_strength_sets` pelo `session_id`. O contexto resume até dez séries por sessão. Para histórico individual, use `ritmo_strength_history` com `exercise_id` e `page_offset`. Consulte os UUIDs de catálogo em `training_exercises` e as versões vigentes das fichas em `training_strength_templates`. Para escrever no catálogo quando solicitado, use `ritmo_save_strength_catalog`.
- Leia a versão vigente de recuperação via `training_recovery_current` por `day`. Use `training_interviews_current` por `id` ou período e `training_interview_sessions` por `interview_id` e `interview_version`. Para versões anteriores, use `training_recovery` ou `training_interviews` com filtros e paginação. Para perfil e planejamento, use `ritmo_training_profile` e `ritmo_training_plan` quando o contexto resumido for insuficiente.
- Para evolução e métricas, consulte `ritmo_training_context` com `{"metrics_week":"2026-12-28","metrics_modality":null}`. Leia `total` e `by_modality`, confira a cobertura e a situação das parciais e use `intensity` e `recovery` junto aos relatos. Compare corridas dentro dos grupos de eficiência com amostra suficiente e preserve as unidades e os lados das séries. [Critérios da consulta](../../../../docs/BUSINESS_RULES.md#evolução-semanal).

## Gravar e verificar avaliações

Envie `origin: "codex"`, UUID de `operation_id`, `kind`, `expected_version` e um objeto `data`.

| `kind` | O que enviar e conferir |
| --- | --- |
| `recovery` | Envie `data.day` e o registro completo. Use versão `0` no primeiro registro e a versão vigente para edição. Releia a visão vigente pelo dia e confira a nova versão. |
| `interview` | Use `interview_id`, `session_ids` e `data` com `kind`, `day`, `interviewed_at` (hora local), `answers` ordenadas como `{question, answer}`, resumo e interpretação quando disponíveis. `structured_data` só aceita valores escalares. Criação usa UUID novo e versão `0`. Na edição, reenvie as respostas e os vínculos a preservar. Releia a versão e os treinos vinculados. |
| `decision` | Use o `interview_id` e a versão da entrevista avaliada em `expected_version`. Envie `data.justification` e `changes`. Um array vazio grava `keep`. Cada ajuste tem `action`, `session_id`, `operation_id` próprio, `expected_version` no caso de sessão existente e, conforme a ação, `data` ou `undo_operation_id`. A ação herda origem e justificativa. Releia `training_decisions` pelo `decision_id` retornado (coluna `id`) e `training_decision_changes` por `decision_id`. Compare `version_after` e a agenda com o estado vigente da sessão. |

Exemplo fictício de decisão após salvar a versão 1 de uma entrevista.

```json
{
  "kind": "decision",
  "operation_id": "00000000-0000-4000-8000-000000000010",
  "origin": "codex",
  "expected_version": 1,
  "interview_id": "00000000-0000-4000-8000-000000000011",
  "data": { "justification": "A semana coube na disponibilidade e o esforço ficou dentro do previsto." },
  "changes": []
}
```

## Alterações e reversão

- Para um ajuste motivado pela avaliação, use `changes` na decisão. As ações aceitas são `create`, `edit`, `reschedule`, `cancel` e `undo`. Em um reagendamento fictício, o item de `changes` pode ser `{"action":"reschedule","session_id":"00000000-0000-4000-8000-000000000012","operation_id":"00000000-0000-4000-8000-000000000013","expected_version":2,"data":{"scheduled_on":"2027-01-08","scheduled_time":"07:00"}}`.
- Para desfazer um ajuste elegível, leia sua linha em `training_decision_changes` e o histórico via `ritmo_training_history`. Inclua `undo` em uma nova decisão, com versão vigente e `undo_operation_id` igual ao `operation_id` do ajuste, além de novos UUIDs de decisão e operação. Verifique `undoes_operation_id` na mudança nova e o estado resultante. A decisão original fica no histórico.
- Para execução autorizada, use `ritmo_training` com `record_execution`. Ao registrar `strength_sets` ou blocos realizados, preserve os registros que devem continuar na execução. Use `ritmo_save_training_profile` e `ritmo_save_training_plan` para gravações autorizadas de perfil e planejamento conforme os respectivos contratos.
- Em erro de confirmação, consulte o estado e preserve os argumentos e UUIDs para reenvio idempotente. Em HTTP 409 por versão divergente ou dependência, releia os registros, reavalie a proposta e gere novos UUIDs somente para uma decisão revisada. Se uma entrevista foi gravada e a decisão falhou, continue a partir da entrevista confirmada. Uma decisão com ajustes é atômica.

## Integrações com agenda, projetos e hábitos

- O link da agenda `/treinos?session=00000000-0000-4000-8000-000000000012` abre o treino original. Confirme esse UUID em `training_sessions.id` e `training_executions.session_id`.
- Em `ritmo_save_training_plan`, envie as cinco coleções do planejamento. Um item fictício de `data.goals` pode incluir `"project_id":"00000000-0000-4000-8000-000000000013"`. Verifique `goals` na consulta de contexto. `null` desvincula e omitir preserva o vínculo vigente.
- Para vincular hábitos na recuperação, use por exemplo `"data":{"day":"2026-12-28","sleep_hours":7.5,"sleep_habit_id":"00000000-0000-4000-8000-000000000014"}` em `ritmo_save_training_assessment`. Releia `recovery[].habit_context.sleep` na consulta por intervalo. `done` é a marcação existente no dia, e `null` indica que o hábito ainda não tinha começado. Use `hydration_habit_id` para hidratação e confirme quais hábitos da conta devem ser associados.

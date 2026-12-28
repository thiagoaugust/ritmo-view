# Treinos

O núcleo do módulo cobre Corrida (`running`), Musculação (`strength`) e Fortalecimento para corrida (`running_strength`). A sessão guarda a prescrição e tem UUID próprio. A execução é registrada separadamente e usa o UUID da sessão. Duas sessões da mesma conta podem compartilhar data e horário.

## Consultas

- Consulte `training_sessions` por `id` ou por intervalo de `scheduled_on`. Filtre por `modality` para restringir o calendário. Consulte `training_executions` por `session_id` ou por intervalo de `performed_on` para buscar resultados.
- `ritmo_training_history(session_id)` lista os eventos da própria conta em ordem de versão. A data original vem de `scheduled_on_after` no evento `create`. Para o rótulo Reagendado, use o último evento com `is_effective_reschedule = true` e leia `scheduled_on_before` e `scheduled_time_before` para exibir a agenda anterior. `undoes_operation_id` identifica o evento desfeito.
- Use a sessão da conta e a chave publicável. Consulte os [argumentos das RPCs](../API.md#treinos) e as [permissões do banco](../DATABASE.md#permissões).

## Verificação

`npm.cmd test -- test/tasks.test.mjs` aplica as migrações no PGlite. O teste de Treinos usa dados fictícios e cobre prescrição, execução, transições, isolamento, reenvio, reversão e rollback. O [plano de Treinos](../PLANO-TREINOS.md#registro-de-retomada) registra a integração da interface e do terminal na sessão 1B.

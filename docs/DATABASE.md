# Banco de dados

PostgreSQL/Supabase. Aplique [as migrações](../supabase/migrations/) na ordem dos nomes. Para RPCs redefinidas, use o [mapa das definições vigentes](API.md#rpc-e-acesso-a-dados).

## Tabelas e view

| Objeto | Campos e relacionamentos |
| --- | --- |
| `auth.users` | Identidade gerenciada pelo Supabase Auth. `id` é referenciado pelos dados da conta |
| `public.tasks` | PK global `id`. `user_id`, `title`, `priority`, `effort_level`, `scheduled_on`, `scheduled_time`, `status`, `version`, `created_at`. FKs opcionais `project_id`, `category_id` e `project_milestone_id`, com `user_id` na chave |
| `public.score_events` | PK `(task_id, kind)`. `user_id`, `day`, `title`, `half_points`, `early`, `created_at`. FK `task_id → tasks.id` em cascata |
| `public.categories` | PK `(user_id, id)`, `name`. Referenciada por projetos e tarefas avulsas |
| `public.projects` | PK `(user_id, id)`. `title`, `category_id` obrigatório, `expected_on`, `created_at`, `canceled_at`, `archived_at`, `milestones_completed_on`. Excluir projeto remove tarefas, marcos e, via tarefas, eventos de ponto |
| `public.project_milestones` | PK `(user_id, project_id, id)`. `title`, `created_at`, `closed_on`. FK ao projeto em cascata. `tasks.project_milestone_id` referencia um marco do mesmo projeto e conta |
| `public.milestones` | PK `(user_id, id)`. `title`, `occurred_on`, `sentiment`, `description`, `version`. Registro pessoal independente |
| `public.habits` | PK `(user_id, id)`. `title`, `started_on` |
| `public.habit_completions` | PK `(user_id, habit_id, day)`. FK ao hábito da conta em cascata |
| `public.habit_day_ratings` | PK `(user_id, day)`. `rating` |
| `public.library_books` | PK `(user_id, id)`. Metadados da obra, autoria e tags em listas de texto, categoria como texto, páginas, duração total de áudio, favorito, acervo, arquivamento e versão |
| `public.library_cycles` | PK `(user_id, id)`. FK `(user_id, book_id)` com cascata. `cycle_number` único por obra e conta. Status, início, precisão e data de conclusão, posição em páginas ou áudio, avaliação, notas e versão |
| `public.library_sessions` | PK `(user_id, id)`. FK `(user_id, book_id, cycle_id)` para o ciclo da mesma obra e conta, com cascata. Data, unidade, posições inicial e final, duração efetiva e observações |
| `public.library_task_links` | PK por conta e tarefa. FKs compostas para tarefas e obras, com cascata. A origem opcional em `library_sessions.task_id` é única por conta e fica nula ao excluir a tarefa |
| `public.library_goals` | PK `(user_id, year)`. Metas opcionais de obras, páginas, horas e dias de leitura, com versão |
| `public.training_sessions` | PK global `id`. Prescrição, modalidade, agenda, estado, origem e versão. Na corrida, `running_type` tem valores restritos e `running_blocks` guarda uma lista JSONB validada. `active_id` corresponde a `id` enquanto a sessão está visível |
| `public.training_executions` | PK `(user_id, session_id)`. Data, hora, duração, PSE e notas realizadas. FK à sessão ativa da mesma conta. `running_results` usa JSONB validado e `running_prescription_version` referencia o evento da versão prescrita |
| `public.training_exercises` e `public.training_strength_templates` | PK `(user_id, id)` e versão atual. Um exercício guarda as modalidades e categorias de fortalecimento. A ficha tem modalidade própria |
| `public.training_strength_prescriptions` e `public.training_strength_items` | Revisões imutáveis da ficha ou da sessão. Cada item guarda a posição, o UUID do exercício, o nome na época da prescrição e os parâmetros tipados. `training_sessions.strength_prescription_id` aponta para a revisão vigente |
| `public.training_strength_sets` | PK `(user_id, session_id, position, set_number, side)`. FK para a execução e o item daquela prescrição. Séries de fortalecimento podem guardar lado, duração, isometria e contatos pliométricos, além dos campos comuns |
| `ritmo_private.training_strength_catalog_events` | Operações versionadas da biblioteca e das fichas, com origem, data, motivo e valores anteriores restritos ao schema privado |
| `ritmo_private.training_events` | PK `(user_id, operation_id)`. Alvo, origem, motivo, timestamp, versões, agenda anterior e posterior, operação desfeita, resumo de verificação do pedido e valores anteriores privados. FK à sessão da mesma conta |
| `ritmo_private.training_profiles` | PK `(user_id, version)`. Vigência, origem e parâmetros esportivos tipados. Recordes, zonas e cargas usam JSONB validado. UUID da operação único por conta |
| `ritmo_private.training_plan_versions` | PK `(user_id, version)`. Operação, origem, data e versão do conjunto. A reversão cria uma versão que aponta para o conjunto anterior |
| `ritmo_private.training_availability`, `training_goals`, `training_races`, `training_cycles`, `training_cycle_sessions` | Coleções tipadas de um conjunto de planejamento. A hierarquia e as referências de ciclo ficam dentro do mesmo conjunto. `training_goals.project_id` é uma FK opcional da mesma conta. Excluir o projeto limpa essa coluna nas versões de planejamento |
| `public.training_recovery` e `public.training_interviews` | Versões por `(user_id, day, version)` e `(user_id, id, version)`. Colunas tipadas e JSONB validado guardam relatos por região, respostas e dados estruturados. As views `_current` selecionam a versão mais recente. Recuperação tem FKs opcionais `sleep_habit_id` e `hydration_habit_id` para `habits` da mesma conta |
| `public.training_interview_sessions`, `public.training_decisions` e `public.training_decision_operations` | Referências à versão da entrevista, à sessão ativa e aos eventos de treino dentro da mesma conta. `training_decision_changes` projeta a ordem, os UUIDs e as versões dos ajustes |
| `ritmo_private.training_assessment_requests` | UUID por conta, verificação do pedido e resposta para reenvio idempotente |
| `ritmo_private.task_quotas` | PK `(user_id, bucket)`. `used`, `expires_at`. Buckets `import_requests` e `created_tasks` |
| View `public.ritmo_project_state` | `user_id`, `id`, `has_milestones`, `status`. Deriva o estado de projetos, tarefas e marcos. `completed_on` é calculado pelo snapshot |

As referências diretas a `auth.users` usam cascata. Marcos de projeto e marcações de hábito chegam à conta por FKs compostas. O catálogo de categorias usa FK restritiva. Índices apoiam tarefas abertas por data, tarefas por projeto ou categoria, projetos por categoria, pontos por dia, registros por ocorrência e marcações por dia.

## Permissões

- Tabelas públicas têm RLS. `authenticated` consulta linhas da própria conta via `auth.uid()`. A view de projetos usa `security_invoker`. `anon` fica sem acesso às tabelas e RPCs da aplicação.
- Tarefas, eventos, categorias, projetos e marcos de projeto expõem leitura direta. Escritas de domínio passam por RPCs `security definer` com `search_path = ''` e validação do autor.
- `milestones` permite leitura, inserção, exclusão e atualização das colunas editáveis sob RLS. Hábitos permitem criar com `id/title`, marcações permitem inserir `habit_id/day` e excluir, notas permitem inserir `day/rating`, atualizar `rating` e excluir. RPCs de hábitos executam com os privilégios do chamador.
- `training_sessions` e `training_executions` concedem leitura à própria conta sob RLS. `ritmo_training` é a operação de escrita. `ritmo_training_history` projeta os metadados de auditoria da conta, com o motivo, as notas e os valores anteriores restritos ao schema privado. Desfazer criação oculta a sessão e preserva seu UUID e seus eventos. Vínculos que precisam manter a sessão ativa referenciam `(user_id, active_id)` e assim impedem retirar uma sessão da agenda enquanto houver dependentes.
- Perfil e planejamento ficam em tabelas privadas com RLS e sem leitura direta. As quatro RPCs derivam a conta de `auth.uid()`. A leitura de perfil retorna o conteúdo de uma versão e os metadados do histórico recente. A validação de vínculo ao planejamento vigente também roda ao reagendar ou retirar um treino da agenda.
- Biblioteca, fichas, prescrições e séries concedem leitura à própria conta sob RLS. As escritas passam por `ritmo_save_strength_catalog` e `ritmo_training`. `ritmo_strength_history` usa os privilégios do chamador. Os vínculos de prescrição e execução conferem a conta e a sessão.
- Recuperação, entrevistas, decisões e vínculos usam RLS e leitura da própria conta. As views de versões atuais usam `security_invoker`. `training_decision_changes` filtra por `auth.uid()` e expõe apenas os metadados dos eventos ligados à decisão. A RPC de gravação deriva a conta e grava a versão ou a decisão inteira em uma transação.
- Obras e ciclos da Biblioteca têm leitura e edição de colunas autorizadas sob RLS. A criação passa por `ritmo_add_library_cycle`, que deriva a conta da sessão e bloqueia a obra ao atribuir o próximo número de ciclo. Apenas a obra admite exclusão direta. Os índices das chaves primárias apoiam a paginação e a chave única dos ciclos apoia a consulta à última leitura e a cascata.
- Sessões têm leitura sob RLS e criação por `ritmo_add_library_session`. A RPC bloqueia a obra antes do ciclo, verifica a versão e grava sessão e posição juntas. O índice da FK com `read_on` apoia cascata e consulta à última data do ciclo. Metas têm leitura, inserção e atualização de colunas autorizadas sob RLS.
- O schema `ritmo_private` é reservado às rotinas internas. O trigger `charge_created_task` cobra criações efetivas. `check_milestone_description` limita descrições novas ou alteradas.

## Origem do esquema

- [Base](../supabase/migrations/20261223000000_ritmo.sql), [catálogos](../supabase/migrations/20261223000004_ritmo_projects.sql) e [cascata de projeto](../supabase/migrations/20261223000007_ritmo_delete_projects.sql).
- [Registros pessoais](../supabase/migrations/20261223000005_ritmo_milestones.sql) e [limite de descrição](../supabase/migrations/20261223000011_ritmo_milestone_description_limit.sql).
- [Cancelamento](../supabase/migrations/20261223000006_ritmo_cancel_projects.sql), [engavetamento](../supabase/migrations/20261223000013_ritmo_archive_projects.sql) e [marcos de projeto](../supabase/migrations/20261227000000_ritmo_project_milestones.sql).
- [Cotas](../supabase/migrations/20261223000010_ritmo_task_quotas.sql), [hábitos](../supabase/migrations/20261227232257_ritmo_habits.sql) e [esforço](../supabase/migrations/20261228000000_ritmo_task_effort.sql).
- [Núcleo de Treinos](../supabase/migrations/20261228000001_ritmo_training.sql).
- [Perfil e planejamento de Treinos](../supabase/migrations/20261228000002_ritmo_training_planning.sql).
- [Corrida estruturada](../supabase/migrations/20261228000003_ritmo_running.sql).
- [Biblioteca e musculação](../supabase/migrations/20261228000004_ritmo_strength.sql).
- [Fortalecimento para corrida](../supabase/migrations/20261228000005_ritmo_running_strength.sql).
- [Recuperação, entrevistas e decisões](../supabase/migrations/20261228000006_ritmo_training_assessments.sql).
- [Evolução e métricas](../supabase/migrations/20261228000007_ritmo_training_metrics.sql) acrescenta a leitura semanal de `ritmo_training_context(date, text)`. A função usa as tabelas e a recuperação vigente sob RLS, com execução restrita a `authenticated`.
- [Integrações de Treinos](../supabase/migrations/20261228000008_ritmo_training_integrations.sql) acrescenta os vínculos opcionais de projeto e hábitos e a leitura de `habit_completions` na recuperação do contexto por intervalo.
- [Biblioteca](../supabase/migrations/20270101000000_ritmo_library.sql) cria obras, ciclos, RLS, versões e a RPC de criação.
- [Sessões e metas da Biblioteca](../supabase/migrations/20270101000001_ritmo_library_sessions.sql) acrescenta os campos de áudio, sessões, metas, RLS e a RPC transacional de sessão.
- [Integrações da Biblioteca](../supabase/migrations/20270101000002_ritmo_library_integrations.sql) adiciona campos de notas, vínculos, RPC de leitura, views com privilégios do chamador e bucket privado `library-covers`. RLS restringe objetos à pasta da conta e exige uma obra correspondente ao gravar. A exclusão da obra exige remover a capa pelo SDK.

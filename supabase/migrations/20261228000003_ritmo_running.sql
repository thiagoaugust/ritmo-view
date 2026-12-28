begin;

alter table public.training_sessions
  add column running_type text check (running_type in (
    'recovery', 'easy', 'moderate', 'long', 'interval', 'fartlek', 'progression', 'threshold', 'hills', 'drills', 'test', 'race'
  )),
  add column running_blocks jsonb,
  add constraint running_prescription_modality check (
    (running_type is null or modality = 'running') and (running_blocks is null or running_type is not null)
  );

alter table public.training_executions
  add column running_results jsonb,
  add column running_prescription_version integer,
  add constraint running_result_prescription foreign key (user_id, session_id, running_prescription_version)
    references ritmo_private.training_events (user_id, session_id, version_after),
  add check (running_results is null or running_prescription_version is not null);

create function ritmo_private.valid_running_blocks(blocks jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  block jsonb;
begin
  if jsonb_typeof(blocks) is distinct from 'array' then return false; end if;
  if jsonb_array_length(blocks) > 50 then return false; end if;
  for block in select value from jsonb_array_elements(blocks) loop
    if jsonb_typeof(block) is distinct from 'object' then return false; end if;
    if block->>'kind' is null or block->>'kind' not in ('warmup', 'work', 'recovery', 'cooldown', 'drill')
      or block - array['kind', 'distance_m', 'duration_seconds', 'repetitions', 'pace_min_seconds',
        'pace_max_seconds', 'target_hr', 'zone', 'recovery_seconds', 'pse', 'instructions'] <> '{}'
      or exists (
        select 1 from jsonb_each(block) as field(key, value)
        join (values ('distance_m', 1, 1000000, false), ('duration_seconds', 1, 604800, true),
          ('repetitions', 1, 100, true), ('pace_min_seconds', 1, 7200, true), ('pace_max_seconds', 1, 7200, true),
          ('target_hr', 1, 300, true), ('recovery_seconds', 0, 604800, true), ('pse', 0, 10, false))
          as limits(key, minimum, maximum, whole) using (key)
        where case when value = 'null' then false when jsonb_typeof(value) <> 'number' then true
          else value::numeric not between minimum and maximum or (whole and trunc(value::numeric) <> value::numeric) end
      ) or exists (
        select 1 from jsonb_each(block) as field(key, value)
        where key in ('zone', 'instructions') and value <> 'null' and (
          jsonb_typeof(value) <> 'string' or char_length(value #>> '{}') > case key when 'zone' then 80 else 4000 end
          or (key = 'zone' and value #>> '{}' !~ '[^[:space:]]')
        )
      ) then return false; end if;
    if (block->>'pace_min_seconds' is null) <> (block->>'pace_max_seconds' is null)
      or (block->>'pace_min_seconds')::numeric > (block->>'pace_max_seconds')::numeric
    then return false; end if;
  end loop;
  return true;
end
$$;

create function ritmo_private.valid_running_metrics(metrics jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(metrics) is distinct from 'object' then return false; end if;
  if metrics - array['distance_m', 'time_seconds', 'pace_seconds', 'hr', 'cadence_spm',
    'power_w', 'ascent_m', 'descent_m', 'zone_seconds'] <> '{}'
    or exists (
      select 1 from jsonb_each(metrics) as field(key, value)
      join (values ('distance_m', 1000000), ('time_seconds', 604800), ('pace_seconds', 7200),
        ('hr', 300), ('cadence_spm', 400), ('power_w', 3000), ('ascent_m', 100000), ('descent_m', 100000))
        as limits(key, maximum) using (key)
      where case when jsonb_typeof(value) <> 'number' then true else value::numeric not between 0 and maximum end
    ) then return false; end if;
  if metrics ? 'zone_seconds' then
    if jsonb_typeof(metrics->'zone_seconds') <> 'object' then return false; end if;
    if (select count(*) from jsonb_each(metrics->'zone_seconds')) > 50 or exists (
      select 1 from jsonb_each(metrics->'zone_seconds') as zone(name, seconds)
      where char_length(name) > 80 or name !~ '[^[:space:]]'
        or case when jsonb_typeof(seconds) <> 'number' then true else seconds::numeric not between 0 and 604800 end
    ) then return false; end if;
  end if;
  return true;
end
$$;

create function ritmo_private.valid_running_results(results jsonb, prescribed jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  block jsonb;
  repetition jsonb;
  block_number integer;
  repetition_number integer;
  repetition_count integer;
  blocks_seen integer[] := '{}';
  repetitions_seen integer[];
begin
  if jsonb_typeof(results) is distinct from 'object' then return false; end if;
  if results - array['overall', 'blocks'] <> '{}'
    or (results ? 'overall' and not ritmo_private.valid_running_metrics(results->'overall'))
  then return false; end if;
  if not results ? 'blocks' then return true; end if;
  if jsonb_typeof(results->'blocks') <> 'array' then return false; end if;
  if jsonb_array_length(results->'blocks') > coalesce(jsonb_array_length(prescribed), 0) then return false; end if;
  for block in select value from jsonb_array_elements(results->'blocks') loop
    if jsonb_typeof(block) is distinct from 'object' then return false; end if;
    if block - array['block', 'metrics', 'repetitions'] <> '{}'
      or jsonb_typeof(block->'block') is distinct from 'number' or block->>'block' !~ '^[1-9][0-9]?$'
      or (block ? 'metrics' and not ritmo_private.valid_running_metrics(block->'metrics'))
    then return false; end if;
    block_number := (block->>'block')::integer;
    if prescribed->(block_number - 1) is null or block_number = any(blocks_seen) then return false; end if;
    blocks_seen := array_append(blocks_seen, block_number);
    if not block ? 'repetitions' then continue; end if;
    repetition_count := coalesce((prescribed->(block_number - 1)->>'repetitions')::numeric::integer, 1);
    if jsonb_typeof(block->'repetitions') <> 'array' then return false; end if;
    if jsonb_array_length(block->'repetitions') > repetition_count then return false; end if;
    repetitions_seen := '{}';
    for repetition in select value from jsonb_array_elements(block->'repetitions') loop
      if jsonb_typeof(repetition) is distinct from 'object' then return false; end if;
      if repetition - array['repetition', 'metrics'] <> '{}'
        or jsonb_typeof(repetition->'repetition') is distinct from 'number' or repetition->>'repetition' !~ '^[1-9][0-9]{0,2}$'
        or (repetition ? 'metrics' and not ritmo_private.valid_running_metrics(repetition->'metrics'))
      then return false; end if;
      repetition_number := (repetition->>'repetition')::integer;
      if repetition_number > repetition_count or repetition_number = any(repetitions_seen) then return false; end if;
      repetitions_seen := array_append(repetitions_seen, repetition_number);
    end loop;
  end loop;
  return true;
end
$$;

alter table public.training_sessions add check (running_blocks is null or ritmo_private.valid_running_blocks(running_blocks));

revoke execute on function ritmo_private.valid_running_blocks(jsonb), ritmo_private.valid_running_metrics(jsonb),
  ritmo_private.valid_running_results(jsonb, jsonb) from public, anon, authenticated;

create or replace function public.ritmo_training(
  action text, session_id uuid, operation_id uuid, origin text, expected_version integer default null,
  data jsonb default '{}', reason text default null, undo_operation_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  target_id uuid := session_id;
  request_id uuid := operation_id;
  request_digest bytea;
  changed_at timestamptz;
  current_session public.training_sessions%rowtype;
  next_session public.training_sessions%rowtype;
  next_execution public.training_executions%rowtype;
  original_event ritmo_private.training_events%rowtype;
  previous_values jsonb := '{}';
  previous_execution jsonb;
  allowed_fields text[];
begin
  if actor is null then raise sqlstate '28000' using message = 'Entre na sua conta.'; end if;
  if target_id is null or request_id is null or origin is null or origin not in ('interface', 'codex')
    or jsonb_typeof(data) is distinct from 'object' or char_length(reason) > 4000
    or (undo_operation_id is not null) is distinct from (action = 'undo')
    or (expected_version is null) is distinct from (action = 'create') then
    raise invalid_parameter_value using message = 'Informe os dados da operação de treino.';
  end if;

  case action
    when 'create', 'edit' then
      allowed_fields := array['modality', 'name', 'planned_duration_minutes', 'planned_pse',
        'objective', 'notes', 'instructions', 'justification', 'running_type', 'running_blocks'];
      if action = 'create' then allowed_fields := allowed_fields || array['scheduled_on', 'scheduled_time']; end if;
    when 'reschedule' then allowed_fields := array['scheduled_on', 'scheduled_time'];
    when 'record_execution' then
      allowed_fields := array['performed_on', 'performed_time', 'duration_minutes', 'pse', 'notes', 'status', 'running_results'];
    when 'start', 'miss', 'cancel', 'undo' then allowed_fields := '{}';
    else raise invalid_parameter_value using message = 'Ação de treino inválida.';
  end case;

  if data - allowed_fields <> '{}'::jsonb or exists (
    select 1 from jsonb_each(data) as field(key, value)
    where value <> 'null'::jsonb and jsonb_typeof(value) <> case
      when key in ('planned_duration_minutes', 'duration_minutes', 'planned_pse', 'pse') then 'number'
      when key = 'running_blocks' then 'array'
      when key = 'running_results' then 'object'
      else 'string' end
  ) or data->>'scheduled_on' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    or data->>'performed_on' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    or data->>'scheduled_time' !~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$'
    or data->>'performed_time' !~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$' then
    raise invalid_parameter_value using message = 'Campos de treino inválidos.';
  end if;

  request_digest := sha256(convert_to(jsonb_build_array(action, target_id, origin, expected_version,
    data, reason, undo_operation_id)::text, 'UTF8'));
  -- Serialize retries for the operation before taking the session lock.
  perform pg_advisory_xact_lock(hashtextextended(actor::text || ':' || request_id::text, 0));
  select * into original_event from ritmo_private.training_events e
    where e.user_id = actor and e.operation_id = request_id;
  if found then
    if original_event.request_digest <> request_digest then
      raise invalid_parameter_value using message = 'Este identificador já pertence a outra operação.';
    end if;
    return jsonb_build_object('session_id', target_id, 'operation_id', request_id, 'version', original_event.version_after);
  end if;

  if action = 'create' then
    next_session := jsonb_populate_record(null::public.training_sessions, data);
    changed_at := clock_timestamp();
    insert into public.training_sessions (id, user_id, modality, name, scheduled_on, scheduled_time,
      planned_duration_minutes, planned_pse, objective, notes, instructions, justification,
      running_type, running_blocks, origin, created_at, updated_at)
    values (target_id, actor, next_session.modality, btrim(next_session.name), next_session.scheduled_on,
      next_session.scheduled_time, next_session.planned_duration_minutes, next_session.planned_pse,
      next_session.objective, next_session.notes, next_session.instructions, next_session.justification,
      next_session.running_type, next_session.running_blocks, origin, changed_at, changed_at)
    on conflict (id) do nothing returning * into next_session;
    if not found then raise exception 'Treino indisponível.'; end if;
  else
    select * into current_session from public.training_sessions s
      where s.user_id = actor and s.id = target_id and s.withdrawn_at is null for update;
    if not found then raise exception 'Treino indisponível.'; end if;
    if current_session.version is distinct from expected_version then
      raise sqlstate 'PT409' using message = 'Este treino foi alterado. Consulte a versão atual.';
    end if;
    changed_at := clock_timestamp();
    next_session := current_session;

    case action
      when 'edit', 'reschedule', 'start' then
        if current_session.status <> 'planned' then raise exception 'O treino precisa estar planejado.'; end if;
        next_session := jsonb_populate_record(current_session, data);
        if action = 'edit' then
          next_session.name := btrim(next_session.name);
        elsif action = 'reschedule' then
          next_session.scheduled_on := (data->>'scheduled_on')::date;
          next_session.scheduled_time := (data->>'scheduled_time')::time;
          if next_session.scheduled_on is not distinct from current_session.scheduled_on
            and next_session.scheduled_time is not distinct from current_session.scheduled_time then
            raise invalid_parameter_value using message = 'Informe uma nova data ou horário.';
          end if;
        else
          next_session.status := 'in_progress';
        end if;
      when 'miss', 'cancel' then
        if current_session.status not in ('planned', 'in_progress') then
          raise exception 'O treino precisa estar planejado ou em andamento.';
        end if;
        next_session.status := case when action = 'miss' then 'not_done' else 'canceled' end;
      when 'record_execution' then
        if current_session.status in ('not_done', 'canceled') then raise exception 'Treino encerrado sem execução.'; end if;
        next_session.status := data->>'status';
        if next_session.status is null or next_session.status not in ('completed', 'partially_completed') then
          raise invalid_parameter_value using message = 'Informe se a execução foi concluída ou parcial.';
        end if;
        next_execution := jsonb_populate_record(null::public.training_executions, data - 'status');
        if next_execution.performed_on is null or next_execution.performed_on > (changed_at at time zone 'America/Sao_Paulo')::date then
          raise invalid_parameter_value using message = 'Informe uma data de execução de hoje ou anterior.';
        end if;
        select to_jsonb(x) - array['user_id', 'session_id'] into previous_execution
          from public.training_executions x where x.user_id = actor and x.session_id = target_id;
        if current_session.modality = 'running' then
          if not data ? 'running_results' then
            next_execution.running_results := nullif(previous_execution->'running_results', 'null');
          end if;
          if next_execution.running_results is not null and
            not ritmo_private.valid_running_results(next_execution.running_results, current_session.running_blocks)
          then raise invalid_parameter_value using message = 'Confira os resultados e as repetições prescritas.'; end if;
          next_execution.running_prescription_version := coalesce(
            (previous_execution->>'running_prescription_version')::integer,
            (select e.version_before from ritmo_private.training_events e
              where e.user_id = actor and e.session_id = target_id and e.action = 'record_execution'
              order by e.version_after limit 1),
            current_session.version);
        elsif next_execution.running_results is not null then
          raise invalid_parameter_value using message = 'Os resultados estruturados são exclusivos de corrida.';
        end if;
        insert into public.training_executions (user_id, session_id, performed_on, performed_time, duration_minutes, pse,
          notes, running_results, running_prescription_version)
        values (actor, target_id, next_execution.performed_on, next_execution.performed_time,
          next_execution.duration_minutes, next_execution.pse, next_execution.notes, next_execution.running_results,
          next_execution.running_prescription_version)
        on conflict on constraint training_executions_pkey do update set performed_on = excluded.performed_on,
          performed_time = excluded.performed_time, duration_minutes = excluded.duration_minutes,
          pse = excluded.pse, notes = excluded.notes, running_results = excluded.running_results,
        running_prescription_version = excluded.running_prescription_version;
      when 'undo' then
        select * into original_event from ritmo_private.training_events e
          where e.user_id = actor and e.session_id = target_id and e.operation_id = undo_operation_id;
        if not found or original_event.action = 'undo' or original_event.version_after <> current_session.version then
          raise sqlstate 'PT409' using message = 'Apenas a última alteração elegível pode ser desfeita.';
        end if;
        if exists (select 1 from public.training_executions x where x.user_id = actor and x.session_id = target_id) then
          raise sqlstate 'PT409' using message = 'O treino tem execução registrada.';
        end if;
        next_session := jsonb_populate_record(current_session, original_event.previous_values);
        if original_event.action = 'create' then next_session.withdrawn_at := changed_at; end if;
    end case;

    select coalesce(jsonb_object_agg(field.key, field.value), '{}') into previous_values
    from jsonb_each(to_jsonb(current_session)) as field(key, value)
    where field.key not in ('withdrawn_at', 'active_id') and field.value is distinct from to_jsonb(next_session)->field.key;

    update public.training_sessions s set modality = next_session.modality, name = next_session.name,
      scheduled_on = next_session.scheduled_on, scheduled_time = next_session.scheduled_time,
      planned_duration_minutes = next_session.planned_duration_minutes, planned_pse = next_session.planned_pse,
      objective = next_session.objective, notes = next_session.notes, instructions = next_session.instructions,
      justification = next_session.justification, running_type = next_session.running_type,
      running_blocks = next_session.running_blocks, status = next_session.status, withdrawn_at = next_session.withdrawn_at,
      updated_at = changed_at, version = s.version + 1
    where s.user_id = actor and s.id = target_id returning s.* into next_session;
  end if;

  insert into ritmo_private.training_events (user_id, operation_id, session_id, action, origin, reason,
    occurred_at, version_before, version_after, scheduled_on_before, scheduled_on_after,
    scheduled_time_before, scheduled_time_after, undoes_operation_id, request_digest, previous_values, previous_execution)
  values (actor, request_id, target_id, action, origin, reason, changed_at, current_session.version, next_session.version,
    current_session.scheduled_on, next_session.scheduled_on, current_session.scheduled_time, next_session.scheduled_time,
    undo_operation_id, request_digest, previous_values, previous_execution);
  return jsonb_build_object('session_id', target_id, 'operation_id', request_id, 'version', next_session.version);
end
$$;

commit;

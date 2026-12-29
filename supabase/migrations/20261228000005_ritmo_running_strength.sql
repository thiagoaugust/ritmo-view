begin;

alter table public.training_exercises
  add column strengthening_categories text[] not null default '{}' check (
    coalesce(array_ndims(strengthening_categories), 1) = 1
    and cardinality(strengthening_categories) <= 15 and strengthening_categories <@ array[
      'calves', 'soleus', 'tibialis_anterior', 'glutes', 'hip', 'hamstrings', 'quadriceps', 'core', 'feet_ankles',
      'unilateral_stability', 'balance', 'mobility', 'isometrics', 'eccentrics', 'plyometrics'
    ]
  );

alter table public.training_strength_templates
  add column modality text not null default 'strength' check (modality in ('strength', 'running_strength'));

alter table public.training_sessions
  drop constraint training_sessions_check,
  add constraint training_strength_prescription_modality
    check (strength_prescription_id is null or modality in ('strength', 'running_strength'));

alter table public.training_strength_items
  add column functional_goal text check (char_length(functional_goal) <= 4000),
  add column body_region text check (char_length(body_region) <= 160),
  add column duration_seconds integer check (duration_seconds between 0 and 86400),
  add column isometric_seconds integer check (isometric_seconds between 0 and 86400),
  add column laterality text check (laterality in ('left', 'right', 'both', 'per_side')),
  add column difficulty integer check (difficulty between 1 and 10);

alter table public.training_strength_sets
  add column side text not null default 'unspecified' check (side in ('unspecified', 'left', 'right', 'both')),
  add column duration_seconds integer check (duration_seconds between 0 and 86400),
  add column isometric_seconds integer check (isometric_seconds between 0 and 86400),
  add column plyometric_contacts integer check (plyometric_contacts between 0 and 1000),
  drop constraint training_strength_sets_pkey,
  add primary key (user_id, session_id, position, set_number, side);

create or replace function ritmo_private.insert_strength_items(actor uuid, prescription uuid, items jsonb)
returns void language plpgsql set search_path = '' as $$
declare
  inserted_count integer;
  mode text;
begin
  if jsonb_typeof(items) is distinct from 'array' then
    raise invalid_parameter_value using message = 'Informe a lista de exercícios.';
  end if;
  if jsonb_array_length(items) not between 1 and 50 then
    raise invalid_parameter_value using message = 'Informe entre 1 e 50 exercícios.';
  end if;
  if exists (select 1 from jsonb_array_elements(items) as i(value) where jsonb_typeof(i.value) <> 'object') then
    raise invalid_parameter_value using message = 'Exercício prescrito inválido.';
  end if;
  select coalesce(s.modality, t.modality) into strict mode
  from public.training_strength_prescriptions p
  left join public.training_sessions s on (s.user_id, s.id) = (p.user_id, p.session_id)
  left join public.training_strength_templates t on (t.user_id, t.id) = (p.user_id, p.template_id)
  where p.user_id = actor and p.id = prescription;

  if exists (
    select 1 from jsonb_array_elements(items) as i(value), lateral jsonb_each(i.value) as f(key, value)
    where f.key not in ('exercise_id', 'primary_group', 'secondary_groups', 'set_count', 'reps_min', 'reps_max',
      'load_mode', 'load_amount', 'load_unit', 'rest_seconds', 'rir', 'tempo', 'technique', 'instructions', 'alternatives',
      'functional_goal', 'body_region', 'duration_seconds', 'isometric_seconds', 'laterality', 'difficulty')
      or (mode <> 'running_strength' and f.value <> 'null'::jsonb and f.key in (
        'functional_goal', 'body_region', 'duration_seconds', 'isometric_seconds', 'laterality', 'difficulty'))
      or (f.value <> 'null'::jsonb and jsonb_typeof(f.value) <> case
        when f.key in ('set_count', 'reps_min', 'reps_max', 'load_amount', 'rest_seconds', 'rir', 'duration_seconds', 'isometric_seconds', 'difficulty') then 'number'
        else 'string' end)
  ) then raise invalid_parameter_value using message = 'Campos da prescrição de exercícios inválidos.'; end if;

  insert into public.training_strength_items (user_id, prescription_id, position, exercise_id, exercise_name,
    primary_group, secondary_groups, set_count, reps_min, reps_max, load_mode, load_amount, load_unit,
    rest_seconds, rir, tempo, technique, instructions, alternatives,
    functional_goal, body_region, duration_seconds, isometric_seconds, laterality, difficulty)
  select actor, prescription, i.position, e.id, e.name, p.primary_group, p.secondary_groups, p.set_count,
    p.reps_min, p.reps_max, p.load_mode, p.load_amount, p.load_unit, p.rest_seconds, p.rir, p.tempo,
    p.technique, p.instructions, p.alternatives,
    p.functional_goal, p.body_region, p.duration_seconds, p.isometric_seconds, p.laterality, p.difficulty
  from jsonb_array_elements(items) with ordinality as i(value, position)
  cross join lateral jsonb_populate_record(null::public.training_strength_items, i.value) p
  join public.training_exercises e on e.user_id = actor and e.id = p.exercise_id and mode = any(e.modalities);
  get diagnostics inserted_count = row_count;
  if inserted_count <> jsonb_array_length(items) then
    raise invalid_parameter_value using message = 'Selecione exercícios da sua biblioteca para a modalidade do treino.';
  end if;
end
$$;

create or replace function ritmo_private.replace_strength_sets(actor uuid, target uuid, prescription uuid, sets jsonb)
returns void language plpgsql set search_path = '' as $$
declare
  mode text;
begin
  if jsonb_typeof(sets) is distinct from 'array' then
    raise invalid_parameter_value using message = 'Informe uma lista de séries.';
  end if;
  if jsonb_array_length(sets) > 500 then
    raise invalid_parameter_value using message = 'Informe até 500 séries.';
  end if;
  if exists (select 1 from jsonb_array_elements(sets) as i(value) where jsonb_typeof(i.value) <> 'object') then
    raise invalid_parameter_value using message = 'Série realizada inválida.';
  end if;
  select s.modality into strict mode from public.training_sessions s where s.user_id = actor and s.id = target;
  if exists (
    select 1 from jsonb_array_elements(sets) as i(value), lateral jsonb_each(i.value) as f(key, value)
    where f.key not in ('position', 'set_number', 'kind', 'load_mode', 'load_amount', 'load_unit', 'reps', 'rir',
      'rest_seconds', 'completed', 'notes', 'side', 'duration_seconds', 'isometric_seconds', 'plyometric_contacts')
      or (mode <> 'running_strength' and f.value <> 'null'::jsonb
        and f.key in ('side', 'duration_seconds', 'isometric_seconds', 'plyometric_contacts'))
      or (f.value <> 'null'::jsonb and jsonb_typeof(f.value) <> case
        when f.key in ('position', 'set_number', 'load_amount', 'reps', 'rir', 'rest_seconds',
          'duration_seconds', 'isometric_seconds', 'plyometric_contacts') then 'number'
        when f.key = 'completed' then 'boolean' else 'string' end)
  ) then raise invalid_parameter_value using message = 'Campos da série realizada inválidos.'; end if;

  delete from public.training_strength_sets s where s.user_id = actor and s.session_id = target;
  insert into public.training_strength_sets (user_id, session_id, prescription_id, position, set_number, kind,
    load_mode, load_amount, load_unit, reps, rir, rest_seconds, completed, notes, side,
    duration_seconds, isometric_seconds, plyometric_contacts)
  select actor, target, prescription, s.position, s.set_number, s.kind, s.load_mode, s.load_amount,
    s.load_unit, s.reps, s.rir, s.rest_seconds, s.completed, s.notes, coalesce(s.side, 'unspecified'),
    s.duration_seconds, s.isometric_seconds, s.plyometric_contacts
  from jsonb_populate_recordset(null::public.training_strength_sets, sets) s;
end
$$;

create or replace function public.ritmo_save_strength_catalog(
  kind text, item_id uuid, expected_version integer, operation_id uuid, origin text, data jsonb, reason text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  request_digest bytea;
  prior_event ritmo_private.training_strength_catalog_events%rowtype;
  exercise public.training_exercises%rowtype;
  template public.training_strength_templates%rowtype;
  previous_values jsonb;
  version_after integer;
  template_mode text;
  prescription uuid := gen_random_uuid();
begin
  if actor is null then raise sqlstate '28000' using message = 'Entre na sua conta.'; end if;
  if kind is null or kind not in ('exercise', 'template') or item_id is null or operation_id is null
    or expected_version is null or expected_version < 0 or origin is null or origin not in ('interface', 'codex')
    or jsonb_typeof(data) is distinct from 'object' or jsonb_typeof(data->'name') is distinct from 'string'
    or char_length(reason) > 4000 then
    raise invalid_parameter_value using message = 'Informe os dados da biblioteca.';
  end if;
  request_digest := sha256(convert_to(jsonb_build_array(kind, item_id, expected_version, origin, data, reason)::text, 'UTF8'));
  perform pg_advisory_xact_lock(hashtextextended(actor::text || ':strength:' || operation_id::text, 0));
  select * into prior_event from ritmo_private.training_strength_catalog_events e
    where e.user_id = actor and e.operation_id = $4;
  if found then
    if prior_event.request_digest <> request_digest then
      raise invalid_parameter_value using message = 'Este identificador já pertence a outra operação.';
    end if;
    return jsonb_build_object('item_id', item_id, 'operation_id', operation_id, 'version', prior_event.version_after);
  end if;

  version_after := expected_version + 1;
  if kind = 'exercise' then
    if jsonb_typeof(data->'modalities') is distinct from 'array'
      or (data ? 'strengthening_categories' and jsonb_typeof(data->'strengthening_categories') is distinct from 'array')
      or exists (select 1 from jsonb_each(data - array['modalities', 'strengthening_categories']) as f(key, value)
        where f.key not in ('name', 'categories', 'muscle_groups', 'equipment', 'description', 'technique', 'media_url',
          'alternatives', 'progressions', 'regressions', 'notes')
          or (f.value <> 'null'::jsonb and jsonb_typeof(f.value) <> 'string')) then
      raise invalid_parameter_value using message = 'Campos do exercício inválidos.';
    end if;
    select * into exercise from public.training_exercises e where e.user_id = actor and e.id = item_id for update;
    if coalesce(exercise.version, 0) <> expected_version then
      raise sqlstate 'PT409' using message = 'O exercício foi alterado. Consulte a versão atual.';
    end if;
    if found then previous_values := to_jsonb(exercise) - array['user_id', 'id']; end if;
    exercise := jsonb_populate_record(null::public.training_exercises, data);
    insert into public.training_exercises as e (user_id, id, version, name, modalities, categories, muscle_groups,
      equipment, description, technique, media_url, alternatives, progressions, regressions, notes, strengthening_categories)
    values (actor, item_id, version_after, btrim(exercise.name), exercise.modalities, exercise.categories,
      exercise.muscle_groups, exercise.equipment, exercise.description, exercise.technique, exercise.media_url,
      exercise.alternatives, exercise.progressions, exercise.regressions, exercise.notes,
      coalesce(exercise.strengthening_categories, '{}'))
    on conflict (user_id, id) do update set version = excluded.version, name = excluded.name, modalities = excluded.modalities,
      categories = excluded.categories, muscle_groups = excluded.muscle_groups, equipment = excluded.equipment,
      description = excluded.description, technique = excluded.technique, media_url = excluded.media_url,
      alternatives = excluded.alternatives, progressions = excluded.progressions, regressions = excluded.regressions,
      notes = excluded.notes, strengthening_categories = case when data ? 'strengthening_categories'
        then excluded.strengthening_categories else e.strengthening_categories end where e.version = expected_version;
  else
    if data - array['name', 'items', 'modality'] <> '{}'::jsonb
      or (data ? 'modality' and jsonb_typeof(data->'modality') is distinct from 'string') then
      raise invalid_parameter_value using message = 'Campos da ficha inválidos.';
    end if;
    select * into template from public.training_strength_templates t where t.user_id = actor and t.id = item_id for update;
    if coalesce(template.version, 0) <> expected_version then
      raise sqlstate 'PT409' using message = 'A ficha foi alterada. Consulte a versão atual.';
    end if;
    if found then previous_values := to_jsonb(template) - array['user_id', 'id']; end if;
    template_mode := coalesce(data->>'modality', template.modality, 'strength');
    if template.modality is not null and template_mode <> template.modality then
      raise invalid_parameter_value using message = 'A modalidade da ficha não pode mudar.';
    end if;
    insert into public.training_strength_templates as t (user_id, id, version, name, modality)
    values (actor, item_id, version_after, btrim(data->>'name'), template_mode)
    on conflict (user_id, id) do update set version = excluded.version, name = excluded.name
      where t.version = expected_version;
  end if;
  if not found then raise sqlstate 'PT409' using message = 'Consulte a versão atual da biblioteca.'; end if;
  if kind = 'template' then
    insert into public.training_strength_prescriptions (user_id, id, template_id, template_version)
    values (actor, prescription, item_id, version_after);
    perform ritmo_private.insert_strength_items(actor, prescription, data->'items');
  end if;
  insert into ritmo_private.training_strength_catalog_events (user_id, operation_id, kind, item_id, origin, reason,
    version_after, request_digest, previous_values)
  values (actor, operation_id, kind, item_id, origin, reason, version_after, request_digest, previous_values);
  return jsonb_build_object('item_id', item_id, 'operation_id', operation_id, 'version', version_after);
end
$$;

drop function public.ritmo_strength_history(uuid, integer);

create function public.ritmo_strength_history(exercise_id uuid, page_offset integer default 0)
returns table (
  session_id uuid, session_name text, performed_on date, prescription_version integer, prescription jsonb,
  set_number integer, kind text, load_mode text, load_amount numeric, load_unit text,
  reps integer, rir numeric, rest_seconds integer, completed boolean, notes text,
  modality text, side text, duration_seconds integer, isometric_seconds integer, plyometric_contacts integer
)
language sql stable set search_path = '' as $$
  select s.id, s.name, x.performed_on, p.session_version, to_jsonb(i) - 'user_id',
    r.set_number, r.kind, r.load_mode, r.load_amount, r.load_unit, r.reps, r.rir, r.rest_seconds, r.completed, r.notes,
    s.modality, r.side, r.duration_seconds, r.isometric_seconds, r.plyometric_contacts
  from public.training_strength_items i
  join public.training_strength_sets r using (user_id, prescription_id, position)
  join public.training_strength_prescriptions p on (p.user_id, p.id) = (i.user_id, i.prescription_id)
  join public.training_sessions s on (s.user_id, s.id) = (r.user_id, r.session_id)
  join public.training_executions x on (x.user_id, x.session_id) = (r.user_id, r.session_id)
  where i.user_id = (select auth.uid()) and i.exercise_id = $1
  order by x.performed_on desc, s.id, r.position, r.set_number, r.side
  limit 50 offset greatest($2, 0)
$$;

revoke execute on function public.ritmo_strength_history(uuid, integer) from public, anon, authenticated;
grant execute on function public.ritmo_strength_history(uuid, integer) to authenticated;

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
  strength_prescription uuid;
  source_prescription uuid;
  source_template uuid;
  source_version integer;
  source_modality text;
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
        'objective', 'notes', 'instructions', 'justification', 'running_type', 'running_blocks', 'strength_items', 'strength_template'];
      if action = 'create' then allowed_fields := allowed_fields || array['scheduled_on', 'scheduled_time']; end if;
    when 'reschedule' then allowed_fields := array['scheduled_on', 'scheduled_time'];
    when 'record_execution' then
      allowed_fields := array['performed_on', 'performed_time', 'duration_minutes', 'pse', 'notes', 'status', 'running_results', 'strength_sets'];
    when 'start', 'miss', 'cancel', 'undo' then allowed_fields := '{}';
    else raise invalid_parameter_value using message = 'Ação de treino inválida.';
  end case;

  if data - allowed_fields <> '{}'::jsonb or exists (
    select 1 from jsonb_each(data) as field(key, value)
    where value <> 'null'::jsonb and jsonb_typeof(value) <> case
      when key in ('planned_duration_minutes', 'duration_minutes', 'planned_pse', 'pse') then 'number'
      when key in ('running_blocks', 'strength_items', 'strength_sets') then 'array'
      when key in ('running_results', 'strength_template') then 'object'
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

  if data ? 'strength_items' and data ? 'strength_template' then
    raise invalid_parameter_value using message = 'Informe uma ficha ou os exercícios prescritos.';
  end if;
  if data ? 'strength_template' then
    if jsonb_typeof(data->'strength_template') is distinct from 'object'
      or (data->'strength_template') - array['id', 'version'] <> '{}'::jsonb
      or jsonb_typeof(data#>'{strength_template,id}') is distinct from 'string'
      or jsonb_typeof(data#>'{strength_template,version}') is distinct from 'number' then
      raise invalid_parameter_value using message = 'Informe o ID e a versão da ficha.';
    end if;
    select t.id, t.version, p.id, t.modality into source_template, source_version, source_prescription, source_modality
    from public.training_strength_templates t
    join public.training_strength_prescriptions p on (p.user_id, p.template_id, p.template_version) = (t.user_id, t.id, t.version)
      and p.session_id is null
    where t.user_id = actor and t.id = (data#>>'{strength_template,id}')::uuid
      and t.version = (data#>>'{strength_template,version}')::integer
    for share of t;
    if not found then raise sqlstate 'PT409' using message = 'A ficha mudou ou está indisponível.'; end if;
  end if;
  if data ?| array['strength_items', 'strength_template'] then strength_prescription := gen_random_uuid(); end if;

  if action = 'create' then
    next_session := jsonb_populate_record(null::public.training_sessions, data);
    changed_at := clock_timestamp();
    insert into public.training_sessions (id, user_id, modality, name, scheduled_on, scheduled_time,
      planned_duration_minutes, planned_pse, objective, notes, instructions, justification,
      running_type, running_blocks, strength_prescription_id, origin, created_at, updated_at)
    values (target_id, actor, next_session.modality, btrim(next_session.name), next_session.scheduled_on,
      next_session.scheduled_time, next_session.planned_duration_minutes, next_session.planned_pse,
      next_session.objective, next_session.notes, next_session.instructions, next_session.justification,
      next_session.running_type, next_session.running_blocks, strength_prescription, origin, changed_at, changed_at)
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
          if current_session.strength_prescription_id is not null and strength_prescription is null
            and next_session.modality <> current_session.modality then
            raise invalid_parameter_value using message = 'Prescreva exercícios para a nova modalidade.';
          end if;
          if strength_prescription is not null then next_session.strength_prescription_id := strength_prescription; end if;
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
        if data ? 'strength_sets' then
          if current_session.strength_prescription_id is null then
            raise invalid_parameter_value using message = 'Prescreva os exercícios antes de registrar séries.';
          end if;
          previous_execution := coalesce(previous_execution, '{}') || jsonb_build_object('strength_sets',
            (select coalesce(jsonb_agg(to_jsonb(r) - 'user_id' order by r.position, r.set_number, r.side), '[]')
              from public.training_strength_sets r where r.user_id = actor and r.session_id = target_id));
          perform ritmo_private.replace_strength_sets(actor, target_id, current_session.strength_prescription_id, data->'strength_sets');
        end if;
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
      running_blocks = next_session.running_blocks, strength_prescription_id = next_session.strength_prescription_id,
      status = next_session.status, withdrawn_at = next_session.withdrawn_at,
      updated_at = changed_at, version = s.version + 1
    where s.user_id = actor and s.id = target_id returning s.* into next_session;
  end if;

  insert into ritmo_private.training_events (user_id, operation_id, session_id, action, origin, reason,
    occurred_at, version_before, version_after, scheduled_on_before, scheduled_on_after,
    scheduled_time_before, scheduled_time_after, undoes_operation_id, request_digest, previous_values, previous_execution)
  values (actor, request_id, target_id, action, origin, reason, changed_at, current_session.version, next_session.version,
    current_session.scheduled_on, next_session.scheduled_on, current_session.scheduled_time, next_session.scheduled_time,
    undo_operation_id, request_digest, previous_values, previous_execution);
  if strength_prescription is not null then
    if source_modality is not null and source_modality <> next_session.modality then
      raise invalid_parameter_value using message = 'Selecione uma ficha da modalidade do treino.';
    end if;
    insert into public.training_strength_prescriptions (user_id, id, session_id, session_version, template_id, template_version)
    values (actor, strength_prescription, target_id, next_session.version, source_template, source_version);
    if source_prescription is null then
      perform ritmo_private.insert_strength_items(actor, strength_prescription, data->'strength_items');
    else
      insert into public.training_strength_items (user_id, prescription_id, position, exercise_id, exercise_name,
        primary_group, secondary_groups, set_count, reps_min, reps_max, load_mode, load_amount, load_unit,
        rest_seconds, rir, tempo, technique, instructions, alternatives,
        functional_goal, body_region, duration_seconds, isometric_seconds, laterality, difficulty)
      select actor, strength_prescription, i.position, i.exercise_id, i.exercise_name, i.primary_group, i.secondary_groups,
        i.set_count, i.reps_min, i.reps_max, i.load_mode, i.load_amount, i.load_unit, i.rest_seconds, i.rir, i.tempo,
        i.technique, i.instructions, i.alternatives,
        i.functional_goal, i.body_region, i.duration_seconds, i.isometric_seconds, i.laterality, i.difficulty
      from public.training_strength_items i where i.user_id = actor and i.prescription_id = source_prescription;
    end if;
  end if;
  return jsonb_build_object('session_id', target_id, 'operation_id', request_id, 'version', next_session.version);
end
$$;

commit;

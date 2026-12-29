begin;

alter table ritmo_private.training_goals
  add column project_id uuid,
  add foreign key (user_id, project_id) references public.projects (user_id, id) on delete set null (project_id);

create index training_goals_by_project on ritmo_private.training_goals (user_id, project_id) where project_id is not null;

alter table public.training_recovery
  add column sleep_habit_id uuid,
  add column hydration_habit_id uuid,
  add foreign key (user_id, sleep_habit_id) references public.habits (user_id, id) on delete set null (sleep_habit_id),
  add foreign key (user_id, hydration_habit_id) references public.habits (user_id, id) on delete set null (hydration_habit_id);

create or replace view public.training_recovery_current with (security_invoker = true) as
  select distinct on (user_id, day) * from public.training_recovery order by user_id, day, version desc;

create or replace function public.ritmo_save_training_plan(expected_version integer, operation_id uuid, origin text,
  data jsonb default null, undo_operation_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  latest ritmo_private.training_plan_versions%rowtype;
  saved ritmo_private.training_plan_versions%rowtype;
  next_version integer;
  snapshot integer;
  digest bytea;
  section record;
begin
  if actor is null then raise sqlstate '28000' using message = 'Entre na sua conta.'; end if;
  if expected_version is null or expected_version < 0 or operation_id is null or origin is null or origin not in ('interface', 'codex')
    or (data is null) = (undo_operation_id is null) or pg_column_size(data) > 262144 then
    raise invalid_parameter_value using message = 'Confira os dados do planejamento.';
  end if;
  digest := sha256(convert_to(jsonb_build_array(expected_version, origin, data, undo_operation_id)::text, 'UTF8'));
  perform pg_advisory_xact_lock(hashtextextended('training_plan:' || actor::text, 0));
  select * into saved from ritmo_private.training_plan_versions v where v.user_id = actor and v.operation_id = $2;
  if found then
    if saved.request_digest <> digest then
      raise invalid_parameter_value using message = 'Este identificador já pertence a outra operação.';
    end if;
    return jsonb_build_object('version', saved.version, 'operation_id', operation_id);
  end if;
  select * into latest from ritmo_private.training_plan_versions v where v.user_id = actor order by v.version desc limit 1;
  if coalesce(latest.version, 0) <> expected_version then
    raise sqlstate 'PT409' using message = 'O planejamento mudou. Confira a versão mais recente.';
  end if;
  next_version := expected_version + 1;
  if undo_operation_id is not null then
    if latest.operation_id is distinct from undo_operation_id or latest.undo_operation_id is not null then
      raise sqlstate 'PT409' using message = 'Apenas a última gravação do planejamento pode ser desfeita.';
    end if;
    select v.snapshot_version into snapshot from ritmo_private.training_plan_versions v
      where v.user_id = actor and v.version = expected_version - 1;
  else
    if not ritmo_private.training_object_valid(data,
      '{"availability":"array","goals":"array","races":"array","cycles":"array","links":"array"}') then
      raise invalid_parameter_value using message = 'Informe todas as áreas do planejamento.';
    end if;
    for section in select * from (values
      ('availability', '{"weekday":"integer","on_date":"date","starts_at":"time","ends_at":"time","max_minutes":"integer","allow_two":"boolean","prefer_rest":"boolean","unavailable":"boolean","modality":"string"}'::jsonb),
      ('goals', '{"id":"string","name":"string","modality":"string","priority":"integer","project_id":"string"}'),
      ('races', '{"id":"string","name":"string","race_on":"date","distance_m":"integer","ascent_m":"integer","target_seconds":"integer","priority":"integer"}'),
      ('cycles', '{"id":"string","parent_id":"string","name":"string","level":"string","phase":"string","starts_on":"date","ends_on":"date","goal_id":"string","modality":"string","race_id":"string"}'),
      ('links', '{"session_id":"string","cycle_id":"string"}')
    ) as sections(name, fields) loop
      if jsonb_typeof(data->section.name) is distinct from 'array' then
        raise invalid_parameter_value using message = 'Informe todas as áreas do planejamento.';
      end if;
      if jsonb_array_length(data->section.name) > 500 or exists (select 1 from jsonb_array_elements(data->section.name) row
        where not ritmo_private.training_object_valid(row, section.fields)) then
        raise invalid_parameter_value using message = 'Há campos inválidos ou registros demais no planejamento.';
      end if;
    end loop;
    snapshot := next_version;
  end if;

  insert into ritmo_private.training_plan_versions (user_id, version, snapshot_version, operation_id, undo_operation_id, origin, request_digest)
    values (actor, next_version, snapshot, operation_id, undo_operation_id, origin, digest);

  if data is not null then
    insert into ritmo_private.training_availability
      select actor, snapshot, weekday, on_date, starts_at, ends_at, max_minutes, allow_two, prefer_rest, unavailable, modality
      from jsonb_populate_recordset(null::ritmo_private.training_availability, data->'availability');
    insert into ritmo_private.training_goals (user_id, snapshot_version, id, name, modality, priority, project_id)
      select actor, snapshot, goal.id, btrim(goal.name), goal.modality, goal.priority,
        case when item.value ? 'project_id' then goal.project_id else previous.project_id end
      from jsonb_array_elements(data->'goals') item(value)
      cross join lateral jsonb_populate_record(null::ritmo_private.training_goals, item.value) goal
      left join ritmo_private.training_goals previous
        on previous.user_id = actor and previous.snapshot_version = latest.snapshot_version and previous.id = goal.id;
    insert into ritmo_private.training_races select actor, snapshot, id, btrim(name), race_on, distance_m, ascent_m, target_seconds, priority
      from jsonb_populate_recordset(null::ritmo_private.training_races, data->'races');
    insert into ritmo_private.training_cycles
      select actor, snapshot, id, parent_id, btrim(name), level, phase, starts_on, ends_on, goal_id, modality, race_id
      from jsonb_populate_recordset(null::ritmo_private.training_cycles, data->'cycles');
    insert into ritmo_private.training_cycle_sessions select actor, snapshot, session_id, cycle_id
      from jsonb_populate_recordset(null::ritmo_private.training_cycle_sessions, data->'links');

    if exists (select 1 from ritmo_private.training_cycles c join ritmo_private.training_cycles parent
      on (parent.user_id, parent.snapshot_version, parent.id) = (c.user_id, c.snapshot_version, c.parent_id)
      where c.user_id = actor and c.snapshot_version = snapshot and (
        parent.level <> case c.level when 'meso' then 'macro' else 'meso' end
        or c.starts_on < parent.starts_on or c.ends_on > parent.ends_on)) then
      raise invalid_parameter_value using message = 'Confira a hierarquia e o intervalo dos ciclos.';
    end if;
  end if;

  if exists (select 1 from ritmo_private.training_cycle_sessions link
    join ritmo_private.training_cycles c on (c.user_id, c.snapshot_version, c.id) = (link.user_id, link.snapshot_version, link.cycle_id)
    join public.training_sessions s on (s.user_id, s.id) = (link.user_id, link.session_id)
    where link.user_id = actor and link.snapshot_version = snapshot
      and (s.withdrawn_at is not null or s.scheduled_on not between c.starts_on and c.ends_on)) then
    raise sqlstate 'PT409' using message = 'Há treinos indisponíveis ou fora do intervalo do ciclo.';
  end if;
  return jsonb_build_object('version', next_version, 'operation_id', operation_id);
end
$$;

create or replace function public.ritmo_save_training_assessment(kind text, operation_id uuid, origin text, expected_version integer,
  data jsonb, interview_id uuid default null, session_ids uuid[] default '{}', changes jsonb default '[]')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  request_id uuid := operation_id;
  target uuid := interview_id;
  assessment_day date;
  latest integer;
  result jsonb;
  digest bytea;
  prior ritmo_private.training_assessment_requests%rowtype;
  recovery public.training_recovery%rowtype;
  interview public.training_interviews%rowtype;
  change record;
  applied jsonb;
  operations jsonb := '[]';
  today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if actor is null then raise sqlstate '28000' using message = 'Entre na sua conta.'; end if;
  if request_id is null or kind is null or kind not in ('recovery', 'interview', 'decision')
    or origin is null or origin not in ('interface', 'codex') or expected_version is null or expected_version < 0
    or jsonb_typeof(data) is distinct from 'object' or octet_length(data::text) > 200000
    or (target is null) is distinct from (kind = 'recovery')
    or session_ids is null or cardinality(session_ids) > 30
    or (kind <> 'interview' and cardinality(session_ids) > 0)
    or jsonb_typeof(changes) is distinct from 'array' then
    raise invalid_parameter_value using message = 'Dados de avaliação inválidos.';
  end if;
  if jsonb_array_length(changes) > 20 or octet_length(changes::text) > 200000 or (kind <> 'decision' and changes <> '[]') then
    raise invalid_parameter_value using message = 'Alterações de treino inválidas.';
  end if;

  digest := sha256(convert_to(jsonb_build_array(kind, origin, expected_version, data, target, session_ids, changes)::text, 'UTF8'));
  perform pg_advisory_xact_lock(hashtextextended(actor::text || ':training_assessment', 0));
  select * into prior from ritmo_private.training_assessment_requests r where r.user_id = actor and r.operation_id = request_id;
  if found then
    if prior.digest <> digest then raise invalid_parameter_value using message = 'Este identificador já pertence a outra operação.'; end if;
    return prior.result;
  end if;

  if kind = 'recovery' then
    if not ritmo_private.training_object_valid(data, '{"day":"date","sleep_hours":"number","sleep_quality":"integer",
      "readiness":"integer","physical_fatigue":"integer","muscle_fatigue":"array","stress":"integer","motivation":"integer",
      "muscle_soreness":"array","localized_pain":"array","symptoms":"string","resting_hr":"integer","hrv_ms":"number","notes":"string",
      "sleep_habit_id":"string","hydration_habit_id":"string"}') then
      raise invalid_parameter_value using message = 'Campos de recuperação inválidos.';
    end if;
    recovery := jsonb_populate_record(null::public.training_recovery, data);
    assessment_day := recovery.day;
    if assessment_day is null or assessment_day > today then
      raise invalid_parameter_value using message = 'Informe um dia de recuperação até hoje.';
    end if;
    select coalesce(max(r.version), 0) into latest from public.training_recovery r where r.user_id = actor and r.day = assessment_day;
    if latest <> expected_version then raise sqlstate 'PT409' using message = 'O registro de recuperação mudou.'; end if;
    select case when data ? 'sleep_habit_id' then recovery.sleep_habit_id else r.sleep_habit_id end,
      case when data ? 'hydration_habit_id' then recovery.hydration_habit_id else r.hydration_habit_id end
    into recovery.sleep_habit_id, recovery.hydration_habit_id
    from (select 1) as supplied
    left join public.training_recovery r on r.user_id = actor and r.day = assessment_day and r.version = latest;
    recovery.user_id := actor;
    recovery.version := latest + 1;
    recovery.origin := origin;
    recovery.recorded_at := clock_timestamp();
    insert into public.training_recovery select recovery.*;
    result := jsonb_build_object('day', assessment_day, 'version', recovery.version);
  else
    select coalesce(max(i.version), 0) into latest from public.training_interviews i where i.user_id = actor and i.id = target;
    if latest <> expected_version then raise sqlstate 'PT409' using message = 'A versão da entrevista mudou.'; end if;
    if kind = 'interview' then
      if not ritmo_private.training_object_valid(data, '{"kind":"string","day":"date","interviewed_at":"time","answers":"array",
        "structured_data":"object","notes":"string","summary":"string","interpretation":"string"}') then
        raise invalid_parameter_value using message = 'Campos da entrevista inválidos.';
      end if;
      interview := jsonb_populate_record(null::public.training_interviews, data);
      if interview.day > today then raise invalid_parameter_value using message = 'Informe um dia de entrevista até hoje.'; end if;
      interview.user_id := actor;
      interview.id := target;
      interview.version := latest + 1;
      interview.origin := origin;
      interview.recorded_at := clock_timestamp();
      insert into public.training_interviews select interview.*;
      insert into public.training_interview_sessions (user_id, interview_id, interview_version, session_id)
        select actor, target, interview.version, id from unnest(session_ids) ids(id);
      result := jsonb_build_object('interview_id', target, 'version', interview.version);
    else
      if latest = 0 or not ritmo_private.training_object_valid(data, '{"justification":"string"}') then
        raise invalid_parameter_value using message = 'Informe a entrevista e a justificativa da decisão.';
      end if;
      insert into public.training_decisions (user_id, id, interview_id, interview_version, origin, recorded_at, outcome, justification)
      values (actor, request_id, target, latest, origin, clock_timestamp(),
        case when changes = '[]' then 'keep' else 'change' end, btrim(data->>'justification'));

      for change in select value, ordinality from jsonb_array_elements(changes) with ordinality loop
        if not ritmo_private.training_object_valid(change.value, '{"action":"string","session_id":"string","operation_id":"string",
          "expected_version":"integer","data":"object","undo_operation_id":"string"}')
          or not coalesce(change.value->>'action' in ('create', 'edit', 'reschedule', 'cancel', 'undo'), false) then
          raise invalid_parameter_value using message = 'Operação de ajuste de treino inválida.';
        end if;
        applied := public.ritmo_training(change.value->>'action', (change.value->>'session_id')::uuid,
          (change.value->>'operation_id')::uuid, origin, (change.value->>'expected_version')::integer,
          coalesce(change.value->'data', '{}'), data->>'justification', (change.value->>'undo_operation_id')::uuid);
        insert into public.training_decision_operations (user_id, decision_id, operation_id, position)
          values (actor, request_id, (applied->>'operation_id')::uuid, change.ordinality);
        operations := operations || jsonb_build_array(applied);
      end loop;
      result := jsonb_build_object('decision_id', request_id, 'interview_id', target, 'version', latest, 'operations', operations);
    end if;
  end if;

  result := result || jsonb_build_object('operation_id', request_id);
  insert into ritmo_private.training_assessment_requests values (actor, request_id, digest, result);
  return result;
end
$$;

create or replace function public.ritmo_training_context(start_on date, end_on date, page_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  plan jsonb;
begin
  if actor is null then raise sqlstate '28000' using message = 'Entre na sua conta.'; end if;
  if start_on is null or end_on is null or start_on < date '0001-01-01' or end_on > date '9999-12-31'
    or end_on < start_on or end_on - start_on > 365 or page_offset is null or page_offset < 0 then
    raise invalid_parameter_value using message = 'Informe um intervalo de até 366 dias e um deslocamento válido.';
  end if;
  plan := public.ritmo_training_plan();
  return jsonb_build_object(
    'profile', (select to_jsonb(p) - array['user_id', 'operation_id', 'request_digest', 'birth_on', 'sex']
      from ritmo_private.training_profiles p where p.user_id = actor and p.effective_on <= end_on
      order by p.effective_on desc, p.version desc limit 1),
    'goals', plan->'goals',
    'availability', coalesce((select jsonb_agg(a.value order by a.ordinality)
      from jsonb_array_elements(plan->'availability') with ordinality a
      where a.value->>'on_date' is null or (a.value->>'on_date')::date between start_on and end_on), '[]'),
    'cycles', coalesce((select jsonb_agg(c.value order by c.ordinality)
      from jsonb_array_elements(plan->'cycles') with ordinality c
      where (c.value->>'starts_on')::date <= end_on and (c.value->>'ends_on')::date >= start_on), '[]'),
    'races', coalesce((select jsonb_agg(r.value order by r.ordinality)
      from jsonb_array_elements(plan->'races') with ordinality r where (r.value->>'race_on')::date between start_on and end_on
        or exists (select 1 from jsonb_array_elements(plan->'cycles') c(value) where c.value->>'race_id' = r.value->>'id'
          and (c.value->>'starts_on')::date <= end_on and (c.value->>'ends_on')::date >= start_on)), '[]'),
    'recovery', coalesce((select jsonb_agg((to_jsonb(r) - array['user_id', 'notes']) || jsonb_build_object(
      'habit_context', coalesce((select jsonb_object_agg(link.kind, jsonb_build_object(
        'id', h.id, 'title', h.title, 'done', case when h.started_on <= r.day then c.habit_id is not null end))
        from (values ('sleep', r.sleep_habit_id), ('hydration', r.hydration_habit_id)) link(kind, id)
        join public.habits h on h.user_id = actor and h.id = link.id
        left join public.habit_completions c on c.user_id = actor and c.habit_id = h.id and c.day = r.day
      ), '{}')) order by r.day desc)
      from (select * from public.training_recovery_current r where r.user_id = actor and r.day between start_on and end_on
        order by r.day desc limit 50 offset page_offset) r), '[]'),
    'sessions', coalesce((select jsonb_agg(to_jsonb(s) order by s.day desc, s.id) from (
      select s.id, s.modality, s.name, s.scheduled_on, s.scheduled_time, s.status, s.version, s.planned_duration_minutes, s.planned_pse,
        s.running_type, s.strength_prescription_id, greatest(s.scheduled_on, x.performed_on) as day,
        (select l.value->>'cycle_id' from jsonb_array_elements(plan->'links') l(value) where l.value->>'session_id' = s.id::text) as cycle_id,
        case when x.session_id is not null then jsonb_build_object('performed_on', x.performed_on, 'performed_time', x.performed_time,
          'duration_minutes', x.duration_minutes, 'pse', x.pse, 'running_overall', x.running_results->'overall',
          'running_prescription_version', x.running_prescription_version,
          'series_count', case when s.modality <> 'running' then (select count(*) from public.training_strength_sets r
            where r.user_id = actor and r.session_id = s.id) end,
          'series', case when s.modality <> 'running' then coalesce((select jsonb_agg(to_jsonb(r) order by r.position, r.set_number, r.side)
            from (select position, set_number, side, kind, completed, load_mode, load_amount, load_unit, reps, rir,
                duration_seconds, isometric_seconds, plyometric_contacts
              from public.training_strength_sets r where r.user_id = actor and r.session_id = s.id
              order by r.position, r.set_number, r.side limit 10) r), '[]') end) end as execution
      from public.training_sessions s left join public.training_executions x on (x.user_id, x.session_id) = (s.user_id, s.id)
      where s.user_id = actor and s.withdrawn_at is null
        and (s.scheduled_on between start_on and end_on or x.performed_on between start_on and end_on)
      order by day desc, s.id limit 50 offset page_offset
    ) s), '[]')
  );
end
$$;

commit;

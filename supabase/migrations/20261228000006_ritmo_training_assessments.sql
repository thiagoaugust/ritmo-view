begin;

create function ritmo_private.training_assessment_entries(entries jsonb, kind text)
returns boolean language sql immutable set search_path = '' as $$
  select case when entries is null then true
    when jsonb_typeof(entries) = 'array' then jsonb_array_length(entries) <= 30 and not exists (
      select 1 from jsonb_array_elements(entries) e(value)
      where not coalesce(case kind
        when 'region' then case when ritmo_private.training_object_valid(value, '{"region":"string","intensity":"integer"}')
          then char_length(btrim(value->>'region')) between 1 and 80 and (value->>'intensity')::numeric between 0 and 10 end
        when 'answer' then ritmo_private.training_object_valid(value, '{"question":"string","answer":"string"}')
          and char_length(btrim(value->>'question')) between 1 and 1000 and char_length(btrim(value->>'answer')) between 1 and 4000
      end, false)
    ) else false end
$$;

create function ritmo_private.training_interview_data_valid(data jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select case when data is null then true when jsonb_typeof(data) = 'object' then
    octet_length(data::text) <= 8000 and not exists (
      select 1 from jsonb_each(data) e(key, value)
      where char_length(btrim(key)) not between 1 and 80 or jsonb_typeof(value) not in ('string', 'number', 'boolean', 'null')
    ) else false end
$$;

create table public.training_recovery (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null check (day between date '0001-01-01' and date '9999-12-31'),
  version integer not null,
  origin text not null check (origin in ('interface', 'codex')),
  recorded_at timestamptz not null,
  sleep_hours numeric check (sleep_hours between 0 and 24),
  sleep_quality integer check (sleep_quality between 0 and 10),
  readiness integer check (readiness between 0 and 10),
  physical_fatigue integer check (physical_fatigue between 0 and 10),
  muscle_fatigue jsonb check (ritmo_private.training_assessment_entries(muscle_fatigue, 'region')),
  stress integer check (stress between 0 and 10),
  motivation integer check (motivation between 0 and 10),
  muscle_soreness jsonb check (ritmo_private.training_assessment_entries(muscle_soreness, 'region')),
  localized_pain jsonb check (ritmo_private.training_assessment_entries(localized_pain, 'region')),
  symptoms text check (char_length(symptoms) <= 4000),
  resting_hr integer check (resting_hr between 1 and 300),
  hrv_ms numeric check (hrv_ms between 0 and 1000),
  notes text check (char_length(notes) <= 4000),
  primary key (user_id, day, version)
);

create table public.training_interviews (
  user_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  version integer not null,
  origin text not null check (origin in ('interface', 'codex')),
  recorded_at timestamptz not null,
  kind text not null check (kind in ('initial', 'pre_training', 'post_running', 'post_strength', 'post_running_strength',
    'daily_recovery', 'weekly_review', 'monthly_assessment', 'goals_review', 'return_after_break')),
  day date not null check (day between date '0001-01-01' and date '9999-12-31'),
  interviewed_at time not null check (interviewed_at < time '24:00'),
  answers jsonb not null check (ritmo_private.training_assessment_entries(answers, 'answer')),
  structured_data jsonb check (ritmo_private.training_interview_data_valid(structured_data)),
  notes text check (char_length(notes) <= 4000),
  summary text check (char_length(summary) <= 4000),
  interpretation text check (char_length(interpretation) <= 4000),
  primary key (user_id, id, version)
);

create table public.training_interview_sessions (
  user_id uuid not null,
  interview_id uuid not null,
  interview_version integer not null,
  session_id uuid not null,
  primary key (user_id, interview_id, interview_version, session_id),
  foreign key (user_id, interview_id, interview_version) references public.training_interviews (user_id, id, version) on delete cascade,
  foreign key (user_id, session_id) references public.training_sessions (user_id, active_id) on delete cascade
);

create table public.training_decisions (
  user_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  interview_id uuid not null,
  interview_version integer not null,
  origin text not null check (origin in ('interface', 'codex')),
  recorded_at timestamptz not null,
  outcome text not null check (outcome in ('keep', 'change')),
  justification text not null check (char_length(btrim(justification)) between 1 and 4000),
  primary key (user_id, id),
  foreign key (user_id, interview_id, interview_version) references public.training_interviews (user_id, id, version) on delete cascade
);

create index training_decisions_interview_idx on public.training_decisions (user_id, interview_id, recorded_at desc);

create table public.training_decision_operations (
  user_id uuid not null,
  decision_id uuid not null,
  operation_id uuid not null,
  position integer not null,
  primary key (user_id, decision_id, position),
  unique (user_id, operation_id),
  foreign key (user_id, decision_id) references public.training_decisions (user_id, id) on delete cascade,
  foreign key (user_id, operation_id) references ritmo_private.training_events (user_id, operation_id) on delete cascade
);

create table ritmo_private.training_assessment_requests (
  user_id uuid not null references auth.users(id) on delete cascade,
  operation_id uuid not null,
  digest bytea not null,
  result jsonb not null,
  primary key (user_id, operation_id)
);

alter table public.training_recovery enable row level security;
alter table public.training_interviews enable row level security;
alter table public.training_interview_sessions enable row level security;
alter table public.training_decisions enable row level security;
alter table public.training_decision_operations enable row level security;
alter table ritmo_private.training_assessment_requests enable row level security;

revoke all on public.training_recovery, public.training_interviews, public.training_interview_sessions,
  public.training_decisions, public.training_decision_operations, ritmo_private.training_assessment_requests from public, anon, authenticated;
grant select on public.training_recovery, public.training_interviews, public.training_interview_sessions,
  public.training_decisions, public.training_decision_operations to authenticated;

create policy own_training_recovery on public.training_recovery for select to authenticated using (user_id = (select auth.uid()));
create policy own_training_interviews on public.training_interviews for select to authenticated using (user_id = (select auth.uid()));
create policy own_training_interview_sessions on public.training_interview_sessions for select to authenticated using (user_id = (select auth.uid()));
create policy own_training_decisions on public.training_decisions for select to authenticated using (user_id = (select auth.uid()));
create policy own_training_decision_operations on public.training_decision_operations for select to authenticated using (user_id = (select auth.uid()));

create view public.training_recovery_current with (security_invoker = true) as
  select distinct on (user_id, day) * from public.training_recovery order by user_id, day, version desc;

create view public.training_interviews_current with (security_invoker = true) as
  select distinct on (user_id, id) * from public.training_interviews order by user_id, id, version desc;

create view public.training_decision_changes with (security_barrier = true) as
  select l.decision_id, l.position, e.operation_id, e.session_id, e.action, e.version_before, e.version_after, e.undoes_operation_id
  from public.training_decision_operations l join ritmo_private.training_events e using (user_id, operation_id)
  where l.user_id = (select auth.uid());

revoke all on public.training_recovery_current, public.training_interviews_current, public.training_decision_changes
  from public, anon, authenticated;
grant select on public.training_recovery_current, public.training_interviews_current, public.training_decision_changes to authenticated;

create function public.ritmo_save_training_assessment(kind text, operation_id uuid, origin text, expected_version integer,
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
      "muscle_soreness":"array","localized_pain":"array","symptoms":"string","resting_hr":"integer","hrv_ms":"number","notes":"string"}') then
      raise invalid_parameter_value using message = 'Campos de recuperação inválidos.';
    end if;
    recovery := jsonb_populate_record(null::public.training_recovery, data);
    assessment_day := recovery.day;
    if assessment_day is null or assessment_day > today then
      raise invalid_parameter_value using message = 'Informe um dia de recuperação até hoje.';
    end if;
    select coalesce(max(r.version), 0) into latest from public.training_recovery r where r.user_id = actor and r.day = assessment_day;
    if latest <> expected_version then raise sqlstate 'PT409' using message = 'O registro de recuperação mudou.'; end if;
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

create function public.ritmo_training_context(start_on date, end_on date, page_offset integer default 0)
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
    'recovery', coalesce((select jsonb_agg(to_jsonb(r) - array['user_id', 'notes'] order by r.day desc)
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

revoke execute on function ritmo_private.training_assessment_entries(jsonb, text), ritmo_private.training_interview_data_valid(jsonb)
  from public, anon, authenticated;
revoke execute on function public.ritmo_save_training_assessment(text, uuid, text, integer, jsonb, uuid, uuid[], jsonb),
  public.ritmo_training_context(date, date, integer) from public, anon, authenticated;
grant execute on function public.ritmo_save_training_assessment(text, uuid, text, integer, jsonb, uuid, uuid[], jsonb),
  public.ritmo_training_context(date, date, integer) to authenticated;

commit;

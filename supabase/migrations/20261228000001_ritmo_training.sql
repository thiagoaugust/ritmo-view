begin;

create table public.training_sessions (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  modality text not null check (modality in ('running', 'strength', 'running_strength')),
  name text not null check (char_length(name) <= 160 and name ~ '[^[:space:]]'),
  scheduled_on date not null check (scheduled_on between date '0001-01-01' and date '9999-12-31'),
  scheduled_time time check (scheduled_time < time '24:00'),
  planned_duration_minutes integer check (planned_duration_minutes between 0 and 10080),
  planned_pse numeric check (planned_pse between 0 and 10),
  objective text check (char_length(objective) <= 4000),
  notes text check (char_length(notes) <= 4000),
  instructions text check (char_length(instructions) <= 4000),
  justification text check (char_length(justification) <= 4000),
  status text not null default 'planned'
    check (status in ('planned', 'in_progress', 'completed', 'partially_completed', 'not_done', 'canceled')),
  origin text not null check (origin in ('interface', 'codex')),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  version integer not null default 1 check (version > 0),
  withdrawn_at timestamptz,
  active_id uuid generated always as (case when withdrawn_at is null then id end) stored,
  unique (user_id, id),
  unique (user_id, active_id)
);

create index training_sessions_schedule_idx on public.training_sessions (user_id, scheduled_on)
  where withdrawn_at is null;

create table public.training_executions (
  user_id uuid not null,
  session_id uuid not null,
  performed_on date not null check (performed_on between date '0001-01-01' and date '9999-12-31'),
  performed_time time check (performed_time < time '24:00'),
  duration_minutes integer check (duration_minutes between 0 and 10080),
  pse numeric check (pse between 0 and 10),
  notes text check (char_length(notes) <= 4000),
  primary key (user_id, session_id),
  foreign key (user_id, session_id) references public.training_sessions (user_id, active_id) on delete cascade
);

create index training_executions_performed_idx on public.training_executions (user_id, performed_on);

create table ritmo_private.training_events (
  user_id uuid not null,
  operation_id uuid not null,
  session_id uuid not null,
  action text not null,
  origin text not null,
  reason text,
  occurred_at timestamptz not null,
  version_before integer,
  version_after integer not null,
  scheduled_on_before date,
  scheduled_on_after date not null,
  scheduled_time_before time,
  scheduled_time_after time,
  undoes_operation_id uuid,
  request_digest bytea not null,
  previous_values jsonb not null,
  previous_execution jsonb,
  primary key (user_id, operation_id),
  unique (user_id, session_id, version_after),
  foreign key (user_id, session_id) references public.training_sessions (user_id, id) on delete cascade,
  foreign key (user_id, undoes_operation_id) references ritmo_private.training_events (user_id, operation_id)
);

alter table public.training_sessions enable row level security;
alter table public.training_executions enable row level security;
revoke all on public.training_sessions, public.training_executions from public, anon, authenticated;
revoke all on ritmo_private.training_events from public, anon, authenticated;
grant select on public.training_sessions, public.training_executions to authenticated;

create policy own_active_training_sessions on public.training_sessions for select to authenticated
  using (user_id = (select auth.uid()) and withdrawn_at is null);
create policy own_training_executions on public.training_executions for select to authenticated
  using (user_id = (select auth.uid()));

create function public.ritmo_training_history(session_id uuid)
returns table (
  operation_id uuid, action text, origin text, occurred_at timestamptz,
  version_before integer, version_after integer, scheduled_on_before date, scheduled_on_after date,
  scheduled_time_before time, scheduled_time_after time, undoes_operation_id uuid, is_effective_reschedule boolean
)
language sql stable security definer set search_path = '' as $$
  select e.operation_id, e.action, e.origin, e.occurred_at, e.version_before, e.version_after,
    e.scheduled_on_before, e.scheduled_on_after, e.scheduled_time_before, e.scheduled_time_after, e.undoes_operation_id,
    e.action = 'reschedule' and not exists (
      select 1 from ritmo_private.training_events undo
      where undo.user_id = e.user_id and undo.session_id = e.session_id and undo.version_after = e.version_after + 1
        and undo.undoes_operation_id = e.operation_id
    )
  from ritmo_private.training_events e
  where e.user_id = auth.uid() and e.session_id = $1
  order by e.version_after
$$;

create function public.ritmo_training(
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
        'objective', 'notes', 'instructions', 'justification'];
      if action = 'create' then allowed_fields := allowed_fields || array['scheduled_on', 'scheduled_time']; end if;
    when 'reschedule' then allowed_fields := array['scheduled_on', 'scheduled_time'];
    when 'record_execution' then
      allowed_fields := array['performed_on', 'performed_time', 'duration_minutes', 'pse', 'notes', 'status'];
    when 'start', 'miss', 'cancel', 'undo' then allowed_fields := '{}';
    else raise invalid_parameter_value using message = 'Ação de treino inválida.';
  end case;

  if data - allowed_fields <> '{}'::jsonb or exists (
    select 1 from jsonb_each(data) as field(key, value)
    where value <> 'null'::jsonb and jsonb_typeof(value) <> case
      when key in ('planned_duration_minutes', 'duration_minutes', 'planned_pse', 'pse') then 'number'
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
      planned_duration_minutes, planned_pse, objective, notes, instructions, justification, origin, created_at, updated_at)
    values (target_id, actor, next_session.modality, btrim(next_session.name), next_session.scheduled_on,
      next_session.scheduled_time, next_session.planned_duration_minutes, next_session.planned_pse,
      next_session.objective, next_session.notes, next_session.instructions, next_session.justification,
      origin, changed_at, changed_at)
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
        insert into public.training_executions (user_id, session_id, performed_on, performed_time, duration_minutes, pse, notes)
        values (actor, target_id, next_execution.performed_on, next_execution.performed_time,
          next_execution.duration_minutes, next_execution.pse, next_execution.notes)
        on conflict on constraint training_executions_pkey do update set performed_on = excluded.performed_on,
          performed_time = excluded.performed_time, duration_minutes = excluded.duration_minutes,
          pse = excluded.pse, notes = excluded.notes;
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
      justification = next_session.justification, status = next_session.status, withdrawn_at = next_session.withdrawn_at,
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

revoke execute on function public.ritmo_training(text, uuid, uuid, text, integer, jsonb, text, uuid) from public, anon, authenticated;
revoke execute on function public.ritmo_training_history(uuid) from public, anon, authenticated;
grant execute on function public.ritmo_training(text, uuid, uuid, text, integer, jsonb, text, uuid) to authenticated;
grant execute on function public.ritmo_training_history(uuid) to authenticated;

commit;

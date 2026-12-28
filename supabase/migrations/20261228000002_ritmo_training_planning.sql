begin;

create function ritmo_private.training_object_valid(value jsonb, fields jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(value) = 'object' then not exists (
    select 1 from jsonb_each(value) field
    where not fields ? field.key or (field.value <> 'null'::jsonb and not coalesce(case fields->>field.key
      when 'date' then jsonb_typeof(field.value) = 'string' and field.value #>> '{}' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      when 'time' then jsonb_typeof(field.value) = 'string' and field.value #>> '{}' ~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$'
      when 'integer' then case when jsonb_typeof(field.value) = 'number' then (field.value #>> '{}')::numeric % 1 = 0 else false end
      else jsonb_typeof(field.value) = fields->>field.key end, false))
  ) else false end
$$;

create function ritmo_private.training_profile_entries(entries jsonb, kind text)
returns boolean language sql immutable set search_path = '' as $$
  select case when entries is null then true
    when jsonb_typeof(entries) = 'array' then jsonb_array_length(entries) <= 50 and not exists (
      select 1 from jsonb_array_elements(entries) e(entry)
      where case
        when kind = 'records' and ritmo_private.training_object_valid(entry,
          '{"distance_m":"integer","time_seconds":"integer"}') then not coalesce(
          (entry->>'distance_m')::numeric between 1 and 1000000 and (entry->>'time_seconds')::numeric between 1 and 604800, false)
        when kind = 'loads' and ritmo_private.training_object_valid(entry,
          '{"exercise":"string","kg":"number","reps":"integer"}') then not coalesce(
          char_length(btrim(entry->>'exercise')) between 1 and 160 and (entry->>'kg')::numeric between 0 and 2000
          and (entry->>'reps')::numeric between 1 and 1000, false)
        when kind = 'zones' and ritmo_private.training_object_valid(entry,
          '{"name":"string","unit":"string","min":"integer","max":"integer"}') then not coalesce(
          char_length(btrim(entry->>'name')) between 1 and 80 and case entry->>'unit'
            when 'bpm' then (entry->>'min')::numeric between 1 and 300 and (entry->>'max')::numeric between 1 and 300
            when 'seconds_per_km' then (entry->>'min')::numeric between 1 and 7200 and (entry->>'max')::numeric between 1 and 7200
            else false end and (entry->>'min')::numeric <= (entry->>'max')::numeric, false)
        else true end
    ) else false end
$$;

create table ritmo_private.training_profiles (
  user_id uuid not null references auth.users(id) on delete cascade,
  version integer not null,
  operation_id uuid not null,
  origin text not null check (origin in ('interface', 'codex')),
  created_at timestamptz not null,
  request_digest bytea not null,
  effective_on date not null check (effective_on between date '0001-01-01' and date '9999-12-31'),
  birth_on date check (birth_on between date '0001-01-01' and effective_on),
  sex text check (char_length(sex) <= 80),
  weight_kg numeric check (weight_kg > 0 and weight_kg <= 1000),
  height_cm numeric check (height_cm > 0 and height_cm <= 300),
  injuries text check (char_length(injuries) <= 4000),
  restrictions text check (char_length(restrictions) <= 4000),
  limitations text check (char_length(limitations) <= 4000),
  running_experience text check (char_length(running_experience) <= 4000),
  usual_weekly_km numeric check (usual_weekly_km between 0 and 1000),
  easy_pace_seconds integer check (easy_pace_seconds between 1 and 7200),
  max_hr integer check (max_hr between 1 and 300),
  resting_hr integer check (resting_hr between 1 and 300),
  threshold_hr integer check (threshold_hr between 1 and 300),
  threshold_pace_seconds integer check (threshold_pace_seconds between 1 and 7200),
  vo2_max numeric check (vo2_max > 0 and vo2_max <= 150),
  records jsonb check (ritmo_private.training_profile_entries(records, 'records')),
  zones jsonb check (ritmo_private.training_profile_entries(zones, 'zones')),
  strength_experience text check (char_length(strength_experience) <= 4000),
  strength_goals text check (char_length(strength_goals) <= 4000),
  known_exercises text check (char_length(known_exercises) <= 4000),
  reference_loads jsonb check (ritmo_private.training_profile_entries(reference_loads, 'loads')),
  strength_equipment text check (char_length(strength_equipment) <= 4000),
  strength_restrictions text check (char_length(strength_restrictions) <= 4000),
  preferred_split text check (char_length(preferred_split) <= 4000),
  strengthening_difficulties text check (char_length(strengthening_difficulties) <= 4000),
  mobility text check (char_length(mobility) <= 4000),
  asymmetries text check (char_length(asymmetries) <= 4000),
  focus_areas text check (char_length(focus_areas) <= 4000),
  strengthening_equipment text check (char_length(strengthening_equipment) <= 4000),
  check (resting_hr <= threshold_hr and threshold_hr <= max_hr and resting_hr <= max_hr),
  primary key (user_id, version),
  unique (user_id, operation_id)
);

create index training_profiles_effective_idx on ritmo_private.training_profiles (user_id, effective_on desc, version desc);

create function public.ritmo_training_profile(profile_version integer default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('latest_version', coalesce(max(p.version), 0), 'versions', coalesce((
    select jsonb_agg(jsonb_build_object('version', recent.version, 'effective_on', recent.effective_on,
      'origin', recent.origin) order by recent.version desc)
    from (select version, effective_on, origin from ritmo_private.training_profiles
      where user_id = auth.uid() order by version desc limit 50) recent
  ), '[]'), 'profile', (
    select to_jsonb(selected) - array['user_id', 'operation_id', 'request_digest']
    from ritmo_private.training_profiles selected where selected.user_id = auth.uid() and (
      selected.version = profile_version or (profile_version is null
        and selected.effective_on <= (now() at time zone 'America/Sao_Paulo')::date))
    order by selected.effective_on desc, selected.version desc limit 1
  )) from ritmo_private.training_profiles p where p.user_id = auth.uid()
$$;

create function public.ritmo_save_training_profile(expected_version integer, operation_id uuid, origin text, data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  profile ritmo_private.training_profiles%rowtype;
  digest bytea;
  latest integer;
begin
  if actor is null then raise sqlstate '28000' using message = 'Entre na sua conta.'; end if;
  if expected_version is null or expected_version < 0 or operation_id is null or origin is null
    or origin not in ('interface', 'codex') or pg_column_size(data) > 131072
    or not ritmo_private.training_object_valid(data, '{
      "effective_on":"date","birth_on":"date","sex":"string","weight_kg":"number","height_cm":"number",
      "injuries":"string","restrictions":"string","limitations":"string","running_experience":"string",
      "usual_weekly_km":"number","easy_pace_seconds":"integer","max_hr":"integer","resting_hr":"integer",
      "threshold_hr":"integer","threshold_pace_seconds":"integer","vo2_max":"number","records":"array","zones":"array",
      "strength_experience":"string","strength_goals":"string","known_exercises":"string","reference_loads":"array",
      "strength_equipment":"string","strength_restrictions":"string","preferred_split":"string",
      "strengthening_difficulties":"string","mobility":"string","asymmetries":"string","focus_areas":"string",
      "strengthening_equipment":"string"}') then
    raise invalid_parameter_value using message = 'Confira os dados do perfil esportivo.';
  end if;

  digest := sha256(convert_to(jsonb_build_array(expected_version, origin, data)::text, 'UTF8'));
  perform pg_advisory_xact_lock(hashtextextended('training_profile:' || actor::text, 0));
  select * into profile from ritmo_private.training_profiles p where p.user_id = actor and p.operation_id = $2;
  if found then
    if profile.request_digest <> digest then
      raise invalid_parameter_value using message = 'Este identificador já pertence a outra operação.';
    end if;
  else
    select coalesce(max(p.version), 0) into latest from ritmo_private.training_profiles p where p.user_id = actor;
    if latest <> expected_version then
      raise sqlstate 'PT409' using message = 'O perfil mudou. Confira a versão mais recente.';
    end if;
    profile := jsonb_populate_record(null::ritmo_private.training_profiles, data);
    profile.user_id := actor;
    profile.version := latest + 1;
    profile.operation_id := operation_id;
    profile.origin := origin;
    profile.created_at := clock_timestamp();
    profile.request_digest := digest;
    insert into ritmo_private.training_profiles select (profile).*;
  end if;
  return jsonb_build_object('version', profile.version, 'operation_id', operation_id);
exception when check_violation or not_null_violation or data_exception then
  raise invalid_parameter_value using message = 'Confira as datas, unidades e limites do perfil esportivo.';
end
$$;

create table ritmo_private.training_plan_versions (
  user_id uuid not null references auth.users(id) on delete cascade,
  version integer not null,
  snapshot_version integer,
  operation_id uuid not null,
  undo_operation_id uuid,
  origin text not null check (origin in ('interface', 'codex')),
  created_at timestamptz not null default clock_timestamp(),
  request_digest bytea not null,
  primary key (user_id, version),
  unique (user_id, operation_id),
  foreign key (user_id, snapshot_version) references ritmo_private.training_plan_versions (user_id, version),
  foreign key (user_id, undo_operation_id) references ritmo_private.training_plan_versions (user_id, operation_id)
);

create table ritmo_private.training_availability (
  user_id uuid not null,
  snapshot_version integer not null,
  weekday integer check (weekday between 1 and 7),
  on_date date check (on_date between date '0001-01-01' and date '9999-12-31'),
  starts_at time check (starts_at < time '24:00'),
  ends_at time check (ends_at < time '24:00'),
  max_minutes integer check (max_minutes between 1 and 1440),
  allow_two boolean not null,
  prefer_rest boolean not null,
  unavailable boolean not null,
  modality text check (modality in ('running', 'strength', 'running_strength')),
  check (num_nonnulls(weekday, on_date) = 1),
  check ((starts_at is null and ends_at is null) or (starts_at is not null and ends_at is not null and starts_at < ends_at)),
  check (max_minutes <= extract(epoch from ends_at - starts_at) / 60),
  unique nulls not distinct (user_id, snapshot_version, weekday, on_date),
  foreign key (user_id, snapshot_version) references ritmo_private.training_plan_versions (user_id, version) on delete cascade
);

create table ritmo_private.training_goals (
  user_id uuid not null,
  snapshot_version integer not null,
  id uuid not null,
  name text not null check (char_length(name) <= 160 and name ~ '[^[:space:]]'),
  modality text not null check (modality in ('running', 'strength', 'running_strength')),
  priority integer not null check (priority between 1 and 4),
  primary key (user_id, snapshot_version, id),
  foreign key (user_id, snapshot_version) references ritmo_private.training_plan_versions (user_id, version) on delete cascade
);

create table ritmo_private.training_races (
  user_id uuid not null,
  snapshot_version integer not null,
  id uuid not null,
  name text not null check (char_length(name) <= 160 and name ~ '[^[:space:]]'),
  race_on date not null check (race_on between date '0001-01-01' and date '9999-12-31'),
  distance_m integer not null check (distance_m between 1 and 1000000),
  ascent_m integer check (ascent_m between 0 and 100000),
  target_seconds integer check (target_seconds between 1 and 604800),
  priority integer not null check (priority between 1 and 4),
  primary key (user_id, snapshot_version, id),
  foreign key (user_id, snapshot_version) references ritmo_private.training_plan_versions (user_id, version) on delete cascade
);

create table ritmo_private.training_cycles (
  user_id uuid not null,
  snapshot_version integer not null,
  id uuid not null,
  parent_id uuid,
  name text not null check (char_length(name) <= 160 and name ~ '[^[:space:]]'),
  level text not null check (level in ('macro', 'meso', 'micro')),
  phase text not null check (phase in ('recovery', 'specific', 'taper', 'post_race')),
  starts_on date not null check (starts_on >= date '0001-01-01'),
  ends_on date not null check (ends_on <= date '9999-12-31' and ends_on >= starts_on),
  goal_id uuid,
  modality text check (modality in ('running', 'strength', 'running_strength')),
  race_id uuid,
  check ((level = 'macro') = (parent_id is null)),
  check (num_nonnulls(goal_id, modality) = 1),
  primary key (user_id, snapshot_version, id),
  foreign key (user_id, snapshot_version) references ritmo_private.training_plan_versions (user_id, version) on delete cascade,
  foreign key (user_id, snapshot_version, parent_id) references ritmo_private.training_cycles (user_id, snapshot_version, id),
  foreign key (user_id, snapshot_version, goal_id) references ritmo_private.training_goals (user_id, snapshot_version, id),
  foreign key (user_id, snapshot_version, race_id) references ritmo_private.training_races (user_id, snapshot_version, id)
);

create table ritmo_private.training_cycle_sessions (
  user_id uuid not null,
  snapshot_version integer not null,
  session_id uuid not null,
  cycle_id uuid not null,
  primary key (user_id, snapshot_version, session_id),
  foreign key (user_id, snapshot_version, cycle_id) references ritmo_private.training_cycles (user_id, snapshot_version, id) on delete cascade,
  foreign key (user_id, session_id) references public.training_sessions (user_id, id) on delete cascade
);

create function public.ritmo_training_plan()
returns jsonb language sql stable security definer set search_path = '' as $$
  with latest as (
    select version, snapshot_version, operation_id, undo_operation_id
    from ritmo_private.training_plan_versions where user_id = auth.uid() order by version desc limit 1
  ) select jsonb_build_object(
    'version', coalesce((select version from latest), 0),
    'undoable_operation_id', (select operation_id from latest where undo_operation_id is null),
    'availability', coalesce((select jsonb_agg(to_jsonb(a) - array['user_id', 'snapshot_version'] order by a.weekday, a.on_date)
      from ritmo_private.training_availability a where a.user_id = auth.uid() and a.snapshot_version = (select snapshot_version from latest)), '[]'),
    'goals', coalesce((select jsonb_agg(to_jsonb(g) - array['user_id', 'snapshot_version'] order by g.priority, g.name, g.id)
      from ritmo_private.training_goals g where g.user_id = auth.uid() and g.snapshot_version = (select snapshot_version from latest)), '[]'),
    'races', coalesce((select jsonb_agg(to_jsonb(r) - array['user_id', 'snapshot_version'] order by r.race_on, r.id)
      from ritmo_private.training_races r where r.user_id = auth.uid() and r.snapshot_version = (select snapshot_version from latest)), '[]'),
    'cycles', coalesce((select jsonb_agg(to_jsonb(c) - array['user_id', 'snapshot_version'] order by c.starts_on, c.id)
      from ritmo_private.training_cycles c where c.user_id = auth.uid() and c.snapshot_version = (select snapshot_version from latest)), '[]'),
    'links', coalesce((select jsonb_agg(to_jsonb(l) - array['user_id', 'snapshot_version'] order by l.session_id)
      from ritmo_private.training_cycle_sessions l where l.user_id = auth.uid() and l.snapshot_version = (select snapshot_version from latest)), '[]')
  )
$$;

create function public.ritmo_save_training_plan(expected_version integer, operation_id uuid, origin text,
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
      ('goals', '{"id":"string","name":"string","modality":"string","priority":"integer"}'),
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
    insert into ritmo_private.training_goals select actor, snapshot, id, btrim(name), modality, priority
      from jsonb_populate_recordset(null::ritmo_private.training_goals, data->'goals');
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

create function ritmo_private.check_training_cycle_link()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not pg_try_advisory_xact_lock(hashtextextended('training_plan:' || old.user_id::text, 0)) then
    raise sqlstate 'PT409' using message = 'O planejamento está sendo atualizado. Confira os dados e tente novamente.';
  end if;
  if exists (select 1 from ritmo_private.training_cycle_sessions link
    join ritmo_private.training_cycles c on (c.user_id, c.snapshot_version, c.id) = (link.user_id, link.snapshot_version, link.cycle_id)
    where (link.user_id, link.session_id) = (old.user_id, old.id) and link.snapshot_version = (
      select v.snapshot_version from ritmo_private.training_plan_versions v where v.user_id = old.user_id order by v.version desc limit 1
    ) and (new.withdrawn_at is not null or new.scheduled_on not between c.starts_on and c.ends_on)) then
    raise sqlstate 'PT409' using message = 'Remova o vínculo com o ciclo antes de retirar o treino ou mudar a data para fora do ciclo.';
  end if;
  return new;
end
$$;

create trigger training_cycle_link before update of scheduled_on, withdrawn_at on public.training_sessions
for each row when (new.scheduled_on is distinct from old.scheduled_on or new.withdrawn_at is distinct from old.withdrawn_at)
execute function ritmo_private.check_training_cycle_link();

alter table ritmo_private.training_profiles enable row level security;
alter table ritmo_private.training_plan_versions enable row level security;
alter table ritmo_private.training_availability enable row level security;
alter table ritmo_private.training_goals enable row level security;
alter table ritmo_private.training_races enable row level security;
alter table ritmo_private.training_cycles enable row level security;
alter table ritmo_private.training_cycle_sessions enable row level security;

revoke all on table ritmo_private.training_profiles, ritmo_private.training_plan_versions, ritmo_private.training_availability,
  ritmo_private.training_goals, ritmo_private.training_races, ritmo_private.training_cycles, ritmo_private.training_cycle_sessions
  from public, anon, authenticated;
revoke execute on function ritmo_private.training_object_valid(jsonb, jsonb),
  ritmo_private.training_profile_entries(jsonb, text), ritmo_private.check_training_cycle_link() from public, anon, authenticated;
revoke execute on function public.ritmo_training_profile(integer), public.ritmo_save_training_profile(integer, uuid, text, jsonb),
  public.ritmo_training_plan(), public.ritmo_save_training_plan(integer, uuid, text, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.ritmo_training_profile(integer), public.ritmo_save_training_profile(integer, uuid, text, jsonb),
  public.ritmo_training_plan(), public.ritmo_save_training_plan(integer, uuid, text, jsonb, uuid) to authenticated;

commit;

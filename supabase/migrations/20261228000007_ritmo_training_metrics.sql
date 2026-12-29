begin;

create function public.ritmo_training_context(metrics_week date, metrics_modality text default null)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  actor uuid := auth.uid();
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  week_start date;
  week_end date;
begin
  if actor is null then raise sqlstate '28000' using message = 'Entre na sua conta.'; end if;
  if metrics_week is null or metrics_week not between date '0001-01-01' and date '9999-12-31'
    or metrics_modality not in ('running', 'strength', 'running_strength') then
    raise invalid_parameter_value using message = 'Informe uma data e uma modalidade válida.';
  end if;
  week_start := metrics_week - (extract(isodow from metrics_week)::integer - 1);
  week_end := least(week_start + 6, date '9999-12-31');

  return (
    with modes(modality) as (values ('running'), ('strength'), ('running_strength')),
    planned as (
      select s.modality, count(*) as eligible,
        count(*) filter (where s.status = 'completed') as completed,
        count(*) filter (where s.status = 'partially_completed') as partial
      from public.training_sessions s
      where s.user_id = actor and s.withdrawn_at is null and s.status <> 'canceled'
        and s.scheduled_on between week_start and week_end
        and (s.scheduled_on <= today or s.status in ('completed', 'partially_completed', 'not_done'))
      group by grouping sets ((s.modality), ())
    ),
    performed as (
      select s.id, s.name, s.modality, s.status, s.running_type, s.running_blocks, x.running_results,
        x.performed_on, x.performed_time, x.duration_minutes, x.pse,
        x.duration_minutes * x.pse as load, case when s.modality = 'running_strength' then x.notes end as notes
      from public.training_executions x
      join public.training_sessions s on (s.user_id, s.id) = (x.user_id, x.session_id)
      where x.user_id = actor and x.performed_on between week_start and week_end
        and s.withdrawn_at is null and s.status in ('completed', 'partially_completed')
    ),
    totals as (
      select p.modality, count(*) as frequency, sum(p.duration_minutes) as minutes,
        count(p.duration_minutes) as duration_count, avg(p.pse) as average_pse, count(p.pse) as pse_count,
        sum(p.load) as load, count(p.load) as load_count
      from performed p group by grouping sets ((p.modality), ())
    ),
    summary as (
      select m.modality, coalesce(t.frequency, 0) as frequency, t.minutes, coalesce(t.duration_count, 0) as duration_count,
        round(t.average_pse, 2) as average_pse, coalesce(t.pse_count, 0) as pse_count,
        t.load, coalesce(t.load_count, 0) as load_count, coalesce(p.eligible, 0) as eligible,
        coalesce(p.completed, 0) as completed, coalesce(p.partial, 0) as partial,
        round(100.0 * p.completed / nullif(p.eligible, 0), 1) as adherence
      from (select modality from modes union all select null) m
      left join totals t on t.modality is not distinct from m.modality
      left join planned p on p.modality is not distinct from m.modality
    ),
    recovery as (
      select day, sleep_hours, readiness, physical_fatigue, muscle_fatigue, muscle_soreness, localized_pain
      from public.training_recovery_current
      where user_id = actor and day between week_start and week_end
    ),
    selected as (
      select p.* from performed p where metrics_modality is null or p.modality = metrics_modality
    ),
    series as (
      select p.id as session_id, p.name as session_name, p.performed_on, p.modality,
        i.exercise_id, i.exercise_name, i.primary_group, i.secondary_groups, i.body_region, i.difficulty,
        r.position, r.set_number, r.side, r.kind, r.completed, r.reps, r.rir, r.load_mode, r.load_amount, r.load_unit,
        r.duration_seconds, r.isometric_seconds, r.plyometric_contacts, r.rest_seconds, r.notes,
        case when p.modality = 'strength' and r.kind = 'work'
              and r.load_mode in ('free_weight', 'machine') and r.reps is not null
          then r.load_amount * r.reps end as volume,
        case when p.modality = 'strength' and r.kind = 'work' and r.completed
              and r.load_mode = 'free_weight' and r.load_amount > 0 and r.rir = 0 and r.reps between 1 and 10
          then round(r.load_amount * case when r.reps = 1 then 1 else 1 + r.reps / 30.0 end, 2) end as estimated_1rm
      from performed p
      join public.training_strength_sets r on r.user_id = actor and r.session_id = p.id
      join public.training_strength_items i using (user_id, prescription_id, position)
    ),
    selected_series as (
      select s.* from series s where metrics_modality is null or s.modality = metrics_modality
    ),
    muscle_groups as (
      select g.muscle_group, count(distinct s.session_id) as sessions, count(*) as work_sets
      from selected_series s cross join lateral (
        select distinct lower(btrim(value)) as muscle_group
        from regexp_split_to_table(concat_ws(',', s.primary_group, s.secondary_groups), '[,;\n]+') value
        where btrim(value) <> ''
      ) g
      where s.modality = 'strength' and s.kind = 'work' and (s.completed or s.reps is not null)
      group by g.muscle_group
    ),
    lifting_volume as (
      select s.exercise_id, min(s.exercise_name) as exercise_name, s.load_mode, s.load_unit,
        sum(s.volume) as volume, count(*) as measured_sets
      from selected_series s where s.volume is not null
      group by s.exercise_id, s.load_mode, s.load_unit
    ),
    regions as (
      select nullif(lower(btrim(s.body_region)), '') as body_region, count(distinct s.session_id) as sessions,
        count(*) as sets, sum(s.reps) as reps, count(s.reps) as reps_count,
        sum(s.duration_seconds) as duration_seconds, count(s.duration_seconds) as duration_count,
        sum(s.isometric_seconds) as isometric_seconds, count(s.isometric_seconds) as isometric_count,
        sum(s.plyometric_contacts) as contacts, count(s.plyometric_contacts) as contacts_count
      from selected_series s
      where s.modality = 'running_strength' and (s.completed or s.reps is not null or s.duration_seconds is not null
        or s.isometric_seconds is not null or s.plyometric_contacts is not null)
      group by 1
    ),
    intense as (
      select p.id, p.name, p.modality, p.performed_on, p.performed_time, p.pse,
        case when p.modality = 'running' then true
          when exists (select 1 from series s where s.session_id = p.id
            and (s.completed or s.reps > 0 or s.duration_seconds > 0 or s.isometric_seconds > 0 or s.plyometric_contacts > 0)
            and concat_ws(' ', s.body_region, s.primary_group, s.secondary_groups) ~*
              '\m(membros inferiores|perna[s]?|panturrilha[s]?|sóleo|tibial|glúteo[s]?|quadril|quadríceps|isquiotibiai[s]?|posterior de coxa|coxa[s]?|pé[s]?|tornozelo[s]?|joelho[s]?|lower body|legs?|calves|soleus|glutes|hips?|hamstrings|quadriceps|ankles?|feet)\M')
          then true end as lower_limbs
      from performed p where p.pse >= 7
    ),
    intervals as (
      select distinct a.id as from_id, a.name as from_name, a.modality as from_modality,
        b.id as to_id, b.name as to_name, b.modality as to_modality, a.lower_limbs and b.lower_limbs as lower_limbs,
        case when a.performed_time is not null and b.performed_time is not null then
          round(extract(epoch from (((b.performed_on + b.performed_time) at time zone 'America/Sao_Paulo')
            - ((a.performed_on + a.performed_time) at time zone 'America/Sao_Paulo'))) / 3600, 2)
          else b.performed_on - a.performed_on end as gap,
        case when a.performed_time is not null and b.performed_time is not null then 'hours' else 'days' end as unit
      from (select lag(i.id) over chronology as previous, i.id
              from intense i window chronology as (order by i.performed_on, i.performed_time nulls last, i.id)
            union
            select lag(i.id) over chronology, i.id from intense i where i.lower_limbs
              window chronology as (order by i.performed_on, i.performed_time nulls last, i.id)) pair
      join intense a on a.id = pair.previous join intense b on b.id = pair.id
    ),
    running_history as (
      select s.id, s.name, s.running_type, s.status, x.performed_on, x.running_results,
        (x.running_results #>> '{overall,distance_m}')::numeric as distance_m,
        (x.running_results #>> '{overall,time_seconds}')::numeric as time_seconds,
        (x.running_results #>> '{overall,hr}')::numeric as hr,
        (x.running_results #>> '{overall,ascent_m}')::numeric as ascent_m,
        coalesce((x.running_results #>> '{overall,pace_seconds}')::numeric,
          (x.running_results #>> '{overall,time_seconds}')::numeric * 1000 /
            nullif((x.running_results #>> '{overall,distance_m}')::numeric, 0)) as pace_seconds
      from public.training_executions x
      join public.training_sessions s on (s.user_id, s.id) = (x.user_id, x.session_id)
      where x.user_id = actor and x.performed_on <= week_end and s.withdrawn_at is null
        and s.modality = 'running' and s.status in ('completed', 'partially_completed')
        and (metrics_modality is null or metrics_modality = 'running')
    ),
    runs as (
      select * from running_history where performed_on >= week_start
    ),
    zone_sources as (
      select r.id, r.running_results #> '{overall,zone_seconds}' as zones from runs r
      union all
      select r.id, source.zones from runs r
      cross join lateral jsonb_array_elements(r.running_results->'blocks') b(value)
      cross join lateral (
        select b.value #> '{metrics,zone_seconds}' as zones
        union all
        select rep.value #> '{metrics,zone_seconds}' from jsonb_array_elements(b.value->'repetitions') rep(value)
        where coalesce(b.value #> '{metrics,zone_seconds}', '{}') = '{}'
      ) source
      where coalesce(r.running_results #> '{overall,zone_seconds}', '{}') = '{}'
    ),
    zones as (
      select z.key as zone, sum(z.value::numeric) as seconds, count(distinct r.id) as sessions
      from zone_sources r cross join lateral jsonb_each(r.zones) z group by z.key
    ),
    pace_comparison as (
      select p.id as session_id, p.name, p.performed_on, (b.value->>'block')::integer as block,
        source.repetition, (target.block->>'pace_min_seconds')::numeric as pace_min_seconds,
        (target.block->>'pace_max_seconds')::numeric as pace_max_seconds,
        coalesce((source.metrics->>'pace_seconds')::numeric,
          (source.metrics->>'time_seconds')::numeric * 1000 / nullif((source.metrics->>'distance_m')::numeric, 0)) as pace_seconds
      from selected p cross join lateral jsonb_array_elements(p.running_results->'blocks') b(value)
      cross join lateral (select p.running_blocks->((b.value->>'block')::integer - 1) as block) target
      cross join lateral (
        select null::integer as repetition, b.value->'metrics' as metrics
        union all
        select (rep.value->>'repetition')::integer, rep.value->'metrics'
        from jsonb_array_elements(b.value->'repetitions') rep(value)
      ) source
      where target.block->>'pace_min_seconds' is not null
    ),
    comparable as (
      select r.id, r.name, r.performed_on, r.running_type, floor(r.time_seconds / 600) * 10 as duration_band_minutes,
        floor(r.ascent_m * 100 / r.distance_m) * 10 as ascent_band_m_per_km,
        round(r.distance_m * 60 / (r.time_seconds * r.hr), 3) as meters_per_beat
      from running_history r
      where r.performed_on >= week_start - 49 and r.status = 'completed'
        and r.running_type in ('recovery', 'easy', 'moderate', 'long')
        and r.time_seconds > 0 and r.distance_m > 0 and r.hr > 0 and r.ascent_m is not null
    ),
    efficiency as (
      select running_type, duration_band_minutes, ascent_band_m_per_km, count(*) as sample,
        round(avg(meters_per_beat), 3) as average_meters_per_beat,
        jsonb_agg(to_jsonb(c) - array['running_type', 'duration_band_minutes', 'ascent_band_m_per_km']
          order by performed_on, id) as sessions
      from comparable c group by running_type, duration_band_minutes, ascent_band_m_per_km
    ),
    records as (
      (select 'longest' as category, id, name, performed_on, distance_m, time_seconds
       from running_history where status = 'completed' and distance_m > 0
       order by distance_m desc, performed_on, id limit 1)
      union all
      (select distinct on (distance_m) 'fastest', id, name, performed_on, distance_m, time_seconds
       from running_history where status = 'completed' and distance_m in (1000, 5000, 10000, 21097.5, 42195) and time_seconds > 0
       order by distance_m, time_seconds, performed_on, id)
    )
    select jsonb_build_object(
      'week_start', week_start, 'week_end', week_end, 'modality', metrics_modality,
      'total', (select to_jsonb(s) - 'modality' from summary s where s.modality is null),
      'by_modality', (select jsonb_object_agg(s.modality, to_jsonb(s) - 'modality') from summary s where s.modality is not null),
      'sessions', coalesce((select jsonb_agg(to_jsonb(s) - array['running_blocks', 'running_results', 'running_type']
        order by s.performed_on, s.performed_time nulls last, s.id) from selected s), '[]'),
      'recovery_summary', (select jsonb_build_object('days', count(*), 'fatigue_count', count(physical_fatigue),
        'average_fatigue', round(avg(physical_fatigue), 2), 'readiness_count', count(readiness),
        'average_readiness', round(avg(readiness), 2)) from recovery),
      'recovery', coalesce((select jsonb_agg(to_jsonb(r) order by r.day) from recovery r), '[]'),
      'intensity', jsonb_build_object('sessions', (select count(*) from intense),
        'lower_limbs_confirmed', (select count(*) from intense where lower_limbs),
        'intervals', coalesce((select jsonb_agg(to_jsonb(i) order by a.performed_on, a.performed_time nulls last,
          a.id, b.performed_on, b.performed_time nulls last, b.id) from intervals i
          join intense a on a.id = i.from_id join intense b on b.id = i.to_id), '[]')),
      'running', jsonb_build_object(
        'distance_km', (select sum(distance_m) / 1000 from runs),
        'distance_count', (select count(distance_m) from runs),
        'average_pace_seconds', (select round(avg(pace_seconds), 2) from runs),
        'pace_count', (select count(pace_seconds) from runs),
        'average_hr', (select round(avg(hr), 2) from runs), 'hr_count', (select count(hr) from runs),
        'zone_count', (select count(distinct id) from zone_sources where zones <> '{}'),
        'runs', coalesce((select jsonb_agg(to_jsonb(r) - array['running_results', 'ascent_m'] order by r.performed_on, r.id) from runs r), '[]'),
        'zones', coalesce((select jsonb_agg(to_jsonb(z) order by z.zone) from zones z), '[]'),
        'pace_comparison', coalesce((select jsonb_agg(to_jsonb(p) order by p.performed_on, p.session_id, p.block, p.repetition nulls first)
          from pace_comparison p where p.pace_seconds is not null), '[]'),
        'long_runs', coalesce((select jsonb_agg(to_jsonb(r) - array['running_results', 'ascent_m'] order by r.performed_on, r.id)
          from running_history r where r.running_type = 'long' and r.performed_on >= week_start - 49), '[]'),
        'efficiency', coalesce((select jsonb_agg(to_jsonb(e) order by e.running_type, e.duration_band_minutes, e.ascent_band_m_per_km)
          from efficiency e), '[]'),
        'records', coalesce((select jsonb_agg(to_jsonb(r) order by r.category desc, r.distance_m) from records r), '[]')),
      'strength', jsonb_build_object(
        'work_sets', (select count(*) from selected_series where modality = 'strength' and kind = 'work' and (completed or reps is not null)),
        'volume_measured_sets', (select count(volume) from selected_series),
        'groups', coalesce((select jsonb_agg(to_jsonb(g) order by g.muscle_group) from muscle_groups g), '[]'),
        'volume', coalesce((select jsonb_agg(to_jsonb(v) order by v.exercise_name, v.exercise_id, v.load_mode, v.load_unit)
          from lifting_volume v), '[]')),
      'strengthening', jsonb_build_object('regions', coalesce((select jsonb_agg(to_jsonb(r) order by r.body_region) from regions r), '[]')),
      'series', coalesce((select jsonb_agg(to_jsonb(s) order by s.performed_on, s.session_id, s.position, s.set_number, s.side)
        from selected_series s), '[]')
    )
  );
end
$$;

revoke execute on function public.ritmo_training_context(date, text) from public, anon, authenticated;
grant execute on function public.ritmo_training_context(date, text) to authenticated;

commit;

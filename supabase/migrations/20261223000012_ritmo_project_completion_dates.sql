begin;

create or replace function public.ritmo_snapshot(selected_project_id uuid default null) returns jsonb
language sql stable set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'today', (now() at time zone 'America/Sao_Paulo')::date,
    'tasks', coalesce((
      select jsonb_agg(t order by t.created_at, t.id)
      from public.tasks t where t.status = 'open' and t.user_id = (select auth.uid())
    ), '[]'::jsonb),
    'scores', coalesce((
      select jsonb_agg(e order by e.created_at, e.task_id, e.kind)
      from public.score_events e
      where e.day = (now() at time zone 'America/Sao_Paulo')::date and e.user_id = (select auth.uid())
    ), '[]'::jsonb),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'name', c.name,
        'in_use', exists (select 1 from public.projects p where p.user_id = c.user_id and p.category_id = c.id)
          or exists (select 1 from public.tasks t where t.user_id = c.user_id and t.category_id = c.id)
      ) order by lower(c.name), c.id)
      from public.categories c where c.user_id = (select auth.uid())
    ), '[]'::jsonb),
    'projects', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'title', p.title, 'category_id', p.category_id, 'expected_on', p.expected_on,
        'status', case
          when p.canceled_at is not null then 'canceled'
          when state.has_completed and not state.has_open then 'completed'
          when state.has_completed or state.has_scheduled then 'in_progress'
          else 'not_started'
        end,
        'completed_on', case when p.canceled_at is null and state.has_completed and not state.has_open then (
          select max(e.day) from public.tasks t
          join public.score_events e on e.task_id = t.id and e.user_id = t.user_id and e.kind = 'completed'
          where t.user_id = p.user_id and t.project_id = p.id and t.status = 'completed'
        ) end
      ) order by p.created_at desc, p.id)
      from public.projects p
      cross join lateral (
        select exists (
          select 1 from public.tasks t where t.user_id = p.user_id and t.project_id = p.id and t.status = 'completed'
        ) as has_completed, exists (
          select 1 from public.tasks t where t.user_id = p.user_id and t.project_id = p.id and t.status = 'open'
        ) as has_open, exists (
          select 1 from public.tasks t where t.user_id = p.user_id and t.project_id = p.id and t.scheduled_on is not null
        ) as has_scheduled
      ) state
      where p.user_id = (select auth.uid())
    ), '[]'::jsonb),
    'history_project_id', selected_project_id,
    'project_history', coalesce((
      select jsonb_agg(t order by t.created_at, t.id)
      from public.tasks t
      where t.user_id = (select auth.uid()) and t.project_id = selected_project_id and t.status <> 'open'
    ), '[]'::jsonb)
  )
$$;

commit;

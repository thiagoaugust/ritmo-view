begin;

create or replace function ritmo_private.task_completion_half_points(task_priority integer, effort_level integer, early boolean)
returns integer language sql immutable set search_path = '' as $$
  select 2 * (10 * (5 - task_priority) + coalesce(effort_level, 0) + case when early then 1 else 0 end)
$$;

commit;

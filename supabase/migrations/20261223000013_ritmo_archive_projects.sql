begin;

alter table public.projects add column archived_at timestamptz;

create function public.ritmo_archive_project(project_id uuid, archive boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  project public.projects%rowtype;
begin
  if actor is null then raise exception 'Entre na sua conta.'; end if;
  if archive is null then raise exception 'Ação inválida.'; end if;

  select p.* into project from public.projects p
  where p.user_id = actor and p.id = project_id for no key update;
  if not found then raise exception 'Projeto indisponível.'; end if;
  if (project.archived_at is not null) = archive then return; end if;

  if archive then
    if project.canceled_at is not null then raise exception 'Este projeto foi cancelado.'; end if;
    if exists (
      select 1 from public.tasks t where t.user_id = actor and t.project_id = project.id and t.status = 'completed'
    ) and not exists (
      select 1 from public.tasks t where t.user_id = actor and t.project_id = project.id and t.status = 'open'
    ) then
      raise exception 'Este projeto já foi concluído.';
    end if;
  end if;

  update public.projects p set archived_at = case when archive then now() end
  where p.user_id = actor and p.id = project.id;
end
$$;

revoke execute on function public.ritmo_archive_project(uuid, boolean) from public, anon, authenticated;
grant execute on function public.ritmo_archive_project(uuid, boolean) to authenticated;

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
        'id', p.id, 'title', p.title, 'category_id', p.category_id, 'expected_on', p.expected_on, 'archived_at', p.archived_at,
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

create or replace function public.ritmo_cancel_project(project_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  already_canceled boolean;
  project_archived boolean;
begin
  if actor is null then raise exception 'Entre na sua conta.'; end if;
  select p.canceled_at is not null, p.archived_at is not null into already_canceled, project_archived
  from public.projects p where p.user_id = actor and p.id = project_id for no key update;
  if not found then raise exception 'Projeto indisponível.'; end if;
  if project_archived then raise exception 'Desengavete o projeto para fazer alterações.'; end if;
  if already_canceled then return; end if;

  if exists (
    select 1 from public.tasks t where t.user_id = actor and t.project_id = ritmo_cancel_project.project_id and t.status = 'completed'
  ) and not exists (
    select 1 from public.tasks t where t.user_id = actor and t.project_id = ritmo_cancel_project.project_id and t.status = 'open'
  ) then
    raise exception 'Este projeto já foi concluído.';
  end if;

  update public.projects p set canceled_at = now() where p.user_id = actor and p.id = project_id;
  update public.tasks t set status = 'canceled', version = t.version + 1
  where t.user_id = actor and t.project_id = ritmo_cancel_project.project_id and t.status = 'open';
end
$$;

create or replace function public.ritmo_delete_project(project_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  project_archived boolean;
begin
  if actor is null then raise exception 'Entre na sua conta.'; end if;
  select p.archived_at is not null into project_archived
  from public.projects p where p.user_id = actor and p.id = project_id for update;
  if not found then return; end if;
  if project_archived then raise exception 'Desengavete o projeto para fazer alterações.'; end if;
  delete from public.projects p where p.user_id = actor and p.id = project_id;
end
$$;

create or replace function public.ritmo_delete_completed_task(task_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  linked_project uuid;
  project_archived boolean;
begin
  if actor is null then raise exception 'Entre na sua conta.'; end if;

  -- Deleting a completion can change the project status.
  select p.id, p.archived_at is not null into linked_project, project_archived
  from public.projects p
  join public.tasks t on t.user_id = p.user_id and t.project_id = p.id
  where t.id = task_id and t.user_id = actor
  for no key update of p;
  if project_archived then raise exception 'Desengavete o projeto para fazer alterações.'; end if;

  delete from public.tasks t where t.user_id = actor and t.id = task_id and t.status = 'completed'
    and t.project_id is not distinct from linked_project;
end
$$;

create or replace function public.ritmo_task(
  action text, task_id uuid, expected_version integer default null,
  task_title text default null, task_priority integer default null,
  task_date date default null, task_time time default null,
  task_project_id uuid default null, task_category_id uuid default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  task public.tasks%rowtype;
  is_early boolean;
  linked_project uuid;
  project_canceled boolean;
  project_archived boolean;
begin
  if actor is null then raise exception 'Entre na sua conta.'; end if;
  if action is null or action not in ('create', 'edit', 'complete', 'reschedule', 'cancel', 'categorize') then
    raise exception 'Ação inválida.';
  end if;
  if task_date is not null and (not isfinite(task_date) or task_date < today or task_date > date '9999-12-31') then
    raise exception 'Escolha uma data a partir de hoje.';
  end if;
  if task_time is not null and (task_date is null or task_time >= time '24:00') then
    raise exception 'Informe uma data e um horário válido.';
  end if;

  if action in ('create', 'edit') then
    task_title := btrim(task_title);
    if task_title is null or char_length(task_title) > 160 or task_title !~ '[^[:space:]]' then
      raise exception 'Informe um título de até 160 caracteres.';
    end if;
    if action = 'create' and task_project_id is not null then
      if task_date is not null or task_priority is not null then
        raise exception 'Cadastre a tarefa do projeto e use Refinar para definir a data e a prioridade.';
      end if;
    elsif task_priority is null or task_priority not between 1 and 4 then
      raise exception 'Escolha uma prioridade entre P1 e P4.';
    end if;
  end if;

  if action = 'create' then
    if task_project_id is not null then
      select canceled_at is not null, archived_at is not null into project_canceled, project_archived
      from public.projects where user_id = actor and id = task_project_id for no key update;
      if not found then raise exception 'Projeto indisponível.'; end if;
      if exists (select 1 from public.tasks where id = task_id and user_id = actor and project_id = task_project_id) then
        return;
      end if;
      if project_archived then raise exception 'Desengavete o projeto para fazer alterações.'; end if;
      if project_canceled then raise exception 'Este projeto foi cancelado.'; end if;
      if exists (select 1 from public.tasks where user_id = actor and project_id = task_project_id and status = 'completed')
        and not exists (select 1 from public.tasks where user_id = actor and project_id = task_project_id and status = 'open') then
        raise exception 'Este projeto já foi concluído.';
      end if;
    end if;
    insert into public.tasks (id, user_id, title, priority, scheduled_on, scheduled_time, project_id)
    values (task_id, actor, task_title, task_priority, task_date, task_time, task_project_id)
    on conflict (id) do nothing;
    if not found and not exists (
      select 1 from public.tasks where id = task_id and user_id = actor and project_id is not distinct from task_project_id
    ) then
      raise exception 'Não foi possível criar a tarefa.';
    end if;
    return;
  end if;

  -- Lock the project before its task, as in project cancellation and archiving.
  select p.id, p.archived_at is not null into linked_project, project_archived
  from public.projects p
  join public.tasks t on t.user_id = p.user_id and t.project_id = p.id
  where t.id = task_id and t.user_id = actor
  for no key update of p;
  select * into task from public.tasks where id = task_id and user_id = actor
    and project_id is not distinct from linked_project for update;
  if not found then raise exception 'Tarefa indisponível.'; end if;
  if (action = 'complete' and task.status = 'completed') or (action = 'cancel' and task.status = 'canceled') then
    return;
  end if;
  if project_archived then raise exception 'Desengavete o projeto para fazer alterações.'; end if;
  if task.status <> 'open' or task.version is distinct from expected_version then
    raise exception 'Esta tarefa foi alterada. Atualize a lista e tente novamente.';
  end if;

  case action
    when 'edit' then
      if task.scheduled_on < today then raise exception 'Reagende ou cancele a tarefa atrasada.'; end if;
      if (task.scheduled_on is not null or task.project_id is not null) and task_date is null then
        raise exception 'Informe uma data.';
      end if;
      update public.tasks set title = task_title,
        priority = case when task.priority = 0 then 0 else task_priority end,
        scheduled_on = task_date, scheduled_time = task_time, version = version + 1
      where id = task.id;
      if task.scheduled_on is null and task_date is not null then
        insert into public.score_events (task_id, user_id, kind, day, title, half_points)
        values (task.id, actor, 'refined', today, task_title, 2);
      end if;
    when 'reschedule' then
      if task.scheduled_on is null or task.scheduled_on >= today or task_date is null then
        raise exception 'Escolha uma nova data para a tarefa atrasada.';
      end if;
      update public.tasks set priority = 0, scheduled_on = task_date,
        scheduled_time = task_time, version = version + 1 where id = task.id;
    when 'cancel' then
      update public.tasks set status = 'canceled', version = version + 1 where id = task.id;
    when 'complete' then
      if task.scheduled_on is null or task.scheduled_on not between today and today + 1 then
        raise exception 'Só é possível concluir tarefas de hoje ou de amanhã.';
      end if;
      is_early := task.scheduled_on = today + 1;
      update public.tasks set status = 'completed', version = version + 1 where id = task.id;
      insert into public.score_events (task_id, user_id, kind, day, title, half_points, early)
      values (task.id, actor, 'completed', today, task.title, (5 - task.priority) * case when is_early then 3 else 2 end, is_early);
    when 'categorize' then
      if task.project_id is not null then raise exception 'A tarefa usa a categoria do projeto.'; end if;
      update public.tasks set category_id = task_category_id, version = version + 1 where id = task.id;
  end case;
exception
  when foreign_key_violation then
    raise exception 'Categoria indisponível.';
end
$$;

commit;

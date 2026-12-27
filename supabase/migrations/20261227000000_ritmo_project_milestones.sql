begin;

create table public.project_milestones (
  user_id uuid not null,
  project_id uuid not null,
  id uuid not null,
  title text not null check (char_length(title) <= 160 and title ~ '[^[:space:]]'),
  created_at timestamptz not null default now(),
  closed_on date,
  primary key (user_id, project_id, id),
  foreign key (user_id, project_id) references public.projects (user_id, id) on delete cascade
);

alter table public.project_milestones enable row level security;
revoke all on public.project_milestones from public, anon, authenticated;
grant select on public.project_milestones to authenticated;
create policy read_own_project_milestones on public.project_milestones for select to authenticated
  using (user_id = (select auth.uid()));

alter table public.tasks
  add column project_milestone_id uuid,
  add check (project_milestone_id is null or project_id is not null),
  add foreign key (user_id, project_id, project_milestone_id)
    references public.project_milestones (user_id, project_id, id);

alter table public.projects add column milestones_completed_on date;

create view public.ritmo_project_state with (security_invoker = true) as
select p.user_id, p.id, milestones.has_milestones,
  case
    when p.canceled_at is not null then 'canceled'
    when not tasks.has_open and (case when milestones.has_milestones
      then not milestones.has_open else tasks.has_completed end) then 'completed'
    when milestones.has_milestones or tasks.has_completed or tasks.has_scheduled then 'in_progress'
    else 'not_started'
  end as status
from public.projects p
cross join lateral (
  select exists (
    select 1 from public.tasks t where t.user_id = p.user_id and t.project_id = p.id and t.status = 'open'
  ) as has_open, exists (
    select 1 from public.tasks t where t.user_id = p.user_id and t.project_id = p.id and t.status = 'completed'
  ) as has_completed, exists (
    select 1 from public.tasks t where t.user_id = p.user_id and t.project_id = p.id and t.scheduled_on is not null
  ) as has_scheduled
) tasks
cross join lateral (
  select count(*) > 0 as has_milestones, count(*) filter (where m.closed_on is null) > 0 as has_open
  from public.project_milestones m where m.user_id = p.user_id and m.project_id = p.id
) milestones;

revoke all on public.ritmo_project_state from public, anon, authenticated;
grant select on public.ritmo_project_state to authenticated;

create function ritmo_private.record_milestone_project_completion(actor uuid, target_project_id uuid) returns void
language sql set search_path = '' as $$
  update public.projects p
  set milestones_completed_on = (now() at time zone 'America/Sao_Paulo')::date
  from public.ritmo_project_state s
  where p.user_id = actor and p.id = target_project_id and p.milestones_completed_on is null
    and s.user_id = p.user_id and s.id = p.id and s.has_milestones and s.status = 'completed';
$$;

create function ritmo_private.require_open_project_milestone(actor uuid, target_project_id uuid, target_id uuid) returns void
language plpgsql set search_path = '' as $$
begin
  if target_id is not null and not exists (
    select 1 from public.project_milestones m
    where m.user_id = actor and m.project_id = target_project_id and m.id = target_id and m.closed_on is null
  ) then
    raise exception 'Escolha um marco aberto deste projeto.';
  end if;
end
$$;

create function public.ritmo_project_milestone(
  action text, project_id uuid, milestone_id uuid, milestone_title text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  target_project_id uuid := project_id;
  milestone_closed_on date;
  project_archived boolean;
  project_status text;
begin
  if actor is null then raise exception 'Entre na sua conta.'; end if;
  if action is null or action not in ('create', 'close') or milestone_id is null then
    raise exception 'Ação de marco inválida.';
  end if;

  select p.archived_at is not null into project_archived
  from public.projects p where p.user_id = actor and p.id = target_project_id for no key update;
  if not found then raise exception 'Projeto indisponível.'; end if;

  select m.closed_on into milestone_closed_on from public.project_milestones m
  where m.user_id = actor and m.project_id = target_project_id and m.id = milestone_id;

  if action = 'create' and found then return; end if;
  if action = 'close' then
    if not found then raise exception 'Marco indisponível.'; end if;
    if milestone_closed_on is not null then return; end if;
  end if;

  if project_archived then raise exception 'Desengavete o projeto para fazer alterações.'; end if;
  select s.status into project_status from public.ritmo_project_state s
  where s.user_id = actor and s.id = target_project_id;
  if project_status = 'canceled' then raise exception 'Este projeto foi cancelado.'; end if;
  if project_status = 'completed' then raise exception 'Este projeto já foi concluído.'; end if;

  if action = 'create' then
    milestone_title := btrim(milestone_title);
    if milestone_title is null or char_length(milestone_title) > 160 or milestone_title !~ '[^[:space:]]' then
      raise exception 'Informe um nome de até 160 caracteres.';
    end if;
    insert into public.project_milestones (user_id, project_id, id, title)
    values (actor, target_project_id, milestone_id, milestone_title);
  else
    if exists (
      select 1 from public.tasks t where t.user_id = actor and t.project_id = target_project_id
        and t.project_milestone_id = milestone_id and t.status = 'open'
    ) then
      raise exception 'Resolva as tarefas pendentes antes de fechar o marco.';
    end if;
    update public.project_milestones m set closed_on = (now() at time zone 'America/Sao_Paulo')::date
    where m.user_id = actor and m.project_id = target_project_id and m.id = milestone_id;
    perform ritmo_private.record_milestone_project_completion(actor, target_project_id);
  end if;
end
$$;

revoke execute on function public.ritmo_project_milestone(text, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.ritmo_project_milestone(text, uuid, uuid, text) to authenticated;

create or replace function public.ritmo_cancel_project(project_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  project_archived boolean;
  project_status text;
begin
  if actor is null then raise exception 'Entre na sua conta.'; end if;
  select p.archived_at is not null into project_archived
  from public.projects p where p.user_id = actor and p.id = project_id for no key update;
  if not found then raise exception 'Projeto indisponível.'; end if;
  if project_archived then raise exception 'Desengavete o projeto para fazer alterações.'; end if;

  select s.status into project_status from public.ritmo_project_state s where s.user_id = actor and s.id = project_id;
  if project_status = 'canceled' then return; end if;
  if project_status = 'completed' then raise exception 'Este projeto já foi concluído.'; end if;

  update public.projects p set canceled_at = now() where p.user_id = actor and p.id = project_id;
  update public.tasks t set status = 'canceled', version = t.version + 1
  where t.user_id = actor and t.project_id = ritmo_cancel_project.project_id and t.status = 'open';
end
$$;

create or replace function public.ritmo_archive_project(project_id uuid, archive boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  project_archived boolean;
  project_status text;
begin
  if actor is null then raise exception 'Entre na sua conta.'; end if;
  if archive is null then raise exception 'Ação inválida.'; end if;

  select p.archived_at is not null into project_archived
  from public.projects p where p.user_id = actor and p.id = project_id for no key update;
  if not found then raise exception 'Projeto indisponível.'; end if;
  if project_archived = archive then return; end if;

  if archive then
    select s.status into project_status from public.ritmo_project_state s
    where s.user_id = actor and s.id = project_id;
    if project_status = 'canceled' then raise exception 'Este projeto foi cancelado.'; end if;
    if project_status = 'completed' then raise exception 'Este projeto já foi concluído.'; end if;
  end if;

  update public.projects p set archived_at = case when archive then now() end
  where p.user_id = actor and p.id = project_id;
end
$$;

create or replace function public.ritmo_snapshot(selected_project_id uuid default null) returns jsonb
language sql stable set search_path = '' as $$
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
        'status', state.status,
        'completed_on', case when state.status = 'completed' then
          case when state.has_milestones then p.milestones_completed_on else (
            select max(e.day) from public.tasks t
            join public.score_events e on e.task_id = t.id and e.user_id = t.user_id and e.kind = 'completed'
            where t.user_id = p.user_id and t.project_id = p.id and t.status = 'completed'
          ) end
        end
      ) order by p.created_at desc, p.id)
      from public.projects p
      join public.ritmo_project_state state on state.user_id = p.user_id and state.id = p.id
      where p.user_id = (select auth.uid())
    ), '[]'::jsonb),
    'history_project_id', selected_project_id,
    'project_history', coalesce((
      select jsonb_agg(t order by t.created_at, t.id)
      from public.tasks t
      where t.user_id = (select auth.uid()) and t.project_id = selected_project_id and t.status <> 'open'
    ), '[]'::jsonb),
    'project_milestones', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'title', m.title, 'closed_on', m.closed_on) order by m.created_at, m.id)
      from public.project_milestones m where m.user_id = (select auth.uid()) and m.project_id = selected_project_id
    ), '[]'::jsonb)
  )
$$;

drop function public.ritmo_task(text, uuid, integer, text, integer, date, time, uuid, uuid);

create function public.ritmo_task(
  action text, task_id uuid, expected_version integer default null,
  task_title text default null, task_priority integer default null,
  task_date date default null, task_time time default null,
  task_project_id uuid default null, task_category_id uuid default null,
  task_project_milestone_id uuid default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  task public.tasks%rowtype;
  is_early boolean;
  linked_project uuid;
  project_archived boolean;
  project_status text;
begin
  if actor is null then raise exception 'Entre na sua conta.'; end if;
  if action is null or action not in ('create', 'edit', 'complete', 'reschedule', 'cancel', 'categorize', 'move') then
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
      select p.archived_at is not null into project_archived
      from public.projects p where p.user_id = actor and p.id = task_project_id for no key update;
      if not found then raise exception 'Projeto indisponível.'; end if;
      if exists (select 1 from public.tasks where id = task_id and user_id = actor and project_id = task_project_id) then
        return;
      end if;
      if project_archived then raise exception 'Desengavete o projeto para fazer alterações.'; end if;
      select s.status into project_status from public.ritmo_project_state s
      where s.user_id = actor and s.id = task_project_id;
      if project_status = 'canceled' then raise exception 'Este projeto foi cancelado.'; end if;
      if project_status = 'completed' then raise exception 'Este projeto já foi concluído.'; end if;
    end if;

    perform ritmo_private.require_open_project_milestone(actor, task_project_id, task_project_milestone_id);
    insert into public.tasks (id, user_id, title, priority, scheduled_on, scheduled_time, project_id, project_milestone_id)
    values (task_id, actor, task_title, task_priority, task_date, task_time, task_project_id, task_project_milestone_id)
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
  if action = 'move' and task.project_id is not null and task.status = 'open'
    and task.project_milestone_id is not distinct from task_project_milestone_id then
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
    when 'move' then
      if task.project_id is null then raise exception 'A tarefa precisa pertencer a um projeto.'; end if;
      perform ritmo_private.require_open_project_milestone(actor, task.project_id, task_project_milestone_id);
      update public.tasks set project_milestone_id = task_project_milestone_id, version = version + 1 where id = task.id;
  end case;

  if task.project_id is not null and action in ('complete', 'cancel') then
    perform ritmo_private.record_milestone_project_completion(actor, task.project_id);
  end if;
exception
  when foreign_key_violation then
    raise exception 'Categoria indisponível.';
end
$$;

revoke execute on function public.ritmo_task(text, uuid, integer, text, integer, date, time, uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.ritmo_task(text, uuid, integer, text, integer, date, time, uuid, uuid, uuid) to authenticated;

commit;
